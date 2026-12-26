import { combineCatalog, demoSongs, normalizeSong, searchSongs, songFingerprint } from "./catalog.mjs";
import { HymnlyCloud } from "./cloud.mjs";
import { registerUpdates } from "./updates.mjs";
import { webSearchUrls } from "./online-search.mjs";
import { searchAuthorizedSources } from "./sources/index.mjs";
import { addToCollection, cacheSongOffline, loadPersonalLibrary, recordRecent, removeOfflineSong, savePersonalLibrary, toggleFavorite } from "./personal-library.mjs";
import { loadPublicCatalog } from "./public-catalog.mjs";

const config = globalThis.HYMNLY_CONFIG || {};
const cloud = new HymnlyCloud({ url: config.supabaseUrl, key: config.supabaseKey });
const languageNames = { en: "English", ru: "Русский" };

const elements = {
  searchForm: document.querySelector("#search-form"),
  search: document.querySelector("#song-search"),
  language: document.querySelector("#language-filter"),
  results: document.querySelector("#song-results"),
  empty: document.querySelector("#empty-results"),
  count: document.querySelector("#result-count"),
  catalogStatus: document.querySelector("#catalog-status"),
  onlineStatus: document.querySelector("#online-status"),
  webSearch: document.querySelector("#web-search"),
  googleSearch: document.querySelector("#google-search"),
  holyChordsSearch: document.querySelector("#holychords-search"),
  bingSearch: document.querySelector("#bing-search"),
  hymnarySearch: document.querySelector("#hymnary-search"),
  libraryFilter: document.querySelector("#library-filter"),
  collectionFilter: document.querySelector("#collection-filter"),
  newCollection: document.querySelector("#new-collection"),
  favorite: document.querySelector("#favorite-song"),
  offline: document.querySelector("#offline-song"),
  addToCollection: document.querySelector("#add-to-collection"),
  source: document.querySelector("#song-source"),
  rightsNote: document.querySelector("#song-rights-note"),
  title: document.querySelector("#song-title"),
  languagePill: document.querySelector("#song-language"),
  credit: document.querySelector("#song-credit"),
  lyrics: document.querySelector("#lyrics"),
  editor: document.querySelector("#editor"),
  edit: document.querySelector("#edit-song"),
  save: document.querySelector("#save-song"),
  deleteSong: document.querySelector("#delete-song"),
  saveCopy: document.querySelector("#save-as-copy"),
  cancel: document.querySelector("#cancel-edit"),
  saveStatus: document.querySelector("#save-status"),
  authForm: document.querySelector("#auth-form"),
  email: document.querySelector("#email"),
  password: document.querySelector("#password"),
  remember: document.querySelector("#remember-device"),
  signIn: document.querySelector("#sign-in"),
  signUp: document.querySelector("#sign-up"),
  resendConfirmation: document.querySelector("#resend-confirmation"),
  signedInPanel: document.querySelector("#signed-in-panel"),
  signedInEmail: document.querySelector("#signed-in-email"),
  accountLabel: document.querySelector("#account-label"),
  accountStatus: document.querySelector("#account-status"),
  account: document.querySelector(".account"),
};

let remoteSongs = [];
let publicSongs = [];
let onlineSongs = [];
let songs = [...demoSongs];
let selectedSong = songs[0];
let draft = null;
let lyricSize = 15;
let busy = false;
let searchController = null;
let searchGeneration = 0;
let personalLibrary = loadPersonalLibrary();

function setBusy(value) {
  busy = value;
  document.querySelector(".workspace").inert = value;
  document.querySelector(".search-panel").inert = value;
  elements.account.inert = value;
}

function isDirty() {
  if (!draft || !selectedSong) return false;
  try {
    return songFingerprint(draft) !== songFingerprint(selectedSong);
  } catch {
    return true;
  }
}

