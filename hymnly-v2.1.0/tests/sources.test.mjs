import test from "node:test";
import assert from "node:assert/strict";
import { searchAuthorizedSources, sourceCapabilities } from "../src/sources/index.mjs";
import { webSearchUrls } from "../src/online-search.mjs";

test("source registry distinguishes in-app lyrics retrieval from external discovery", () => {
  assert.equal(sourceCapabilities.find((source) => source.id === "worshipcommons").retrievesLyrics, true);
  assert.equal(sourceCapabilities.find((source) => source.id === "holychords").retrievesLyrics, false);
  assert.equal(sourceCapabilities.find((source) => source.id === "hymnary").mode, "discovery");
});

test("broader discovery links include Google, Bing, HolyChords, and Hymnary", () => {
  const links = webSearchUrls("Amazing Grace");
  assert.match(links.google, /google\.com/);
  assert.match(links.bing, /bing\.com/);
  assert.match(links.holyChords, /holychords\.pro/);
  assert.match(links.hymnary, /hymnary\.org/);
});

test("authorized-source adapter returns normalized source information", async () => {
  const result = await searchAuthorizedSources("test", "all", {
    fetcher: async () => ({ ok: true, json: async () => [] }),
  });
  assert.deepEqual(result.songs, []);
  assert.equal(result.sources[0].id, "worshipcommons");
});
