import { searchOnline } from "../online-search.mjs";

// Only sources with a documented, permitted retrieval route belong in this list.
// HolyChords, Hymnary and general web discovery remain external discovery links
// until an API or permission for in-app lyrics display is established.
export const sourceCapabilities = Object.freeze([
  { id: "hymnly", name: "Hymnly library", mode: "local", retrievesLyrics: true },
  { id: "worshipcommons", name: "WorshipCommons", mode: "api", retrievesLyrics: true },
  { id: "holychords", name: "HolyChords", mode: "discovery", retrievesLyrics: false },
  { id: "hymnary", name: "Hymnary.org", mode: "discovery", retrievesLyrics: false },
  { id: "web", name: "Web search", mode: "discovery", retrievesLyrics: false },
]);

export async function searchAuthorizedSources(query, language, options = {}) {
  const result = await searchOnline(query, language, options);
  return {
    songs: result.songs.map((song) => ({ ...song, sourceId: "worshipcommons", sourceName: "WorshipCommons" })),
    sources: [{ id: "worshipcommons", name: "WorshipCommons", status: "searched", resultCount: result.songs.length }],
    limited: result.limited,
  };
}