function rebuildCatalog() {
  const byId = new Map([...demoSongs, ...publicSongs, ...onlineSongs, ...personalLibrary.offlineSongs].map((song) => [song.id, song]));
  const localCatalog = [...byId.values()].filter((song) => !remoteSongs.some((remote) => remote.id === song.id));
  songs = combineCatalog(localCatalog, remoteSongs, cloud.session?.user.id);
}

function showStatus(target, text, isError = false) {
  target.textContent = text;
  target.classList.toggle("error", isError);
}

function cloneSong(song) {
  return { ...song, sections: song.sections.map((section) => ({ ...section })) };
}

function renderSong() {
  const song = draft || selectedSong;
  if (!song) return;
  elements.title.textContent = song.title;
  elements.languagePill.textContent = languageNames[song.language];
  elements.credit.textContent = song.license || (song.owner_id ? "Your library" : "Original demo");
  elements.source.hidden = !song.sourceUrl;
  elements.rightsNote.hidden = !song.sourceUrl;
  if (song.sourceUrl) elements.source.href = song.sourceUrl;
  elements.lyrics.replaceChildren();

  for (const section of song.sections) {
    const wrapper = document.createElement("section");
    wrapper.className = "lyric-section";
    const heading = document.createElement("h3");
    heading.textContent = section.type;
    const text = document.createElement("p");
    text.textContent = section.text;
    text.style.setProperty("--lyric-size", `${lyricSize}px`);
    wrapper.append(heading, text);
    elements.lyrics.append(wrapper);
  }
  elements.lyrics.hidden = Boolean(draft);
  elements.editor.hidden = !draft;
  elements.edit.hidden = Boolean(draft);
  elements.cancel.hidden = !draft;
  elements.deleteSong.hidden = Boolean(draft) || !cloud.session || selectedSong.owner_id !== cloud.session.user.id || selectedSong.is_published;
  elements.save.textContent = draft ? (selectedSong.owner_id ? "Save changes" : "Save to my library") : (selectedSong.owner_id ? "Saved to my library" : "Save to my library");
  elements.save.disabled = Boolean(draft && !isDirty());
  elements.saveCopy.hidden = true;
  elements.saveStatus.textContent = "";
  const isFavorite = personalLibrary.favorites.includes(selectedSong.id);
  elements.favorite.textContent = isFavorite ? "♥ Favorited" : "♡ Favorite";
  elements.favorite.setAttribute("aria-pressed", String(isFavorite));
  const isOffline = personalLibrary.offlineSongs.some((item) => item.id === selectedSong.id);
  elements.offline.textContent = isOffline ? "Available offline ✓" : "Save offline";
  elements.offline.setAttribute("aria-pressed", String(isOffline));
  elements.favorite.disabled = Boolean(draft);
  elements.offline.disabled = Boolean(draft);
  elements.addToCollection.disabled = Boolean(draft);
  renderCollectionOptions();
  renderEditor();
  renderResults();
}

function renderEditor() {
  if (!draft) return;
  elements.editor.replaceChildren();
  const titleLabel = document.createElement("label");
  titleLabel.textContent = "Song title";
  const titleInput = document.createElement("input");
  titleInput.value = draft.title;
  titleInput.maxLength = 180;
  titleInput.setAttribute("aria-label", "Song title");
  titleInput.addEventListener("input", () => {
    draft.title = titleInput.value;
    elements.title.textContent = draft.title || "Untitled song";
    elements.save.disabled = !isDirty();
  });
  titleLabel.append(titleInput);
  elements.editor.append(titleLabel);

  draft.sections.forEach((section, index) => {
    const label = document.createElement("label");
    label.textContent = section.type;
    const textArea = document.createElement("textarea");
    textArea.value = section.text;
    textArea.maxLength = 12000;
    textArea.setAttribute("aria-label", `${section.type} lyrics`);
    textArea.addEventListener("input", () => {
      draft.sections[index].text = textArea.value;
      elements.save.disabled = !isDirty();
    });
    label.append(textArea);
    elements.editor.append(label);
  });
}

