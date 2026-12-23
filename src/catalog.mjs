export const demoSongs = [
  {
    id: "demo-light-for-the-road-en",
    title: "Light for the Road",
    language: "en",
    license: "Original demo",
    is_published: true,
    owner_id: null,
    revision: 1,
    updated_at: "2026-01-01T00:00:00.000Z",
    sections: [
      { type: "Verse 1", text: "When morning opens wide the sky,\nYour steady mercy meets our eyes.\nThrough winding paths, through joy and rain,\nYour quiet love will lead again." },
      { type: "Chorus", text: "Be our light along the road,\nBe our hope and our home.\nSide by side, with hearts made new,\nWe will walk the day with You." },
      { type: "Bridge", text: "One voice, one hope, one song we raise;\nOne faithful love through all our days." },
    ],
  },
  {
    id: "demo-svet-na-puti-ru",
    title: "Свет на пути",
    language: "ru",
    license: "Оригинальный пример",
    is_published: true,
    owner_id: null,
    revision: 1,
    updated_at: "2026-01-01T00:00:00.000Z",
    sections: [
      { type: "Куплет 1", text: "Когда рассвет коснётся тишины,\nТвоя любовь встречает нас опять.\nСквозь радость и дороги непростые\nТы учишь верить, ждать и не молчать." },
      { type: "Припев", text: "Будь светом на пути,\nНадеждой и покоем.\nВ единстве мы идём,\nС Тобой мы не одни." },
      { type: "Бридж", text: "Одно дыханье, вера и слова,\nИ песня, что объединяет нас." },
    ],
  },
];

export function normalizeSong(song) {
  if (!song || typeof song !== "object") throw new TypeError("Song must be an object.");
  const title = typeof song.title === "string" ? song.title.trim() : "";
  const language = song.language;
  const sections = song.sections;
  if (!title || title.length > 180) throw new TypeError("Song title must be between 1 and 180 characters.");
  if (!["en", "ru", "sv"].includes(language)) throw new TypeError("Song language must be English, Russian, or Swedish.");
  if (!Array.isArray(sections) || sections.length < 1 || sections.length > 40) {
    throw new TypeError("A song must contain between 1 and 40 lyric sections.");
  }
  const normalizedSections = sections.map((section) => {
    if (!section || typeof section !== "object") throw new TypeError("Each lyric section must be an object.");
    const type = typeof section.type === "string" ? section.type.trim() : "";
    const text = typeof section.text === "string" ? section.text.trim() : "";
    if (!type || type.length > 40 || !text || text.length > 12000) {
      throw new TypeError("Each lyric section needs a label and text (up to 12,000 characters).");
    }
    return { type, text };
  });
  return { title, language, sections: normalizedSections };
}

export function songFingerprint(song) {
  const normalized = normalizeSong(song);
  return JSON.stringify(normalized);
}

export function combineCatalog(examples, remoteSongs, userId) {
  const searchTerms = new Map(examples.filter((song) => song.searchTerms?.length)
    .map((song) => [songFingerprint(song), song.searchTerms]));
  const savedContent = new Set(
    remoteSongs.filter((song) => userId && song.owner_id === userId && !song.is_published)
      .map(songFingerprint),
  );
  return [
    ...(savedContent.size ? examples.filter((song) => !savedContent.has(songFingerprint(song))) : examples),
    ...remoteSongs.map((song) => {
      const aliases = searchTerms.get(songFingerprint(song));
      return aliases ? { ...song, searchTerms: aliases } : song;
    }),
  ];
}

export function foldSearchText(text) {
  return text.toLocaleLowerCase().normalize("NFC")
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ").trim().replace(/\s+/g, " ");
}

export function songSearchText(song) {
  return foldSearchText(`${song.title}\n${(song.searchTerms || []).join("\n")}\n${song.sections.map(({ text }) => text).join("\n")}`);
}

export function searchSongs(songs, query, language = "all") {
  const needle = foldSearchText(query);
  return songs.filter((song) => {
    if (language !== "all" && song.language !== language) return false;
    if (!needle) return true;
    const searchable = song.searchIndex ?? songSearchText(song);
    return searchable.includes(needle);
  });
}
