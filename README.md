# Hymnly

Hymnly is an ad-free, mobile-first song-lyrics reader for congregational singing. It searches an approved catalog in English and Russian, displays clearly labeled verses/choruses/bridges, and lets a signed-in user privately save and edit songs.

## Lyrics and permissions

Hymnly does **not** scrape arbitrary websites: publicly viewable lyrics are not automatically free to copy. When a search has no local match, Hymnly sends the query and language to the public WorshipCommons API, checks its public-domain rights metadata, and shows eligible songs. Search covers titles and first lines in that catalog, not Google or the whole web. It checks up to ten matching public-domain candidates; a more specific query may find others. Hymnly requires the source to specify that the text was published early enough to be in the US public domain. WorshipCommons' determinations are best-effort and can contain errors; rights vary elsewhere. Russian entries and translations need a separate early-publication claim for the translation because some entries date the original rather than the translation; this restriction may exclude most Russian results. Verify rights before using a song, particularly outside the US.

The bundled examples are original demo text. Add only public-domain material, lyrics you wrote, or material your church is licensed/otherwise authorized to use. Private user saves are not made public. This app has no advertisements, ad network, or analytics. Online searches are sent to WorshipCommons and are subject to that service's privacy practices.

## Run locally

Use any static web server from the repository root, for example:

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000`. The demo catalog works without a Supabase schema. The supplied `config.js` contains only the project URL and public publishable key; those are client-visible values, not secrets. Never put a database password, service-role key, or secret key in this app or repository.

## Supabase setup

The app is configured for the separate `HymnlyDigitalLab` project at `https://whfnuwhymteklygmeyxe.supabase.co`. The browser uses only the supplied publishable key and a user access token. Each visitor can read published, rights-cleared catalog entries; a signed-in user can read/write only their own private entries. Cloud data is **not end-to-end encrypted**: Supabase can access stored song text. The app does not load external fonts, analytics, or trackers.

1. In Supabase, open the **HymnlyDigitalLab** project (or create a separate project if that project is not yours/ready).
2. Before running it, review [`cloud_schema.sql`](./cloud_schema.sql). In **SQL Editor → New query**, paste the whole file and choose **Run**. It creates the `songs` table, validation/concurrency trigger, indexes, grants, and row-level security policies. It does not import lyrics or delete rows; on an existing table it adds/backfills technical metadata (`content_hash`, revision, and timestamps) without changing lyric content. The script is designed to be re-runnable.
3. In **Authentication → URL Configuration**, set **Site URL** to exactly `https://simpledigitallab.github.io/hymnly/` (including `/hymnly/`, not just the host). Add that same exact URL under **Redirect URLs**. Under **Authentication → Providers → Email**, enable email/password sign-in. If email confirmation is on, confirm the signup email before signing in. The app directs signup confirmations to this project URL and consumes Supabase's confirmation redirect. The Supabase GitHub integration is not needed.
4. In **Project Settings → API**, verify the Project URL and publishable key. They are already entered in [`config.js`](./config.js). If you use another project, edit those two values in `config.js`. A publishable key is intended for browser use; **never** paste a service-role or secret key into this file, chat, or source control.
5. Test signup/sign-in, confirmation email if enabled, saving an original/authorized song, signing out and in, **Sync latest**, and signing in from another device. Sign-in itself does not upload data. Editing is session-only until **Save changes** / **Save to my library**. Saves update a single current song row; there is no version-history feature. Unchanged saves are no-ops. A cross-device revision conflict preserves local edits and offers sync or a separate-copy save.

Published catalog rows must be added by a trusted project owner using a secure administrative path after verifying rights. Browser users cannot publish or share their private songs.

## GitHub Pages release

`main` is the production branch. The workflow at `.github/workflows/pages.yml` deploys the static site to GitHub Pages after every push to `main`. It inserts the commit SHA into the service-worker cache name so each release replaces the previous app shell. Configure it once in the repository:

1. Open **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. The next successful `main` workflow run publishes the site at `https://simpledigitallab.github.io/hymnly/`.

To install on iPhone, open the site in Safari, use **Share → Add to Home Screen**. A service worker caches only the app shell and static assets, never private Supabase responses or WorshipCommons results. Online search, search of cloud songs, sign-in, and saving require internet; the bundled examples are available offline after the shell has been cached. The app checks for updates on launch and when it returns online or to the foreground. An update reloads an already-controlled page once; if edits or a save are in progress, it instead offers a reload after saving. An iPhone Home Screen app needs internet to check for updates and may need to be reopened if it was offline. The first service-worker installation does not reload the page.

## Saving model and privacy

- Search reads the approved public catalog and the signed-in user's private library first. If neither matches, submitting the search checks WorshipCommons. Search terms are sent to WorshipCommons; account credentials are not. Source links and rights information are shown for online results, but the current private-song table does not retain source metadata after saving.
- Login, changing the search/language, opening account settings, and opening a song never upload a backup.
- Edits remain in memory until explicitly saved; reload/closing can discard them.
- **Sync latest** fetches cloud rows and asks before replacing an active unsaved edit.
- **Delete saved song** permanently removes only your private cloud copy after confirmation. A newer revision cannot be deleted until you sync. Bundled examples remain available; an unchanged saved copy replaces its matching example in the song list while signed in.
- Save requests use the last-seen row revision. Concurrent changes are not silently overwritten.
- No version history is stored. A changed explicit save updates the current song row; unchanged content does not create a duplicate.
- Songs are stored as ordinary Supabase data protected by RLS, not end-to-end encrypted.

## Checks

Run the dependency-free focused tests with `npm test` (Node.js 20+).