function renderResults() {
  let matches = searchSongs(songs, elements.search.value, elements.language.value);
  const filter = elements.libraryFilter.value;
  if (filter === "favorites") matches = matches.filter((song) => personalLibrary.favorites.includes(song.id));
  if (filter === "recent") matches = personalLibrary.recent.map((id) => matches.find((song) => song.id === id)).filter(Boolean);
  const collection = elements.collectionFilter.value;
  if (collection) matches = matches.filter((song) => (personalLibrary.collections[collection] || []).includes(song.id));
  elements.results.replaceChildren();
  elements.empty.hidden = matches.length > 0;
  elements.count.textContent = `${matches.length} ${matches.length === 1 ? "song" : "songs"}${matches.length > 40 ? " (showing first 40)" : ""}`;

  for (const song of matches.slice(0, 40)) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "result-item";
    button.setAttribute("aria-current", String(song.id === selectedSong?.id));
    const title = document.createElement("span");
    title.className = "result-title";
    title.textContent = song.title;
    const detail = document.createElement("span");
    detail.className = "result-detail";
    const language = document.createElement("span");
    language.textContent = languageNames[song.language];
    const sections = document.createElement("span");
    sections.textContent = `${song.sections.length} parts`;
    detail.append(language, sections);
    if (song.sourceName) {
      const source = document.createElement("span");
      source.textContent = song.sourceName;
      detail.append(source);
    }
    button.append(title, detail);
    button.addEventListener("click", () => selectSong(song));
    elements.results.append(button);
  }
}

function renderWebSearch() {
  const urls = webSearchUrls(elements.search.value);
  elements.webSearch.hidden = !urls;
  if (urls) {
    elements.googleSearch.href = urls.google;
    elements.bingSearch.href = urls.bing;
    elements.holyChordsSearch.href = urls.holyChords;
    elements.hymnarySearch.href = urls.hymnary;
  } else {
    elements.googleSearch.removeAttribute("href");
    elements.bingSearch.removeAttribute("href");
    elements.holyChordsSearch.removeAttribute("href");
    elements.hymnarySearch.removeAttribute("href");
  }
}

function renderCollectionOptions() {
  const selected = elements.collectionFilter.value;
  elements.collectionFilter.replaceChildren(new Option("Collections…", ""));
  for (const name of Object.keys(personalLibrary.collections).sort((a, b) => a.localeCompare(b))) {
    elements.collectionFilter.add(new Option(name, name));
  }
  elements.collectionFilter.value = Object.hasOwn(personalLibrary.collections, selected) ? selected : "";
}

function refreshPersonalLibrary() {
  personalLibrary = savePersonalLibrary(personalLibrary);
  renderCollectionOptions();
  renderResults();
  if (selectedSong) {
    const favorite = personalLibrary.favorites.includes(selectedSong.id);
    elements.favorite.textContent = favorite ? "♥ Favorited" : "♡ Favorite";
    elements.favorite.setAttribute("aria-pressed", String(favorite));
    const isOffline = personalLibrary.offlineSongs.some((item) => item.id === selectedSong.id);
    elements.offline.textContent = isOffline ? "Available offline ✓" : "Save offline";
    elements.offline.setAttribute("aria-pressed", String(isOffline));
  }
}

function selectSong(song, { keepSearch = false } = {}) {
  if (isDirty() && !window.confirm("Discard your unsaved edits and open another song?")) return;
  if (!keepSearch) {
    if (searchController) showStatus(elements.onlineStatus, "Online search canceled.");
    cancelOnlineSearch();
  }
  selectedSong = song;
  personalLibrary = savePersonalLibrary(recordRecent(personalLibrary, song.id));
  draft = null;
  showStatus(elements.saveStatus, "");
  renderSong();
}

