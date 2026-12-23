import { normalizeSong, songSearchText } from "./catalog.mjs";

let pending;

export function loadPublicCatalog(fetcher = fetch) {
  if (!pending) {
    pending = (async () => {
      const response = await fetcher("./data/public-hymns.json", { credentials: "omit" });
      if (!response.ok) throw new Error(`Public hymn library request failed (${response.status}).`);
      const data = await response.json();
      if (!Array.isArray(data?.songs)) throw new Error("The public hymn library has an invalid format.");
      return data.songs.map((song) => {
        const normalized = normalizeSong(song);
        const url = new URL(song.sourceUrl);
        if (url.protocol !== "https:" || !["hymnary.org", "worshipcommons.org"].includes(url.hostname) ||
            url.username || url.password || typeof song.id !== "string" ||
            !/^(?:hymndesk|worshipcommons)-[A-Za-z0-9_-]+$/.test(song.id) ||
            typeof song.license !== "string" ||
            (song.searchTerms !== undefined && (!Array.isArray(song.searchTerms) ||
              song.searchTerms.some((term) => typeof term !== "string")))) {
          throw new Error("The public hymn library contains invalid source metadata.");
        }
        const result = { ...song, ...normalized, sourceUrl: url.href, owner_id: null, is_published: true };
        return { ...result, searchIndex: songSearchText(result) };
      });
    })().catch((error) => {
      pending = undefined;
      throw error;
    });
  }
  return pending;
}
