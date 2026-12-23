import { demoSongs, normalizeSong, searchSongs, songFingerprint } from "./catalog.mjs";
import { HymnlyCloud } from "./cloud.mjs";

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
  title: document.querySelector("#song-title"),
  languagePill: document.querySelector("#song-language"),
  credit: document.querySelector("#song-credit"),
  lyrics: document.querySelector("#lyrics"),
  editor: document.querySelector("#editor"),
  edit: document.querySelector("#edit-song"),
  save: document.querySelector("#save-song"),
  saveCopy: document.querySelector("#save-as-copy"),
  cancel: document.querySelector("#cancel-edit"),
  saveStatus: document.querySelector("#save-status"),
  authForm: document.querySelector("#auth-form"),
  email: document.querySelector("#email"),
  password: document.querySelector("#password"),
  signIn: document.querySelector("#sign-in"),
  signUp: document.querySelector("#sign-up"),
  resendConfirmation: document.querySelector("#resend-confirmation"),
  signedInPanel: document.querySelector("#signed-in-panel"),
  signedInEmail: document.querySelector("#signed-in-email"),
  accountLabel: document.querySelector("#account-label"),
  accountStatus: document.querySelector("#account-status"),
  account: document.querySelector(".account"),
};

let songs = [...demoSongs];
let selectedSong = songs[0];
let draft = null;
let lyricSize = 15;

function isDirty() {
  return Boolean(draft && selectedSong && songFingerprint(draft) !== songFingerprint(selectedSong));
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
  elements.save.textContent = draft ? (selectedSong.owner_id ? "Save changes" : "Save to my library") : (selectedSong.owner_id ? "Saved to my library" : "Save to my library");
  elements.save.disabled = Boolean(draft && !isDirty());
  elements.saveCopy.hidden = true;
  elements.saveStatus.textContent = "";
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
  const matches = searchSongs(songs, elements.search.value, elements.language.value);
  elements.results.replaceChildren();
  elements.empty.hidden = matches.length > 0;
  elements.count.textContent = `${matches.length} ${matches.length === 1 ? "song" : "songs"}`;

  for (const song of matches) {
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
    button.append(title, detail);
    button.addEventListener("click", () => selectSong(song));
    elements.results.append(button);
  }
}

function selectSong(song) {
  if (isDirty() && !window.confirm("Discard your unsaved edits and open another song?")) return;
  selectedSong = song;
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
  const remoteSongs = await cloud.listSongs();
  const localById = new Map(songs.map((song) => [song.id, song]));
  for (const song of remoteSongs) localById.set(song.id, song);
  songs = [...localById.values()];
  if (replaceCurrent && selectedSong) {
    selectedSong = songs.find(({ id }) => id === selectedSong.id) || selectedSong;
    draft = null;
  }
  renderSong();
  return remoteSongs;
}

async function syncLatest() {
  if (!cloud.session) return;
  if (isDirty() && !window.confirm("Syncing replaces your unsaved edits with the latest saved copy. Continue? Your current edits will be discarded only if you choose OK.")) return;
  showStatus(elements.accountStatus, "Syncing your saved songs…");
  elements.catalogStatus.textContent = "";
  try {
    await loadCloudSongs({ replaceCurrent: true });
    showStatus(elements.accountStatus, "Your library is up to date.");
  } catch (error) {
    showStatus(elements.accountStatus, error.message, true);
    elements.catalogStatus.textContent = `Could not sync your library: ${error.message}`;
  }
}

async function authenticate(createAccount) {
  const email = elements.email.value.trim();
  const password = elements.password.value;
  const button = createAccount ? elements.signUp : elements.signIn;
  button.disabled = true;
  showStatus(elements.accountStatus, createAccount ? "Creating your account…" : "Signing in…");
  try {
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

  elements.save.disabled = true;
  showStatus(elements.saveStatus, "Saving your song…");
  try {
    const { song, unchanged } = await cloud.saveSong(normalized, !asCopy && selectedSong.owner_id ? selectedSong : null);
    if (!songs.some(({ id }) => id === song.id)) songs.push(song);
    else songs = songs.map((entry) => entry.id === song.id ? song : entry);
    selectedSong = song;
    draft = null;
    elements.saveCopy.hidden = true;
    renderSong();
    showStatus(elements.saveStatus, unchanged ? "No changes to save." : "Saved to your private library.");
  } catch (error) {
    elements.save.disabled = false;
    if (error.code === "REVISION_CONFLICT") {
      elements.saveCopy.hidden = false;
      showStatus(elements.saveStatus, "Another device saved a newer copy. Your edits are preserved here; use Sync latest to review that copy before saving again.", true);
      return;
    }
    showStatus(elements.saveStatus, error.message, true);
  }
}

elements.searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const matches = searchSongs(songs, elements.search.value, elements.language.value);
  renderResults();
  if (matches.length) selectSong(matches[0]);
});
elements.search.addEventListener("input", renderResults);
elements.language.addEventListener("change", renderResults);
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
elements.save.addEventListener("click", saveCurrent);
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
  if (!email || !elements.email.reportValidity()) return;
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
  renderSong();
  if (!cloud.configured) return;

  elements.catalogStatus.textContent = "Connecting to your catalog…";
  try {
    const callbackSession = await cloud.completeAuthRedirect();
    if (callbackSession) {
      elements.account.open = true;
      updateAccount();
      showStatus(elements.accountStatus, "Email confirmed. You’re signed in.");
    }
    await loadCloudSongs();
    if (elements.catalogStatus.textContent === "Connecting to your catalog…") elements.catalogStatus.textContent = "";
  } catch (error) {
    elements.account.open = true;
    showStatus(elements.accountStatus, error.message, true);
    elements.catalogStatus.textContent = `Cloud catalog unavailable: ${error.message}`;
  }
}

initialize();