function updateAccount() {
  const session = cloud.session;
  elements.authForm.hidden = Boolean(session);
  elements.signedInPanel.hidden = !session;
  elements.accountLabel.textContent = session ? "Signed in" : "Account";
  if (session) elements.signedInEmail.textContent = session.user.email || "Signed in";
}

async function loadCloudSongs({ replaceCurrent = false } = {}) {
  const fetchedSongs = await cloud.listSongs();
  remoteSongs = fetchedSongs;
  rebuildCatalog();
  if (replaceCurrent && selectedSong) {
    selectedSong = songs.find(({ id }) => id === selectedSong.id)
      || songs.find((song) => songFingerprint(song) === songFingerprint(selectedSong))
      || songs[0];
    draft = null;
  } else if (!draft && selectedSong && !songs.some(({ id }) => id === selectedSong.id)) {
    selectedSong = songs.find((song) => songFingerprint(song) === songFingerprint(selectedSong)) || songs[0];
  }
  renderSong();
  return fetchedSongs;
}

async function syncLatest() {
  if (busy || !cloud.session) return;
  if (isDirty() && !window.confirm("Syncing replaces your unsaved edits with the latest saved copy. Continue? Your current edits will be discarded only if you choose OK.")) return;
  setBusy(true);
  showStatus(elements.accountStatus, "Syncing your saved songs…");
  elements.catalogStatus.textContent = "";
  try {
    await loadCloudSongs({ replaceCurrent: true });
    showStatus(elements.accountStatus, "Your library is up to date.");
  } catch (error) {
    showStatus(elements.accountStatus, error.message, true);
    elements.catalogStatus.textContent = `Could not sync your library: ${error.message}`;
  } finally {
    setBusy(false);
  }
}

async function authenticate(createAccount) {
  const email = elements.email.value.trim();
  const password = elements.password.value;
  const button = createAccount ? elements.signUp : elements.signIn;
  button.disabled = true;
  showStatus(elements.accountStatus, createAccount ? "Creating your account…" : "Signing in…");
  try {
    cloud.rememberSession = elements.remember.checked;
    const result = await cloud.signIn(email, password, createAccount);
    updateAccount();
    elements.password.value = "";
    if (!result.access_token) {
      elements.resendConfirmation.hidden = !createAccount;
      showStatus(elements.accountStatus, "Check your email to confirm your account, then sign in.");
      return;
    }
    elements.resendConfirmation.hidden = true;
    showStatus(elements.accountStatus, "Signed in. Nothing was uploaded.");
    await loadCloudSongs();
  } catch (error) {
    if (/email not confirmed/i.test(error.message)) elements.resendConfirmation.hidden = false;
    showStatus(elements.accountStatus, error.message, true);
  } finally {
    button.disabled = false;
  }
}

async function saveCurrent(asCopy = false) {
  if (busy) return;
  if (!cloud.session) {
    elements.account.open = true;
    showStatus(elements.accountStatus, "Sign in to save songs to your private library.");
    elements.email.focus();
    return;
  }
  let normalized;
  try {
    normalized = normalizeSong(draft || selectedSong);
  } catch (error) {
    showStatus(elements.saveStatus, error.message, true);
    return;
  }

  setBusy(true);
  showStatus(elements.saveStatus, "Saving your song…");
  const savingSource = Boolean(selectedSong.sourceUrl);
  try {
    const { song, unchanged } = await cloud.saveSong(normalized, !asCopy && selectedSong.owner_id ? selectedSong : null);
    if (!remoteSongs.some(({ id }) => id === song.id)) remoteSongs.push(song);
    else remoteSongs = remoteSongs.map((entry) => entry.id === song.id ? song : entry);
    rebuildCatalog();
    selectedSong = song;
    draft = null;
    elements.saveCopy.hidden = true;
    renderSong();
    showStatus(elements.saveStatus, unchanged ? "No changes to save." : savingSource
      ? "Saved to your private library. Source details are not saved with this copy."
      : "Saved to your private library.");
  } catch (error) {
    if (error.code === "REVISION_CONFLICT") {
      elements.saveCopy.hidden = false;
      showStatus(elements.saveStatus, "Another device saved a newer copy. Your edits are preserved here; use Sync latest to review that copy before saving again.", true);
      return;
    }
    showStatus(elements.saveStatus, error.message, true);
  } finally {
    setBusy(false);
  }
}

