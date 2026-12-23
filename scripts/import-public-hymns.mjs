import { readFile } from "node:fs/promises";
import { normalizeSong } from "../src/catalog.mjs";

const [englishPath, extrasPath] = process.argv.slice(2);
if (!englishPath || !extrasPath) {
  throw new Error("Usage: node scripts/import-public-hymns.mjs hymns.json verified-hymns.json");
}

const source = JSON.parse(await readFile(englishPath, "utf8"));
if (!Array.isArray(source.hymns)) throw new Error("Invalid Hymn Desk catalog.");
let excluded = 0;
const songs = [];
for (const hymn of source.hymns) {
  const sourceUrl = typeof hymn.sourceUrl === "string" && /^https:\/\/hymnary\.org\/[^\s]*$/.test(hymn.sourceUrl)
    ? hymn.sourceUrl : null;
  if (!/^Public Domain\b/i.test(hymn.rights?.words || "") ||
      !/^(?:Public Domain\b|Not applicable\b)/i.test(hymn.rights?.translation || "") ||
      !Number.isInteger(hymn.wordsYear) || hymn.wordsYear > 1930 ||
      !sourceUrl ||
      typeof hymn.lyrics !== "string" || !/^[a-z0-9-]+$/.test(hymn.id || "")) {
    excluded++;
    continue;
  }
  const sections = hymn.lyrics.split(/\r?\n\s*\r?\n/).map((paragraph, index) => {
    let text = paragraph.trim();
    const label = text.match(/^(?:\[)?(chorus|refrain|bridge|verse)(?:\s+(\d+))?(?:\])?[:.]?\s*/i);
    if (label) {
      text = text.slice(label[0].length).trim();
      return { type: `${label[1]}${label[2] ? ` ${label[2]}` : ""}`, text };
    }
    const numbered = text.match(/^(\d+)[.)]?\s+/);
    if (numbered) text = text.slice(numbered[0].length);
    return { type: `Verse ${numbered?.[1] || index + 1}`, text };
  });
  try {
    const normalized = normalizeSong({ title: hymn.title, language: "en", sections });
    songs.push({
      ...normalized,
      id: `hymndesk-${hymn.id}`,
      license: `Public domain in the US · ${hymn.author || "Writer unknown"} · Hymn Desk`,
      sourceUrl,
      is_published: true,
      owner_id: null,
    });
  } catch (error) {
    excluded++;
    console.error(`Excluded invalid hymn ${hymn.id}: ${error.message}`);
  }
}

const extras = JSON.parse(await readFile(extrasPath, "utf8"));
if (!Array.isArray(extras)) throw new Error("Invalid verified hymn list.");
for (const hymn of extras) {
  if (!/^verified-[a-z0-9-]+$/.test(hymn.id || "") ||
      typeof hymn.sourceUrl !== "string" || !/^https:\/\/hymnary\.org\/[^\s]*$/.test(hymn.sourceUrl)) {
    throw new Error(`Invalid verified hymn metadata: ${hymn.id}`);
  }
  songs.push({ ...hymn, ...normalizeSong(hymn), owner_id: null, is_published: true });
}
console.error(`Imported ${songs.length} public-domain songs; excluded ${excluded} records.`);
process.stdout.write(`${JSON.stringify({ songs })}\n`);
