# Changelog

All notable changes to this project are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The app auto-updates, so releases are identified by date rather than semver.

## [Unreleased]

### Added
- Fifth theme normalisation pass (migration 0022): remaining small themes absorbed by a broader one (Female Empowerment/Independent Woman/Heroine → Strong Female Lead, Heir/Real Heiress → Heiress/Socialite, Thriller → Suspense, Campus Romance → Campus, Farming → Rural and ~50 more). Same mapping in `TALIAS`.
- Fourth theme normalisation pass (migration 0021, after the GoodShort import): Reborn → Rebirth, Cheating → Betrayal/Cheating, Hate/Hate-love → Love-Hate, Concealed Identity → Hidden Identity, Gay/BL → LGBTQ+, God of War → Super Warrior, Royal/Princess/Queen/Empress → Royalty/Nobility and ~25 more variants. Same mapping in `TALIAS`.
- Third theme normalisation pass (migration 0020, reviewed one by one): ~125 rare or near-duplicate themes merged into their main theme (e.g. Avenge/Takedown → Revenge, Men/Women Coming-of-Age → Coming-of-Age, Showbiz/Superstar/Actor → Celebrity), two combined themes split in two and the meaningless "Other" removed. Same mapping in `TALIAS`.
- Second theme normalisation pass (migration 0019): Remorse → Regret, LostAndFound → Lost Child, Sweet / Sweet Romance → Sweet Love, Contemporary Romance → Modern Romance, Urban Romance → Urban. Same mapping added to `TALIAS`.
- Themes are normalised: variants of the same theme (LGBT+/LGBTQ+/Girl's Love, Single Mother/Single Mom, Werewolves/Werewolf, spelling variants and typos…) now map to one canonical name, both in the existing catalogue (migration 0018, 480 → 390 distinct themes, backup kept in `series_tropes_backup_0018`) and for anything added later through the series form or the importer (`TALIAS` / `tnorm` in `js/core.js`).
- Import review: floating ↑ / ↓ buttons to jump to the top or the very end of a long list of series.
- Mobile: long-press a cover in any grid or list to open the quick menu (watched, like, watchlist, rating, log, lists, share) without opening the series.
- Covers show a soft shimmer placeholder while they load (grids, lists and the series page) and fade in once ready, so a cover that is still downloading no longer looks like a blank card.
- Desktop: another member's profile now uses the same layout as your own (header with follow button and counts, tabs for Profile, Series, Diary, Reviews, Watchlist, Lists, Likes and Tags, and the two-column profile page). Mobile is unchanged.
- `scripts/import-reelshort.mjs`: browser-console collector for reelshort.com (same flow and JSON format as the other importers). It reads the series data each listing page already carries (title, synopsis, episodes, cover) without opening series pages, and has a first pass (`MODE = "tags"`) that walks the "Story Beats" and "Identities" tag listings to collect each series' tropes (resumable).
- `scripts/import-joyreels.mjs`: browser-console collector for joyreels.com "more" listings (same flow and JSON format as the other importers). The listing page already carries every series with title, genres, episodes and full synopsis, so it needs no per-series requests; files are split into parts of 300.
- Import several JSON files at once (Settings → Import series): each file shows its own status (reading / series found / invalid) with an overall progress bar, duplicates across files are skipped, and adding the selection shows cover-processing progress.
- Import series from a JSON file (Settings → Import series): review the list, duplicates come unticked, add the rest. `scripts/import-dramabox.mjs` and `scripts/import-narto.mjs` build that file from public pages (run them on your own computer; polite, remember what they already collected, stop at the first 403/429). `import-narto.mjs --provider reelshort` takes only that provider's series; unknown platforms are added to the platform list on import. `import-narto.mjs --files "folder\\*.html"` reads listing pages you saved from your browser (the site checks for real browsers, so it cannot be fetched by a script), including covers from the saved `_files` folder. With `--covers` the collector also downloads the posters; the app converts them to JPEG on import and uploads them like any cover.
- Profile privacy: Public / Private profiles with follow requests (Settings → Privacy). Private profiles show a lock to non-followers; requests appear in Activity → Incoming with Accept / Decline and a dot on the Activity icon. Two separate settings: count my ratings in the global averages, and appear in member search.
- Light theme (opt-in) with a Theme setting: Dark (default), Light or System. One coherent warm palette; dark header, bottom bar and modal headers on mobile.
- Desktop: keyboard shortcuts (`Esc`, `/`), browser Back closes layers, `#/s/<id>` deep links, review cards on Home and a card grid on Explore, filters and list editor as rounded floating modals, stacked Popular / Friends reviews on the series page, secondary screens.
- Image cropper when uploading covers, cast photos and avatars; click a cover or cast photo to enlarge it.
- Mobile Home community section; welcome message links to your profile; theme and platform chips on search results are clickable.

### Changed
- The series catalogue is cached on the device (IndexedDB): after the first download, starting the app only requests the series added or changed since last time. A full download is redone weekly, or whenever the counts disagree (e.g. a series was deleted).
- Grids and lists use 300 px cover thumbnails (about a quarter of the size of the full cover) and fall back to the full cover when a thumbnail does not exist yet. New covers get their thumbnail when they are uploaded; `scripts/backfill-thumbs.mjs` (run once in the app console) creates the missing ones for existing series.
- Faster start with a big catalogue: the series list no longer downloads synopsis and cast for every series; they load when you open a series (or its edit form).
- Browse grids (Explore, filters) now paint 60 series first and append more as you scroll, so large catalogues open fast.
- No more 1000-series cap: the catalogue, your series states and your diary are read in pages of 1000, and the multi-file import has no total limit.
- Cover images are cached by the service worker (cache-first), decoded lazily, and new uploads get a one-year cache header.
- Faster desktop transitions.
- The app now defaults to the dark theme regardless of the device setting.
- Member profiles no longer repeat the reviews list below the Reviews row.

### Fixed
- Search is much lighter: typing is debounced (130 ms), the normalised search text of every series is cached (and pre-computed in idle time, so the first keystroke no longer pays for it), and results are painted in batches of 60 instead of all matches at once. With 13k series, a keystroke went from ~150 ms and 13,000 posters to ~12 ms and 60 (measured on a fast desktop; phones are several times slower).
- Closing a series now returns to the same scroll position in Browse and other lists instead of jumping back to the top.
- Faster covers on mobile: the image cache keeps up to 2500 covers (was 400, which a single Browse list exceeded, so covers were evicted and downloaded again) and eviction runs every 40 images instead of on each one; the page also opens the connection to the storage server early (preconnect).
- Covers no longer show a big pink/orange heart over them: the cover-loaded marker reused the `ld` class of the app's heart loader; it is now `pld`.
- Importing many series no longer loses most of them on reload: new series are now saved to the cloud in batches (covers uploaded in parallel, one insert per 25), a single bad row no longer blocks the rest, the import dialog shows "Saving to the cloud… n / total" until everything is stored, and the browser warns before closing while series are still unsaved.
- Desktop: with a series page open, going to Profile (or Explore, Activity…) from the top bar did nothing, because the browser history re-opened the series from its `#/s/…` link. Opening a series no longer rewrites the previous history entry.
- Desktop: the top bar now has an "Explore" link. Before, the Explore page (browse by app, theme, popular…) could only be reached by searching for something and clearing the search box.
- Covers that fail to download (slow or flaky connection) are retried twice and then replaced by the title card instead of staying as a blank card.
- Fixed the home screen loading empty until you switched tabs: a variable added to the browse lists clashed with another script and stopped one of them from loading. `scripts/check.mjs` now fails when two scripts declare the same top-level name.
- Browse lists: coming back from a series keeps the batches already loaded and the scroll position (the list used to reset to its first 60).
- Toggle switches stayed beige when switched on in the light theme.
- Search is cleared when browsing from Explore; member search no longer flickers; desktop profile header alignment; image upload quality.
- Website placeholder in Settings is now translated.

### Database
- Migration `0017`: `profiles.visibility` / `count_in_stats` / `discoverable`, `follows.status`, `can_view()` and visibility-aware read policies; `series_stats` now aggregates without exposing per-member rows.

## [1.0.0] - 2026-11-19

First public release.

### Added
- Diary of micro-series: ratings (half stars), likes, rewatches, multiple logs per series, reviews with spoiler hiding.
- Watchlist, lists (with tags and likes) and four favourites on your profile, reorderable by drag.
- Social: public profiles, follow / unfollow, friends' activity feed, incoming activity, member search.
- Stats: rating histogram, averages and totals.
- Filters and sorting sheet (Explore, Series, Home rows, Watchlist, Likes) saved between sessions.
- Series form with theme chips (autocomplete, drag to reorder), ordered cast, episode count and duration.
- Built-in platforms (DramaBox, ReelShort, ShortMax, GoodShort, FlexTV, Desconocido) plus custom platforms you can manage and delete.
- Spanish / English interface.
- Desktop layout (≥1024px) with hero, popular row, friends' reviews and sidebar, while keeping the mobile layout untouched.
- Installable PWA with automatic update check.
- Open-source tooling: MIT license, contributing guide, issue / PR templates, CI (`node scripts/check.mjs`), self-host script (`scripts/setup.mjs`).

### Database
- Migrations `0001`–`0016` (schema with RLS, social, covers bucket, list extras, list likes, watchlist, platforms).

[Unreleased]: https://github.com/itstxti/microboxd/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/itstxti/microboxd/releases/tag/v1.0.0