async function deleteCurrent() {
  const song = selectedSong;
  if (busy || !song || draft || !cloud.session || song.owner_id !== cloud.session.user.id || song.is_published) return;
  if (!window.confirm(`Permanently delete "${song.title}" from your private cloud library? This cannot be undone.`)) return;
  setBusy(true);
  showStatus(elements.saveStatus, "Deleting your saved song…");
  try {
    await cloud.deleteSong(song);
    personalLibrary = savePersonalLibrary(removeOfflineSong(personalLibrary, song.id));
    remoteSongs = remoteSongs.filter(({ id }) => id !== song.id);
    rebuildCatalog();
    if (selectedSong.id === song.id) {
      selectedSong = songs.find((entry) => songFingerprint(entry) === songFingerprint(song)) || songs[0];
      draft = null;
      renderSong();
      showStatus(elements.saveStatus, "Deleted from your private library. Built-in examples remain available.");
    } else {
      renderResults();
    }
  } catch (error) {
    showStatus(elements.saveStatus, error.message, true);
  } finally {
    setBusy(false);
  }
}

function cancelOnlineSearch() {
  searchGeneration++;
  searchController?.abort();
  searchController = null;
}

function resetOnlineSearch() {
  cancelOnlineSearch();
  onlineSongs = [];
  rebuildCatalog();
  showStatus(elements.onlineStatus, "");
}

