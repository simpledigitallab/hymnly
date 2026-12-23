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
