# Changelog

## 2.1.0

- Load the bundled public-domain hymn catalog at application startup.
- Search WorshipCommons after local search, even when local matches exist, so online results can add to the result list.
- Add targeted Google, Bing, HolyChords, and Hymnary discovery links.
- Add a source adapter registry that distinguishes authorized in-app retrieval from external discovery.
- Add local favorites, recently opened songs, and named collections.
- Add explicit offline saving for songs marked public-domain or user-owned; refuse offline caching for unverified copyrighted songs.
- Add optional persistent sign-in for trusted devices; session-only remains the default.
- Add a 180 × 180 Apple Touch Icon.
- Expand service-worker caching and GitHub Pages release verification for the new modules and icon.
- Add automated tests for the new personal-library and source-discovery functionality.

### Not included

- HolyChords API or in-app lyrics retrieval: no authorized integration has been established.
- Google/Bing result scraping: external search links open the search provider rather than copying third-party results into Hymnly.
- Cross-device synchronization of favorites and collections: those preferences currently remain local to each browser. Private songs continue to synchronize through Supabase.
