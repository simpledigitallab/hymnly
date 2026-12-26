import test from "node:test";
import assert from "node:assert/strict";
import { HymnlyCloud } from "../src/cloud.mjs";
import { demoSongs } from "../src/catalog.mjs";

class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}

function setup(fetcher) {
  const storage = new MemoryStorage();
  const cloud = new HymnlyCloud({ url: "https://example.supabase.co", key: "public-test-key", storage, fetcher });
  storage.setItem("hymnly-auth-session", JSON.stringify({
    access_token: "user-token",
    user: { id: "user-1", email: "singer@example.test" },
  }));
  return { cloud, storage };
}

function response(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

test("sign-in only calls the auth endpoint and does not create a cloud song", async () => {
  const calls = [];
  const cloud = new HymnlyCloud({
    url: "https://example.supabase.co",
    key: "public-test-key",
    storage: new MemoryStorage(),
    fetcher: async (url, options) => {
      calls.push({ url, options });
      return response({ access_token: "new-token", user: { id: "user-1" } });
    },
  });
  await cloud.signIn("singer@example.test", "local-test-password");
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/auth\/v1\/token\?grant_type=password$/);
  assert.equal(calls.some(({ url }) => url.includes("/rest/v1/songs")), false);
});

test("signup requests return to the exact app path", async () => {
  const calls = [];
  const previousLocation = globalThis.location;
  globalThis.location = { origin: "https://simpledigitallab.github.io", pathname: "/hymnly/" };
  try {
    const cloud = new HymnlyCloud({
      url: "https://example.supabase.co",
      key: "public-test-key",
      storage: new MemoryStorage(),
      fetcher: async (url, options) => {
        calls.push({ url, options });
        return response({ id: "user-1" });
      },
    });
    await cloud.signIn("singer@example.test", "local-test-password", true);
  } finally {
    if (previousLocation === undefined) delete globalThis.location;
    else globalThis.location = previousLocation;
  }
  assert.match(calls[0].url, /\/auth\/v1\/signup\?redirect_to=https%3A%2F%2Fsimpledigitallab\.github\.io%2Fhymnly%2F$/);
});

test("resend confirmation requests only an email confirmation", async () => {
  let call;
  const previousLocation = globalThis.location;
  globalThis.location = { origin: "https://simpledigitallab.github.io", pathname: "/hymnly/" };
  const cloud = new HymnlyCloud({
    url: "https://example.supabase.co",
    key: "public-test-key",
    storage: new MemoryStorage(),
    fetcher: async (url, options) => {
      call = { url, options };
      return response({});
    },
  });
  try {
    await cloud.resendSignup("singer@example.test");
  } finally {
    if (previousLocation === undefined) delete globalThis.location;
    else globalThis.location = previousLocation;
  }
  assert.match(call.url, /\/auth\/v1\/resend\?redirect_to=https%3A%2F%2Fsimpledigitallab\.github\.io%2Fhymnly%2F$/);
  assert.equal(call.options.method, "POST");
  assert.deepEqual(JSON.parse(call.options.body), { type: "signup", email: "singer@example.test" });
});

test("email confirmation callback stores the returned session and removes the token from the URL", async () => {
  const storage = new MemoryStorage();
  const calls = [];
  const cloud = new HymnlyCloud({
    url: "https://example.supabase.co",
    key: "public-test-key",
    storage,
    fetcher: async (url, options) => {
      calls.push({ url, options });
      return response({ id: "user-1", email: "singer@example.test" });
    },
  });
  let cleaned = false;
  const session = await cloud.completeAuthRedirect({
    hash: "#access_token=confirmed-token&refresh_token=refresh-token&expires_in=3600&type=signup",
    cleanUrl: () => { cleaned = true; },
  });
  assert.equal(session.access_token, "confirmed-token");
  assert.equal(session.refresh_token, "refresh-token");
  assert.equal(cloud.session.user.id, "user-1");
  assert.equal(cleaned, true);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/auth\/v1\/user$/);
  assert.equal(calls[0].options.headers.Authorization, "Bearer confirmed-token");
});

