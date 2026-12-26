import test from "node:test";
import assert from "node:assert/strict";
import { parseChordPro, publicDomainSong, searchOnline, webSearchUrls } from "../src/online-search.mjs";

const original = {
  id: "original-1",
  title: "An original test song",
  writer: "Example Writer",
  language: "English",
  license: "PD",
  rights: { text: { license: "PD", basis: "published 1800" } },
  chordPro: "Verse 1\n[C]A test line\nAnother line\n\nChorus\n{c: Chorus}\n[G]Sing together",
};

function response(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

test("builds safe Google and HolyChords discovery links for English and Russian", () => {
  assert.equal(webSearchUrls("  "), null);
  for (const [query, expected] of [
    ["  Amazing Grace & hope  ", "Amazing Grace & hope lyrics"],
    ["Великий Бог", "Великий Бог текст песни"],
  ]) {
    const links = webSearchUrls(query);
    const google = new URL(links.google);
    const holyChords = new URL(links.holyChords);
    assert.equal(google.origin, "https://www.google.com");
    assert.equal(google.searchParams.get("q"), expected);
    assert.equal(holyChords.searchParams.get("q"), `site:holychords.pro ${query.trim()}`);
    assert.deepEqual([...holyChords.searchParams.keys()], ["q"]);
  }
  const link = new URL(webSearchUrls("x&source=attacker#fragment").holyChords);
  assert.equal(link.searchParams.get("q"), "site:holychords.pro x&source=attacker#fragment");
  assert.equal(link.hash, "");
});

test("separates labeled sections and removes ChordPro chords and directives", () => {
  assert.deepEqual(parseChordPro(original.chordPro), [
    { type: "Verse 1", text: "A test line\nAnother line" },
    { type: "Chorus", text: "Sing together" },
  ]);
});

test("only imports public-domain text with separate translation rights when needed", () => {
  assert.equal(publicDomainSong(original).language, "en");
  assert.equal(publicDomainSong({ ...original, license: "CC-BY" }), null);
  assert.equal(publicDomainSong({ ...original, rights: null }), null);
  assert.equal(publicDomainSong({ ...original, rights: { text: { license: "PD", basis: "published 2000" } } }), null);
  const translation = { ...original, parentSongId: "parent", language: "Russian", title: "Песня" };
  assert.equal(publicDomainSong(translation), null);
  assert.equal(publicDomainSong({ ...translation, rights: { ...original.rights, translation: { license: "PD" } } }), null);
  assert.equal(publicDomainSong({ ...translation, rights: { ...original.rights, translation: { license: "PD", basis: "published 1890" } } }).language, "ru");
  assert.equal(publicDomainSong({ ...original, language: "Russian", title: "Песня" }), null);
  assert.equal(publicDomainSong({ ...original, writer: "Writer · tr. Someone" }), null);
  assert.equal(publicDomainSong({ ...original, writer: "Writer", relationLabel: "Translated by Someone" }), null);
});

test("searches the source and fetches lyrics only for public-domain candidates", async () => {
  const calls = [];
  const result = await searchOnline("test & song", "en", { fetcher: async (url, options) => {
    calls.push({ url, options });
    if (calls.length === 1) return response([
      { id: original.id, language: "English", license: "PD" },
      { id: "not-pd", language: "English", license: "WC" },
      { id: "../invalid", language: "English", license: "PD" },
    ]);
    return response(original);
  } });
  assert.equal(result.songs.length, 1);
  assert.equal(result.songs[0].id, "worshipcommons-original-1");
  assert.equal(calls.length, 2);
  assert.equal(new URL(calls[0].url).searchParams.get("q"), "test & song");
  assert.equal(new URL(calls[0].url).searchParams.get("language"), "English");
  assert.ok(calls.every(({ options }) => options.credentials === "omit"));
});

test("surfaces API errors and refuses mismatched song details", async () => {
  await assert.rejects(searchOnline("test", "all", { fetcher: async () => response({}, 503) }), /503/);
  await assert.rejects(searchOnline("test", "all", { fetcher: async (url) =>
    response(url.includes("?") ? [{ id: "one", language: "English", license: "PD" }] : original),
  }), /mismatched/);
});
