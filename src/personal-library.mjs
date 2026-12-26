import { normalizeSong } from "./catalog.mjs";

const STORAGE_KEY = "hymnly-personal-library-v1";

function emptyState() {
  return { favorites: [], recent: [], collections: {}, offlineSongs: [] };
}

export function loadPersonalLibrary(storage = globalThis.localStorage) {
  try {
    const value = JSON.parse(storage?.getItem(STORAGE_KEY) || "null");
    if (!value || typeof value !== "object") return emptyState();
    return {
      favorites: Array.isArray(value.favorites) ? value.favorites.filter((id) => typeof id === "string") : [],
      recent: Array.isArray(value.recent) ? value.recent.filter((id) => typeof id === "string").slice(0, 50) : [],
      collections: value.collections && typeof value.collections === "object" && !Array.isArray(value.collections)
        ? Object.fromEntries(Object.entries(value.collections).filter(([name, ids]) => typeof name === "string" && Array.isArray(ids)).map(([name, ids]) => [name, ids.filter((id) => typeof id === "string")]))
        : {},
      offlineSongs: Array.isArray(value.offlineSongs) ? value.offlineSongs.filter((song) => {
        try { normalizeSong(song); return true; } catch { return false; }
      }) : [],
    };
  } catch {
    return emptyState();
  }
}

export function savePersonalLibrary(library, storage = globalThis.localStorage) {
  const safe = {
    favorites: [...new Set(library.favorites || [])],
    recent: [...new Set(library.recent || [])].slice(0, 50),
    collections: Object.fromEntries(Object.entries(library.collections || {}).map(([name, ids]) => [name, [...new Set(ids)]])),
    offlineSongs: Array.isArray(library.offlineSongs) ? library.offlineSongs.slice(0, 100) : [],
  };
  try { storage?.setItem(STORAGE_KEY, JSON.stringify(safe)); } catch { /* Local preferences are optional if browser storage is unavailable. */ }
  return safe;
}

export function toggleFavorite(library, songId) {
  const favorites = new Set(library.favorites);
  if (favorites.has(songId)) favorites.delete(songId);
  else favorites.add(songId);
  return { ...library, favorites: [...favorites] };
}

export function recordRecent(library, songId) {
  return { ...library, recent: [songId, ...library.recent.filter((id) => id !== songId)].slice(0, 50) };
}

export function addToCollection(library, name, songId) {
  const cleanName = String(name || "").trim().slice(0, 60);
  if (!cleanName) throw new Error("Enter a collection name.");
  const collections = { ...library.collections };
  collections[cleanName] = [...new Set([...(collections[cleanName] || []), songId])];
  return { ...library, collections };
}

export function removeFromCollection(library, name, songId) {
  if (!library.collections[name]) return library;
  return { ...library, collections: { ...library.collections, [name]: library.collections[name].filter((id) => id !== songId) } };
}


export function cacheSongOffline(library, song) {
  const isPublicDomain = /public domain/i.test(song.license || "");
  const isUserOwned = Boolean(song.owner_id);
  const isOriginalDemo = /original demo|оригинальный пример/i.test(song.license || "");
  if (!isPublicDomain && !isUserOwned && !isOriginalDemo) {
    throw new Error("This song is not marked as public-domain or user-owned, so Hymnly will not cache it offline.");
  }
  const normalized = normalizeSong(song);
  const saved = {
    ...normalized,
    id: song.id,
    license: song.license || (isUserOwned ? "user-provided" : ""),
    sourceUrl: song.sourceUrl || undefined,
    searchTerms: Array.isArray(song.searchTerms) ? song.searchTerms.filter((term) => typeof term === "string") : undefined,
    sourceName: song.sourceName || undefined,
    owner_id: song.owner_id || null,
    is_published: Boolean(song.is_published),
  };
  return { ...library, offlineSongs: [...library.offlineSongs.filter((item) => item.id !== saved.id), saved] };
}

export function removeOfflineSong(library, songId) {
  return { ...library, offlineSongs: library.offlineSongs.filter((song) => song.id !== songId) };
}
