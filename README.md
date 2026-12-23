# Hymnly

Hymnly is an ad-free, mobile-first song-lyrics reader for congregational singing. It searches English, Russian, and Swedish songs, displays labeled lyric sections, and lets a signed-in user privately save and edit songs.

## Lyrics and permissions

Hymnly does **not** scrape arbitrary websites: publicly viewable lyrics are not automatically free to copy. The bundled public-domain library contains 2,116 English hymn texts and the Swedish original of “How Great Thou Art.” Search that English title or “Великий Бог” to find the original Swedish text; it is not the familiar later English version. The bundled library can be searched without an account and, after caching, offline.

The English texts are drawn from [Hymn Desk](https://github.com/dexiadigi-cloud/hymn-desk), which reviews hymns against [Hymnary.org](https://hymnary.org). Some source editions contain selected verses rather than every verse; use the displayed source link to investigate other versions. The Swedish text is from [WorshipCommons](https://worshipcommons.org/songs/o-store-gud-1ESF6ciOLAi/); its publication and public-domain status are also recorded by [Hymnary.org](https://hymnary.org/hymn/CYBER/15503). Hymnly imports only records with source-reported US public-domain text and translation rights, a text year through 1930, and a Hymnary source link. The exact upstream revisions are Hymn Desk `97ddd000b0a4113605e47c1798e668512f406ebb` and WorshipCommons Content `fd29ed06c66dec53a62da221f23e9cc72b48a874`. To refresh the data, retrieve the pinned or reviewed successor versions of Hymn Desk's `data/hymns.json` and the Swedish song's `song.json` and `sources/lyrics.chordpro`, then run `node scripts/import-public-hymns.mjs <hymns.json> <song.json> <lyrics.chordpro> > data/public-hymns.json`. Inspect exclusions, verify the sources and rights, and run tests before release.

If neither the private library nor bundled hymns match, Hymnly sends the query and language to the public WorshipCommons API, checks its public-domain metadata, and shows eligible songs. That search covers titles and first lines, not Google or the whole web; it checks up to ten matching candidates. Sources' public-domain determinations are best-effort and can contain errors; rights vary by country. Russian entries and translations need a separate early-publication claim for the translation because some entries date the original rather than the translation; this restriction may exclude most Russian results. Verify rights before use, particularly outside the US.

The two demo songs are original text. Add only public-domain material, lyrics you wrote, or material your church is licensed/otherwise authorized to use. Private user saves are not made public. This app has no advertisements, ad network, or analytics. Fallback searches are sent to WorshipCommons and are subject to that service's privacy practices.

## Run locally

Use any static web server from the repository root, for example:

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000`. The bundled hymn library works without a Supabase schema. The supplied `config.js` contains only the project URL and public publishable key; those are client-visible values, not secrets. Never put a database password, service-role key, or secret key in this app or repository.

## Supabase setup

The app is configured for the separate `HymnlyDigitalLab` project at `https://whfnuwhymteklygmeyxe.supabase.co`. The browser uses only the supplied publishable key and a user access token. Each visitor can read published, rights-cleared catalog entries; a signed-in user can read/write only their own private entries. Cloud data is **not end-to-end encrypted**: Supabase can access stored song text. The app does not load external fonts, analytics, or trackers.

1. In Supabase, open the **HymnlyDigitalLab** project (or create a separate project if that project is not yours/ready).
2. Before running it, review [`cloud_schema.sql`](./cloud_schema.sql). In **SQL Editor → New query**, paste the whole file and choose **Run**. It creates the `songs` table, validation/concurrency trigger, indexes, grants, and row-level security policies. It does not import lyrics or delete rows; on an existing table it adds/backfills technical metadata (`content_hash`, revision, and timestamps) and expands the language constraint without changing lyric content. The script is designed to be re-runnable.
3. In **Authentication → URL Configuration**, set **Site URL** to exactly `https://simpledigitallab.github.io/hymnly/` (including `/hymnly/`, not just the host). Add that same exact URL under **Redirect URLs**. Under **Authentication → Providers → Email**, enable email/password sign-in. If email confirmation is on, confirm the signup email before signing in. The app directs signup confirmations to this project URL and consumes Supabase's confirmation redirect. The Supabase GitHub integration is not needed.
4. In **Project Settings → API**, verify the Project URL and publishable key. They are already entered in [`config.js`](./config.js). If you use another project, edit those two values in `config.js`. A publishable key is intended for browser use; **never** paste a service-role or secret key into this file, chat, or source control.
5. Test signup/sign-in, confirmation email if enabled, saving an original/authorized song, signing out and in, **Sync latest**, and signing in from another device. Sign-in itself does not upload data. Editing is session-only until **Save changes** / **Save to my library**. Saves update a single current song row; there is no version-history feature. Unchanged saves are no-ops. A cross-device revision conflict preserves local edits and offers sync or a separate-copy save.

Published catalog rows must be added by a trusted project owner using a secure administrative path after verifying rights. Browser users cannot publish or share their private songs.

For an existing Hymnly project, Swedish songs can be viewed without a migration, but saving them requires [`migrations/add-swedish-language.sql`](./migrations/add-swedish-language.sql). After the updated app is deployed, open **HymnlyDigitalLab → SQL Editor → New query**, paste that entire file, and select **Run**. It transactionally replaces the language check to allow `sv` alongside `en` and `ru`; it preserves existing rows and can be re-run. Refresh other devices before saving Swedish songs so they can read the new language.

## GitHub Pages release

`main` is the production branch. The workflow at `.github/workflows/pages.yml` deploys the static site to GitHub Pages after every push to `main`. It inserts the commit SHA into the service-worker cache name so each release replaces the previous app shell. Configure it once in the repository:

1. Open **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. The next successful `main` workflow run publishes the site at `https://simpledigitallab.github.io/hymnly/`.

To install on iPhone, open the site in Safari, use **Share → Add to Home Screen**. A service worker caches only the app shell and static assets, including the public hymn library, never private Supabase responses or WorshipCommons results. Fallback online search, search of cloud songs, sign-in, and saving require internet; bundled hymns are available offline after the shell has been cached. The app checks for updates on launch and when it returns online or to the foreground. An update reloads an already-controlled page once; if edits or a save are in progress, it instead offers a reload after saving. An iPhone Home Screen app needs internet to check for updates and may need to be reopened if it was offline. The first service-worker installation does not reload the page.

## Saving model and privacy

- Search reads the signed-in user's private library and the bundled public-domain library first. If neither matches, submitting the search checks WorshipCommons. Only fallback search terms are sent to WorshipCommons; account credentials are not. Source links and rights information are shown for public hymns, but the current private-song table does not retain source metadata after saving.
- Login, changing the search/language, opening account settings, and opening a song never upload a backup.
- Edits remain in memory until explicitly saved; reload/closing can discard them.
- **Sync latest** fetches cloud rows and asks before replacing an active unsaved edit.
- **Delete saved song** permanently removes only your private cloud copy after confirmation. A newer revision cannot be deleted until you sync. Bundled examples remain available; an unchanged saved copy replaces its matching example in the song list while signed in.
- Save requests use the last-seen row revision. Concurrent changes are not silently overwritten.
- No version history is stored. A changed explicit save updates the current song row; unchanged content does not create a duplicate.
- Songs are stored as ordinary Supabase data protected by RLS, not end-to-end encrypted.

## Checks

Run the dependency-free focused tests with `npm test` (Node.js 20+).