test("confirmation errors are surfaced and callback tokens are cleared", async () => {
  const cloud = new HymnlyCloud({
    url: "https://example.supabase.co",
    key: "public-test-key",
    storage: new MemoryStorage(),
    fetcher: async () => { throw new Error("Should not request an error callback"); },
  });
  let cleaned = false;
  await assert.rejects(
    cloud.completeAuthRedirect({
      hash: "#error=access_denied&error_description=Email+link+expired",
      cleanUrl: () => { cleaned = true; },
    }),
    /Email link expired/,
  );
  assert.equal(cleaned, true);
});

test("expired sessions refresh before cloud data requests", async () => {
  const storage = new MemoryStorage();
  storage.setItem("hymnly-auth-session", JSON.stringify({
    access_token: "expired-token",
    refresh_token: "refresh-token",
    expires_at: 1,
    user: { id: "user-1", email: "singer@example.test" },
  }));
  const calls = [];
  const cloud = new HymnlyCloud({
    url: "https://example.supabase.co",
    key: "public-test-key",
    storage,
    fetcher: async (url, options) => {
      calls.push({ url, options });
      if (url.includes("grant_type=refresh_token")) {
        return response({
          access_token: "fresh-token",
          refresh_token: "new-refresh-token",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: { id: "user-1", email: "singer@example.test" },
        });
      }
      return response([]);
    },
  });
  await Promise.all([cloud.listSongs(), cloud.listSongs()]);
  assert.match(calls[0].url, /grant_type=refresh_token/);
  assert.equal(calls[1].options.headers.Authorization, "Bearer fresh-token");
  assert.equal(calls[2].options.headers.Authorization, "Bearer fresh-token");
  assert.equal(calls.filter(({ url }) => url.includes("grant_type=refresh_token")).length, 1);
  assert.equal(cloud.session.refresh_token, "new-refresh-token");
});

test("saving unchanged content does not make a cloud write", async () => {
  const calls = [];
  const { cloud } = setup(async (url, options) => {
    calls.push({ url, options });
    return response([]);
  });
  const song = { ...demoSongs[0], owner_id: "user-1", id: "saved-1", revision: 3 };
  const result = await cloud.saveSong(song, song);
  assert.equal(result.unchanged, true);
  assert.equal(calls.length, 0);
});

test("re-saving an existing private copy is a no-op", async () => {
  const song = { ...demoSongs[0], owner_id: "user-1", id: "saved-1", revision: 1 };
  const calls = [];
  const { cloud } = setup(async (url, options) => {
    calls.push({ url, options });
    return response([song]);
  });
  const result = await cloud.saveSong(demoSongs[0]);
  assert.equal(result.unchanged, true);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/rest\/v1\/songs/);
  assert.equal(calls[0].options.method, "GET");
});

test("changed saves update only the expected revision", async () => {
  const saved = { ...demoSongs[0], owner_id: "user-1", id: "saved-1", revision: 4 };
  const changed = { ...saved, sections: [{ ...saved.sections[0], text: "A new line" }] };
  let call;
  const { cloud } = setup(async (url, options) => {
    call = { url, options };
    return response([{ ...changed, revision: 5 }]);
  });
  const result = await cloud.saveSong(changed, saved);
  assert.equal(call.options.method, "PATCH");
  assert.match(call.url, /revision=eq\.4/);
  assert.equal(JSON.parse(call.options.body).sections[0].text, "A new line");
  assert.equal(result.song.revision, 5);
  assert.equal(result.unchanged, false);
});