elements.searchForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  renderWebSearch();
  cancelOnlineSearch();
  const query = elements.search.value.trim();
  if (!query) return;
  const localMatches = searchSongs(songs, query, elements.language.value);
  renderResults();
  if (localMatches.length) selectSong(localMatches[0]);
  const generation = searchGeneration;
  const selectedAtStart = selectedSong;
  searchController = new AbortController();
  showStatus(elements.onlineStatus, localMatches.length
    ? "Searching additional online catalogs…"
    : "Searching your public hymn library and online catalogs…");
  let libraryError;
  try {
    try {
      publicSongs = await loadPublicCatalog();
    } catch (error) {
      libraryError = error;
    }
    if (generation !== searchGeneration) return;
    rebuildCatalog();
    const afterLibrary = searchSongs(songs, query, elements.language.value);
    renderResults();
    if (!localMatches.length && afterLibrary.length && selectedSong === selectedAtStart && !busy) selectSong(afterLibrary[0], { keepSearch: true });
    showStatus(elements.onlineStatus, "Searching WorshipCommons for additional public-domain songs…");
    const result = await searchAuthorizedSources(query, elements.language.value, { signal: searchController.signal });
    if (generation !== searchGeneration) return;
    searchController = null;
    onlineSongs = result.songs;
    rebuildCatalog();
    const found = searchSongs(songs, query, elements.language.value);
    renderResults();
    const message = found.length
      ? `Found ${found.length} matching songs in your library and available online catalog${result.limited ? " (first 10 candidates checked)" : ""}. Use the external search links for broader discovery.`
      : "No eligible public-domain lyrics were returned. Try the external search links for broader discovery.";
    showStatus(elements.onlineStatus, libraryError ? `${message} The bundled library was unavailable: ${libraryError.message}` : message, Boolean(libraryError));
    if (!localMatches.length && !afterLibrary.length && found.length && selectedSong === selectedAtStart && !busy) selectSong(found[0], { keepSearch: true });
  } catch (error) {
    if (generation !== searchGeneration) return;
    showStatus(elements.onlineStatus, `${libraryError ? `Bundled library unavailable: ${libraryError.message}. ` : ""}Online search failed: ${error.message}`, true);
  } finally {
    if (generation === searchGeneration) searchController = null;
  }
});
elements.search.addEventListener("input", () => { resetOnlineSearch(); renderResults(); renderWebSearch(); });
elements.language.addEventListener("change", () => { resetOnlineSearch(); renderResults(); });
elements.libraryFilter.addEventListener("change", renderResults);
elements.collectionFilter.addEventListener("change", renderResults);
elements.favorite.addEventListener("click", () => {
  if (!selectedSong || draft) return;
  const wasFavorite = personalLibrary.favorites.includes(selectedSong.id);
  personalLibrary = toggleFavorite(personalLibrary, selectedSong.id);
  if (!wasFavorite && (/public domain|original demo|оригинальный пример/i.test(selectedSong.license || "") || selectedSong.owner_id)) {
    try { personalLibrary = cacheSongOffline(personalLibrary, selectedSong); } catch { /* Keep the favorite even if this song cannot be cached. */ }
  }
  refreshPersonalLibrary();
});
elements.offline.addEventListener("click", () => {
  if (!selectedSong || draft) return;
  try {
    const existing = personalLibrary.offlineSongs.some((item) => item.id === selectedSong.id);
    personalLibrary = existing
      ? removeOfflineSong(personalLibrary, selectedSong.id)
      : cacheSongOffline(personalLibrary, selectedSong);
    personalLibrary = savePersonalLibrary(personalLibrary);
    rebuildCatalog();
    renderSong();
    showStatus(elements.saveStatus, existing ? "Removed from this device's offline library." : "Saved on this device for offline reading.");
  } catch (error) {
    showStatus(elements.saveStatus, error.message, true);
  }
});
elements.newCollection.addEventListener("click", () => {
  const name = window.prompt("Name your collection:");
  if (!name?.trim()) return;
  try {
    personalLibrary.collections[name.trim().slice(0, 60)] ||= [];
    refreshPersonalLibrary();
    elements.collectionFilter.value = name.trim().slice(0, 60);
    renderResults();
  } catch (error) {
    showStatus(elements.saveStatus, error.message, true);
  }
});
elements.addToCollection.addEventListener("click", () => {
  if (!selectedSong || draft) return;
  const names = Object.keys(personalLibrary.collections);
  const name = window.prompt(names.length ? `Add to which collection?\n${names.join(", ")}\n\nEnter a name (new or existing):` : "Name a new collection:");
  if (!name?.trim()) return;
  try {
    personalLibrary = addToCollection(personalLibrary, name, selectedSong.id);
    refreshPersonalLibrary();
    showStatus(elements.saveStatus, `Added to ${name.trim()}.`);
  } catch (error) {
    showStatus(elements.saveStatus, error.message, true);
  }
});
elements.edit.addEventListener("click", () => {
  draft = cloneSong(selectedSong);
  renderSong();
  elements.editor.querySelector("input").focus();
});
elements.cancel.addEventListener("click", () => {
  if (isDirty() && !window.confirm("Discard your unsaved edits?")) return;
  draft = null;
  renderSong();
});
elements.save.addEventListener("click", () => saveCurrent());
elements.deleteSong.addEventListener("click", deleteCurrent);
elements.saveCopy.addEventListener("click", () => {
  if (window.confirm("Save these lyrics as a separate private song? The newer saved copy will remain unchanged.")) {
    saveCurrent(true);
  }
});
elements.signIn.addEventListener("click", (event) => {
  event.preventDefault();
  if (elements.authForm.reportValidity()) authenticate(false);
});
elements.authForm.addEventListener("submit", (event) => {
  event.preventDefault();
  authenticate(false);
});
elements.signUp.addEventListener("click", () => {
  if (elements.authForm.reportValidity()) authenticate(true);
});
elements.resendConfirmation.addEventListener("click", async () => {
  const email = elements.email.value.trim();
  if (!elements.email.reportValidity()) return;
  elements.resendConfirmation.disabled = true;
  showStatus(elements.accountStatus, "Requesting a confirmation email…");
  try {
    await cloud.resendSignup(email);
    showStatus(elements.accountStatus, "If this account is awaiting confirmation, Supabase will email a new link. Check your inbox and spam folder.");
  } catch (error) {
    showStatus(elements.accountStatus, error.message, true);
  } finally {
    elements.resendConfirmation.disabled = false;
  }
});
document.querySelector("#sync-latest").addEventListener("click", syncLatest);
document.querySelector("#sign-out").addEventListener("click", async () => {
  if (isDirty() && !window.confirm("Sign out and discard your unsaved edits?")) return;
  try {
    await cloud.signOut();
    finishSignOut();
    showStatus(elements.accountStatus, "Signed out. Your saved library was not changed.");
  } catch (error) {
    finishSignOut();
    showStatus(elements.accountStatus, `Signed out on this device. Remote sign-out failed: ${error.message}`, true);
  }
});

