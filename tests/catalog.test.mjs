import test from "node:test";
import assert from "node:assert/strict";
import { demoSongs, normalizeSong, searchSongs, songFingerprint } from "../src/catalog.mjs";

test("searches titles and lyric text in English and Russian", () => {
  assert.equal(searchSongs(demoSongs, "steady mercy").length, 1);
  assert.equal(searchSongs(demoSongs, "пути", "ru")[0].id, "demo-svet-na-puti-ru");
  assert.equal(searchSongs(demoSongs, "пути", "en").length, 0);
});

test("normalizes whitespace but validates language, title, labels, and section limits", () => {
  const song = normalizeSong({
    title: "  A song  ",
    language: "en",
    sections: [{ type: " Verse 1 ", text: "  line  " }],
  });
  assert.deepEqual(song, { title: "A song", language: "en", sections: [{ type: "Verse 1", text: "line" }] });
  assert.throws(() => normalizeSong({ title: "x", language: "fr", sections: [{ type: "Verse", text: "line" }] }));
  assert.throws(() => normalizeSong({ title: "x", language: "en", sections: [] }));
  assert.throws(() => normalizeSong({ title: "x", language: "en", sections: [{ type: "", text: "line" }] }));
});

test("fingerprints ignore irrelevant row metadata and preserve substantive content", () => {
  const original = demoSongs[0];
  assert.equal(songFingerprint(original), songFingerprint({ ...original, revision: 6, owner_id: "user-1" }));
  assert.notEqual(songFingerprint(original), songFingerprint({ ...original, title: "A different title" }));
});
