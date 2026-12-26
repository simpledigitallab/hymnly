import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { searchSongs } from "../src/catalog.mjs";
import { loadPublicCatalog } from "../src/public-catalog.mjs";

test("the public hymn library retries failures, validates data, and supports real searches", async () => {
  await assert.rejects(loadPublicCatalog(async () => ({ ok: false, status: 503 })), /503/);
  const data = JSON.parse(await readFile(new URL("../data/public-hymns.json", import.meta.url), "utf8"));
  let requests = 0;
  const songs = await loadPublicCatalog(async (url, options) => {
    requests++;
    assert.equal(url, "./data/public-hymns.json");
    assert.equal(options.credentials, "omit");
    return { ok: true, json: async () => data };
  });
  assert.ok(songs.length >= 2000);
  assert.equal(new Set(songs.map((song) => song.id)).size, songs.length);
  assert.ok(songs.every((song) => ["en", "ru"].includes(song.language)));
  assert.equal(searchSongs(songs, "how great thou art")[0].title, "O Mighty God");
  assert.equal(searchSongs(songs, "великий бог")[0].language, "en");
  assert.equal(searchSongs(songs, "how great thou art", "ru").length, 0);
  assert.ok(searchSongs(songs, "amazing grace").some((song) => song.title === "Amazing Grace"));
  assert.ok(searchSongs(songs, "holy holy holy").some((song) => song.title.startsWith("Holy, Holy, Holy")));
  const original = searchSongs(songs, "how great thou art")[0];
  assert.ok(original.sections.some((section) => section.type === "Chorus"));
  assert.match(original.license, /1925.*Different from the familiar Hine version/);
  assert.equal(original.sections.filter((section) => section.type.startsWith("Verse")).length, 5);
  assert.equal((await loadPublicCatalog()).length, songs.length);
  assert.equal(requests, 1);
});