function finishSignOut() {
  resetOnlineSearch();
  remoteSongs = [];
  songs = [...demoSongs];
  selectedSong = songs[0];
  draft = null;
  updateAccount();
  renderSong();
}
document.querySelector("#text-smaller").addEventListener("click", () => {
  lyricSize = Math.max(12, lyricSize - 1);
  renderSong();
});
document.querySelector("#text-larger").addEventListener("click", () => {
  lyricSize = Math.min(24, lyricSize + 1);
  renderSong();
});
document.querySelector("#display-mode").addEventListener("click", (event) => {
  const active = document.body.classList.toggle("presentation");
  event.currentTarget.setAttribute("aria-pressed", String(active));
});

async function initialize() {
  updateAccount();
  rebuildCatalog();
  renderSong();
  renderResults();
  renderWebSearch();
  elements.catalogStatus.textContent = "Loading your hymn library…";
  try {
    publicSongs = await loadPublicCatalog();
    rebuildCatalog();
    renderResults();
    elements.catalogStatus.textContent = `${publicSongs.length.toLocaleString()} public-domain hymns ready`;
  } catch (error) {
    elements.catalogStatus.textContent = `Bundled hymn library unavailable: ${error.message}`;
  }
  if (!cloud.configured) return;

  elements.catalogStatus.textContent = publicSongs.length ? "Connecting to your personal library…" : "Connecting to your catalog…";
  try {
    const callbackSession = await cloud.completeAuthRedirect();
    if (callbackSession) {
      elements.account.open = true;
      updateAccount();
      showStatus(elements.accountStatus, "Email confirmed. You’re signed in.");
    }
    await loadCloudSongs();
    if (publicSongs.length) elements.catalogStatus.textContent = `${publicSongs.length.toLocaleString()} public-domain hymns ready`;
  } catch (error) {
    elements.account.open = true;
    showStatus(elements.accountStatus, error.message, true);
    elements.catalogStatus.textContent = `Cloud catalog unavailable: ${error.message}`;
  }
}

initialize();
const updateNotice = document.querySelector("#update-notice");
const updateMessage = document.querySelector("#update-message");
const reloadUpdate = document.querySelector("#reload-update");
let updateDeferred = false;
reloadUpdate.addEventListener("click", () => {
  if (busy) return;
  if (isDirty() && !window.confirm("Reloading will discard your unsaved edits. Continue?")) return;
  window.location.reload();
});
registerUpdates({
  serviceWorker: navigator.serviceWorker,
  page: window,
  document,
  isOnline: () => navigator.onLine,
  hasUnsavedWork: () => busy || isDirty(),
  showMessage: (message, canReload) => {
    if (updateDeferred && !canReload) return;
    updateDeferred ||= canReload;
    updateMessage.textContent = message;
    updateNotice.hidden = false;
    reloadUpdate.hidden = !canReload;
  },
  reload: () => window.location.reload(),
});
