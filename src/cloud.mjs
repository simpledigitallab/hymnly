import { normalizeSong, songFingerprint } from "./catalog.mjs";

const SONG_FIELDS = "id,title,language,sections,license,is_published,owner_id,revision,updated_at";

function emailRedirectQuery() {
  if (!globalThis.location) return "";
  const redirect = `${globalThis.location.origin}${globalThis.location.pathname}`;
  return `?redirect_to=${encodeURIComponent(redirect)}`;
}

export class HymnlyCloud {
  constructor({ url, key, storage = globalThis.sessionStorage, persistentStorage = globalThis.localStorage, fetcher = (...args) => globalThis.fetch(...args) } = {}) {
    this.url = (url || "").replace(/\/+$/, "");
    this.key = key || "";
    this.storage = storage;
    this.persistentStorage = persistentStorage;
    this.rememberSession = false;
    this.fetcher = fetcher;
    this.sessionKey = "hymnly-auth-session";
    this.refreshPromise = null;
  }

  get configured() {
    return Boolean(this.url && this.key);
  }

  get session() {
    if (!this.configured) return null;
    for (const store of [this.persistentStorage, this.storage]) {
      try {
        const session = JSON.parse(store?.getItem(this.sessionKey) || "null");
        if (session?.access_token && session?.user?.id) return session;
      } catch { /* Try the other storage location. */ }
    }
    return null;
  }

