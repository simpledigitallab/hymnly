import test from "node:test";
import assert from "node:assert/strict";
import { addToCollection, cacheSongOffline, loadPersonalLibrary, recordRecent, removeFromCollection, removeOfflineSong, savePersonalLibrary, toggleFavorite } from "../src/personal-library.mjs";

class Storage {
  value = null;
  getItem() { return this.value; }
  setItem(_key, value) { this.value = value; }
}

test("personal library persists favorites, recent songs, and named collections", () => {
  const storage = new Storage();
  let library = loadPersonalLibrary(storage);
  library = toggleFavorite(library, "song-a");
  library = recordRecent(library, "song-a");
  library = recordRecent(library, "song-b");
  library = addToCollection(library, "Sunday", "song-a");
  library = savePersonalLibrary(library, storage);
  const restored = loadPersonalLibrary(storage);
  assert.deepEqual(restored.favorites, ["song-a"]);
  assert.deepEqual(restored.recent, ["song-b", "song-a"]);
  assert.deepEqual(restored.collections.Sunday, ["song-a"]);
  assert.deepEqual(removeFromCollection(restored, "Sunday", "song-a").collections.Sunday, []);
});

test("personal library tolerates corrupt storage and rejects empty collection names", () => {
  const storage = { getItem: () => "not-json" };
  assert.deepEqual(loadPersonalLibrary(storage), { favorites: [], recent: [], collections: {}, offlineSongs: [] });
  assert.throws(() => addToCollection(loadPersonalLibrary(storage), "  ", "song"), /collection name/i);
});


test("offline cache accepts public-domain and user-owned songs but rejects unverified copyrighted songs", () => {
  const library = loadPersonalLibrary(new Storage());
  const publicSong = { id: "pd-1", title: "Public Hymn", language: "en", license: "Public domain in the US", sections: [{ type: "Verse 1", text: "Words" }] };
  const cached = cacheSongOffline(library, publicSong);
  assert.equal(cached.offlineSongs[0].id, "pd-1");
  assert.throws(() => cacheSongOffline(library, { ...publicSong, id: "copyright-1", license: "Copyrighted" }), /not marked as public-domain/i);
  const privateSong = { ...publicSong, id: "mine", license: "user-provided", owner_id: "user-1" };
  assert.equal(cacheSongOffline(library, privateSong).offlineSongs[0].owner_id, "user-1");
  assert.equal(removeOfflineSong(cached, "pd-1").offlineSongs.length, 0);
});
