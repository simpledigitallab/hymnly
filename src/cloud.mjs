import { normalizeSong, songFingerprint } from "./catalog.mjs";

const SONG_FIELDS = "id,title,language,sections,license,is_published,owner_id,revision,updated_at";

export class HymnlyCloud {
  constructor({ url, key, storage = globalThis.sessionStorage, fetcher = (...args) => globalThis.fetch(...args) } = {}) {
    this.url = (url || "").replace(/\/+$/, "");
    this.key = key || "";
    this.storage = storage;
    this.fetcher = fetcher;
    this.sessionKey = "hymnly-auth-session";
  }

  get configured() {
    return Boolean(this.url && this.key);
  }

  get session() {
    if (!this.configured) return null;
    try {
      const session = JSON.parse(this.storage.getItem(this.sessionKey) || "null");
      if (!session?.access_token || !session?.user?.id) return null;
      return session;
    } catch {
      return null;
    }
  }

  async signIn(email, password, create = false) {
    this.#assertConfigured();
    const path = create ? "/auth/v1/signup" : "/auth/v1/token?grant_type=password";
    const result = await this.#request(path, {
      method: "POST",
      auth: false,
      body: { email, password },
    });
    if (result.access_token && result.user?.id) {
      this.storage.setItem(this.sessionKey, JSON.stringify(result));
    }
    return result;
  }

  async signOut() {
    const session = this.session;
    if (session) {
      try {
        await this.#request("/auth/v1/logout", { method: "POST", token: session.access_token });
      } finally {
        this.storage.removeItem(this.sessionKey);
      }
    }
  }

  async listSongs() {
    this.#assertConfigured();
    const rows = await this.#request(`/rest/v1/songs?select=${encodeURIComponent(SONG_FIELDS)}&order=title.asc`, {
      method: "GET",
      token: this.session?.access_token,
    });
    if (!Array.isArray(rows)) throw new Error("The cloud catalog returned an invalid response.");
    return rows.map((row) => ({ ...row, ...normalizeSong(row) }));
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
        token: session.access_token,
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
        token: session.access_token,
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
    const sessionToken = token || (auth ? this.session?.access_token : null);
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

  #assertConfigured() {
    if (!this.configured) throw new Error("Add your Supabase project URL and publishable key to config.js first.");
  }
}
