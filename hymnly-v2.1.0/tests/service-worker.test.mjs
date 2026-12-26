import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

test("service worker caches only the app shell and ignores private requests", async () => {
  const source = await readFile(new URL("../sw.js", import.meta.url), "utf8");
  const listeners = {};
  const cachedRequests = [];
  const cache = {
    addAll: async (requests) => { cachedRequests.push(...requests); },
    match: async () => undefined,
  };
  const cacheNames = ["hymnly-shell-old", "another-app", "hymnly-shell-__RELEASE_VERSION__"];
  const deleted = [];
  const caches = {
    open: async () => cache,
    keys: async () => cacheNames,
    delete: async (name) => { deleted.push(name); },
  };
  let claimed = false;
  const self = {
    registration: { scope: "https://example.test/hymnly/" },
    addEventListener: (type, listener) => { listeners[type] = listener; },
    skipWaiting: async () => {},
    clients: { claim: async () => { claimed = true; } },
  };
  vm.runInNewContext(source, { self, caches, Request, URL, Set, Promise, fetch: async () => "network" });
  let pending;
  listeners.install({ waitUntil: (promise) => { pending = promise; } });
  await pending;
  assert.ok(cachedRequests.some((request) => request.url === "https://example.test/hymnly/src/app.mjs"));
  assert.ok(cachedRequests.some((request) => request.url === "https://example.test/hymnly/data/public-hymns.json"));
  assert.ok(cachedRequests.some((request) => request.url === "https://example.test/hymnly/icons/apple-touch-icon.png"));
  assert.ok(cachedRequests.some((request) => request.url === "https://example.test/hymnly/src/personal-library.mjs"));
  assert.ok(cachedRequests.some((request) => request.url === "https://example.test/hymnly/src/sources/index.mjs"));
  assert.ok(cachedRequests.every((request) => request.url.startsWith(self.registration.scope)));

  listeners.activate({ waitUntil: (promise) => { pending = promise; } });
  await pending;
  assert.deepEqual(deleted, ["hymnly-shell-old"]);
  assert.equal(claimed, true);

  let intercepted = false;
  const respondWith = (promise) => { intercepted = true; pending = promise; };
  listeners.fetch({ request: { method: "GET", url: "https://project.supabase.co/rest/v1/songs" }, respondWith });
  listeners.fetch({ request: { method: "GET", url: "https://api.churchapps.org/commons/songs?q=test" }, respondWith });
  listeners.fetch({ request: { method: "POST", url: "https://example.test/hymnly/index.html" }, respondWith });
  listeners.fetch({ request: { method: "GET", url: "https://example.test/hymnly/private-data" }, respondWith });
  assert.equal(intercepted, false);
  listeners.fetch({ request: { method: "GET", url: "https://example.test/hymnly/styles.css" }, respondWith });
  assert.equal(intercepted, true);
  assert.equal(await pending, "network");
});