  async signIn(email, password, create = false) {
    this.#assertConfigured();
    const path = create
      ? `/auth/v1/signup${emailRedirectQuery()}`
      : "/auth/v1/token?grant_type=password";
    const result = await this.#request(path, {
      method: "POST",
      auth: false,
      body: { email, password },
    });
    if (result.access_token && result.user?.id) {
      this.#writeSession(result, this.rememberSession);
    }
    return result;
  }

  async resendSignup(email) {
    this.#assertConfigured();
    return this.#request(`/auth/v1/resend${emailRedirectQuery()}`, {
      method: "POST",
      auth: false,
      body: { type: "signup", email },
    });
  }

  async completeAuthRedirect({ hash = globalThis.location?.hash || "", cleanUrl } = {}) {
    const params = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
    const accessToken = params.get("access_token");
    const errorDescription = params.get("error_description") || params.get("error");
    if (!accessToken && !errorDescription) return null;

    (cleanUrl || (() => {
      if (globalThis.history && globalThis.location) {
        globalThis.history.replaceState(null, "", `${globalThis.location.pathname}${globalThis.location.search}`);
      }
    }))();

    if (errorDescription) throw new Error(errorDescription.replace(/\+/g, " "));
    const user = await this.#request("/auth/v1/user", { method: "GET", token: accessToken });
    if (!user?.id) throw new Error("Email confirmation succeeded, but Supabase did not return a valid user session.");
    const expiresIn = Number(params.get("expires_in")) || 3600;
    const session = {
      access_token: accessToken,
      refresh_token: params.get("refresh_token"),
      token_type: params.get("token_type") || "bearer",
      expires_in: expiresIn,
      expires_at: Number(params.get("expires_at")) || Math.floor(Date.now() / 1000) + expiresIn,
      user,
    };
    this.#writeSession(session, this.rememberSession);
    return session;
  }

  async signOut() {
    const session = this.session;
    try {
      if (session) await this.#request("/auth/v1/logout", { method: "POST" });
    } finally {
      this.storage?.removeItem(this.sessionKey);
      this.persistentStorage?.removeItem(this.sessionKey);
    }
  }

  async listSongs() {
    this.#assertConfigured();
    const rows = await this.#request(`/rest/v1/songs?select=${encodeURIComponent(SONG_FIELDS)}&order=title.asc`, {
      method: "GET",
    });
    if (!Array.isArray(rows)) throw new Error("The cloud catalog returned an invalid response.");
    return rows.map((row) => ({ ...row, ...normalizeSong(row) }));
  }

  async deleteSong(song) {
    this.#assertConfigured();
    const session = this.session;
    if (!session) throw new Error("Sign in before deleting a song.");
    if (!song?.id || song.owner_id !== session.user.id || song.is_published || !Number.isInteger(song.revision) || song.revision < 1) {
      throw new Error("Only your own saved private songs can be deleted.");
    }
    const query = new URLSearchParams({
      id: `eq.${song.id}`,
      owner_id: `eq.${session.user.id}`,
      revision: `eq.${song.revision}`,
      is_published: "eq.false",
    });
    const rows = await this.#request(`/rest/v1/songs?${query}`, {
      method: "DELETE",
      headers: { Prefer: "return=representation" },
    });
    if (!Array.isArray(rows)) throw new Error("The cloud returned an invalid response. Sync latest to check your library.");
    if (rows.length === 0) {
      const error = new Error("This song changed or was removed on another device. Nothing was deleted; use Sync latest to review your library.");
      error.code = "REVISION_CONFLICT";
      throw error;
    }
    return rows[0];
  }

  async saveSong(song, existing = null) {
    this.#assertConfigured();
    const session = this.session;
    if (!session) throw new Error("Sign in before saving a song.");
    const normalized = normalizeSong(song);
    if (existing && songFingerprint(existing) === songFingerprint(normalized)) {
      return { song: existing, unchanged: true };
    }

    if (existing?.owner_id === session.user.id) {
      const query = new URLSearchParams({ id: `eq.${existing.id}`, revision: `eq.${existing.revision}` });
      const rows = await this.#request(`/rest/v1/songs?${query}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: normalized,
      });
      if (rows.length === 0) {
        const latest = (await this.listSongs()).find(({ id }) => id === existing.id);
        const conflict = new Error("This song changed on another device. Your edits are still here; sync the latest copy before saving again.");
        conflict.code = "REVISION_CONFLICT";
        conflict.latest = latest || null;
        throw conflict;
      }
      return { song: rows[0], unchanged: false };
    }

    const alreadySaved = (await this.listSongs()).find((candidate) =>
      candidate.owner_id === session.user.id && songFingerprint(candidate) === songFingerprint(normalized));
    if (alreadySaved) return { song: alreadySaved, unchanged: true };

    try {
      const rows = await this.#request("/rest/v1/songs", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: { ...normalized, owner_id: session.user.id, license: "user-provided", is_published: false },
      });
      return { song: rows[0], unchanged: false };
    } catch (error) {
      if (error.status !== 409) throw error;
      const duplicate = (await this.listSongs()).find((candidate) =>
        candidate.owner_id === session.user.id && songFingerprint(candidate) === songFingerprint(normalized));
      if (duplicate) return { song: duplicate, unchanged: true };
      throw error;
    }
  }

  async #request(path, { method, auth = true, token, headers = {}, body } = {}) {
    const sessionToken = token || (auth ? await this.#authorizedToken() : null);
    const response = await this.fetcher(`${this.url}${path}`, {
      method,
      headers: {
        apikey: this.key,
        ...(sessionToken ? { Authorization: `Bearer ${sessionToken}` } : { Authorization: `Bearer ${this.key}` }),
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(payload?.msg || payload?.message || payload?.error_description || payload?.hint || payload?.details || payload?.error || `Request failed (${response.status}).`);
      error.status = response.status;
      throw error;
    }
    return payload;
  }

  async #authorizedToken() {
    const session = this.session;
    if (!session) return null;
    if (session.refresh_token && session.expires_at && session.expires_at <= Math.floor(Date.now() / 1000) + 60) {
      if (!this.refreshPromise) {
        this.refreshPromise = this.#refreshSession(session).finally(() => {
          this.refreshPromise = null;
        });
      }
      return this.refreshPromise;
    }
    return session.access_token;
  }

  async #refreshSession(session) {
    const refreshed = await this.#request("/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      auth: false,
      body: { refresh_token: session.refresh_token },
    });
    if (!refreshed.access_token || !refreshed.user?.id) {
      throw new Error("Your session expired and Supabase could not refresh it. Please sign in again.");
    }
    if (this.session?.refresh_token !== session.refresh_token) {
      throw new Error("Your session changed while refreshing. Please try again.");
    }
    const persistent = Boolean(this.persistentStorage?.getItem(this.sessionKey));
    this.#writeSession(refreshed, persistent);
    return refreshed.access_token;
  }

  #writeSession(session, persistent = false) {
    const target = persistent ? this.persistentStorage : this.storage;
    const other = persistent ? this.storage : this.persistentStorage;
    target?.setItem(this.sessionKey, JSON.stringify(session));
    other?.removeItem(this.sessionKey);
  }

  #assertConfigured() {
    if (!this.configured) throw new Error("Add your Supabase project URL and publishable key to config.js first.");
  }
}
