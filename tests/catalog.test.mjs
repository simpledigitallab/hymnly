import test from "node:test";
import assert from "node:assert/strict";
import { combineCatalog, demoSongs, normalizeSong, searchSongs, songFingerprint } from "../src/catalog.mjs";

test("searches titles and lyric text in English and Russian", () => {
  assert.equal(searchSongs(demoSongs, "steady mercy").length, 1);
  assert.equal(searchSongs(demoSongs, "пути", "ru")[0].id, "demo-svet-na-puti-ru");
  assert.equal(searchSongs(demoSongs, "пути", "en").length, 0);
});

test("search ignores punctuation and honors aliases when a saved copy replaces an example", () => {
  const hymn = {
    id: "original", title: "O Mighty God", language: "en",
    searchTerms: ["How Great Thou Art"], sections: [{ type: "Verse 1", text: "An original text" }],
  };
  const saved = { ...hymn, id: "saved", owner_id: "user-1", is_published: false, searchTerms: undefined };
  const combined = combineCatalog([hymn], [saved], "user-1");
  assert.deepEqual(combined.map(({ id }) => id), ["saved"]);
  assert.equal(searchSongs(combined, "how great thou art")[0].id, "saved");
  assert.equal(searchSongs([{ ...hymn, title: "Holy, Holy, Holy!" }], "holy holy holy").length, 1);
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

test("saved example replaces only the identical built-in example for its owner", () => {
  const saved = { ...demoSongs[0], id: "saved-1", owner_id: "user-1", is_published: false };
  const results = combineCatalog(demoSongs, [saved], "user-1");
  assert.deepEqual(results.map(({ id }) => id), [demoSongs[1].id, "saved-1"]);
  const modified = { ...saved, title: "My arrangement" };
  assert.equal(combineCatalog(demoSongs, [modified], "user-1").length, 3);
  assert.equal(combineCatalog(demoSongs, [], "user-1").length, 2);
});