test("first explicit save creates one private row", async () => {
  let post;
  const { cloud } = setup(async (url, options) => {
    if (options.method === "GET") return response([]);
    post = { url, options };
    return response([{ ...demoSongs[0], id: "saved-1", owner_id: "user-1", revision: 1 }]);
  });
  const result = await cloud.saveSong(demoSongs[0]);
  assert.equal(post.options.method, "POST");
  assert.equal(JSON.parse(post.options.body).owner_id, "user-1");
  assert.equal(JSON.parse(post.options.body).is_published, false);
  assert.equal(result.unchanged, false);
});

test("a concurrent revision conflict preserves the caller's edits", async () => {
  const saved = { ...demoSongs[0], owner_id: "user-1", id: "saved-1", revision: 4 };
  const edited = { ...saved, sections: [{ ...saved.sections[0], text: "My local edit" }] };
  const latest = { ...saved, revision: 5, sections: [{ ...saved.sections[0], text: "Other device edit" }] };
  const { cloud } = setup(async (url, options) => {
    if (options.method === "PATCH") return response([], 200);
    if (options.method === "GET") return response([latest]);
    throw new Error("Unexpected request");
  });
  await assert.rejects(cloud.saveSong(edited, saved), (error) => {
    assert.equal(error.code, "REVISION_CONFLICT");
    assert.equal(error.latest.revision, 5);
    assert.equal(edited.sections[0].text, "My local edit");
    return true;
  });
});

test("deleting a private song targets its owner and exact revision", async () => {
  const song = { ...demoSongs[0], owner_id: "user-1", is_published: false, id: "saved-1", revision: 3 };
  let call;
  const { cloud } = setup(async (url, options) => {
    call = { url: new URL(url), options };
    return response([song]);
  });
  assert.deepEqual(await cloud.deleteSong(song), song);
  assert.equal(call.options.method, "DELETE");
  assert.equal(call.options.headers.Prefer, "return=representation");
  assert.equal(call.url.searchParams.get("id"), "eq.saved-1");
  assert.equal(call.url.searchParams.get("owner_id"), "eq.user-1");
  assert.equal(call.url.searchParams.get("revision"), "eq.3");
  assert.equal(call.url.searchParams.get("is_published"), "eq.false");
});

test("delete conflicts and failures do not report success", async () => {
  const song = { ...demoSongs[0], owner_id: "user-1", is_published: false, id: "saved-1", revision: 3 };
  const conflict = setup(async () => response([])).cloud;
  await assert.rejects(conflict.deleteSong(song), (error) => error.code === "REVISION_CONFLICT");
  const failed = setup(async () => response({ message: "Database unavailable" }, 503)).cloud;
  await assert.rejects(failed.deleteSong(song), /Database unavailable/);
  const invalid = setup(async () => response(null)).cloud;
  await assert.rejects(invalid.deleteSong(song), /invalid response/);
});

test("cannot delete examples, published songs, or another user's song", async () => {
  const { cloud } = setup(async () => { throw new Error("Unexpected request"); });
  await assert.rejects(cloud.deleteSong(demoSongs[0]), /own saved private songs/);
  await assert.rejects(cloud.deleteSong({ ...demoSongs[0], owner_id: "user-1" }), /own saved private songs/);
  await assert.rejects(cloud.deleteSong({ ...demoSongs[0], owner_id: "user-2", is_published: false }), /own saved private songs/);
});

test("remember-device option stores the session in persistent storage instead of session storage", async () => {
  const sessionStorage = new MemoryStorage();
  const persistentStorage = new MemoryStorage();
  const cloud = new HymnlyCloud({
    url: "https://example.supabase.co",
    key: "public-test-key",
    storage: sessionStorage,
    persistentStorage,
    fetcher: async () => response({ access_token: "remembered-token", refresh_token: "refresh", user: { id: "user-1" } }),
  });
  cloud.rememberSession = true;
  await cloud.signIn("singer@example.test", "local-test-password");
  assert.equal(sessionStorage.getItem("hymnly-auth-session"), null);
  assert.equal(JSON.parse(persistentStorage.getItem("hymnly-auth-session")).access_token, "remembered-token");
  assert.equal(cloud.session.access_token, "remembered-token");
});
