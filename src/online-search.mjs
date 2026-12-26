import { normalizeSong } from "./catalog.mjs";

const API = "https://api.churchapps.org/commons/songs";
const LANGUAGES = { English: "en", Russian: "ru" };
const MAX_RESULTS = 10;

export function webSearchUrls(query) {
  const text = query.trim();
  if (!text) return null;
  const google = new URL("https://www.google.com/search");
  google.searchParams.set("q", `${text} ${/\p{Script=Cyrillic}/u.test(text) ? "текст песни" : "lyrics"}`);
  const holyChords = new URL("https://www.google.com/search");
  holyChords.searchParams.set("q", `site:holychords.pro ${text}`);
  const hymnary = new URL("https://hymnary.org/search");
  hymnary.searchParams.set("qu", text);
  const bing = new URL("https://www.bing.com/search");
  bing.searchParams.set("q", `${text} ${/\p{Script=Cyrillic}/u.test(text) ? "текст песни" : "Christian song lyrics"}`);
  return { google: google.href, bing: bing.href, holyChords: holyChords.href, hymnary: hymnary.href };
}

function documentedOldPublication(rights) {
  const match = typeof rights?.basis === "string" && rights.basis.match(/\bpublished\s+(?:in\s+)?(\d{4})\b/i);
  return Boolean(match && Number(match[1]) <= new Date().getUTCFullYear() - 96);
}

export function parseChordPro(input) {
  const sections = [];
  let label = "Verse 1";
  let lines = [];
  const flush = () => {
    const text = lines.join("\n").trim();
    if (text) sections.push({ type: label, text });
    lines = [];
  };
  for (const raw of input.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    const headingText = line.match(/^\{(?:c|comment):\s*(.*?)\s*\}$/i)?.[1] || line;
    const heading = headingText.match(/^(verse|chorus|bridge|refrain|outro|tag|куплет|припев|бридж)(?:\s+(\d+))?[:]?$/i);
    if (heading) {
      flush();
      label = `${heading[1]}${heading[2] ? ` ${heading[2]}` : ""}`;
    } else if (!line.startsWith("{") && !line.startsWith("#")) {
      lines.push(raw.replace(/\[[A-G](?:#|b)?[^\]\s]*\]/g, ""));
    }
  }
  flush();
  return sections;
}

export function publicDomainSong(song) {
  if (!song || song.license !== "PD" || song.rights?.text?.license !== "PD" ||
    !documentedOldPublication(song.rights.text)) return null;
  const translated = Boolean(song.language === "Russian" || song.parentSongId || song.parent?.id ||
    /\btr\.|translat(?:ion|ed)|перевод/i.test(`${song.writer || ""} ${song.relationLabel || ""}`));
  if (translated && (song.rights?.translation?.license !== "PD" ||
    !documentedOldPublication(song.rights.translation))) return null;
  const language = LANGUAGES[song.language];
  if (!language || typeof song.chordPro !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(song.id || "")) return null;
  const normalized = normalizeSong({ title: song.title, language, sections: parseChordPro(song.chordPro) });
  return {
    ...normalized,
    id: `worshipcommons-${song.id}`,
    license: `Public domain in the US (source assessment) · ${song.writer || "Writer unknown"} · WorshipCommons`,
    sourceUrl: `https://worshipcommons.org/songs/${song.id}`,
    owner_id: null,
    is_published: true,
  };
}

export async function searchOnline(query, language, { fetcher = fetch, signal } = {}) {
  const params = new URLSearchParams({ q: query });
  if (language === "en") params.set("language", "English");
  if (language === "ru") params.set("language", "Russian");
  const get = async (url) => {
    const response = await fetcher(url, { signal, credentials: "omit" });
    if (!response.ok) throw new Error(`WorshipCommons request failed (${response.status}).`);
    return response.json();
  };
  const rows = await get(`${API}?${params}`);
  if (!Array.isArray(rows)) throw new Error("WorshipCommons returned an invalid search response.");
  const candidates = rows.filter((row) => row?.license === "PD" && LANGUAGES[row.language] &&
    (language === "all" || LANGUAGES[row.language] === language) &&
    /^[A-Za-z0-9_-]{1,80}$/.test(row.id || "")).slice(0, MAX_RESULTS);
  const details = await Promise.all(candidates.map((row) => get(`${API}/${encodeURIComponent(row.id)}`)));
  const songs = [];
  for (let i = 0; i < details.length; i++) {
    const detail = details[i];
    if (detail?.id !== candidates[i].id) throw new Error("WorshipCommons returned a mismatched song.");
    const song = publicDomainSong(detail);
    if (song) songs.push(song);
  }
  return { songs, limited: candidates.length === MAX_RESULTS };
}
