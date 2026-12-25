# Movie Collection for Windows

The desktop app. It has its own interface and shares code in `../src` (OMDb, auth,
types, the timeline) with the website. Its library is a database on this computer.

Keys come from `../.env.local` and are built into the app. Share links point to
`NEXT_PUBLIC_APP_URL`, or to the production site when that is empty.

```
npm install
npm run dev     # live reload
npm start       # production build, unpackaged
npm run dist    # installer in release/
npm run icon    # rebuild icon.ico from build/icon.svg
npm run release # build and publish an update
```

## Publishing an update

1. Raise `version` in `package.json`.
2. Describe the changes in `build/release-notes.md`; the app shows them under "What's new".
3. Run `npm run release`. It publishes to GitHub Releases with the sign-in git already uses, or `GH_TOKEN`.

Installed copies look for a new version at start and every two hours, then offer it in the sidebar and in Settings.

## Timeline

The timeline, the log form and the episode list live in `../src/timeline` and are used by this app and the website.
Each side only connects them to its own collection (`src/state/timeline.tsx` here, `src/components/timeline-host.tsx`
there) and sets the `--ct-*` colours. The wall and the map are drawn on a canvas, so a long history stays smooth.

## The library

Films, series, episodes and viewings are in one SQLite file, `%APPDATA%\Movie Collection\library.db`
(`electron/database.cjs`). It works offline and without an account. A copy is made every day in `backups` next to it,
the last 14 are kept, and a damaged file is replaced by the newest good copy. Settings can save a copy anywhere and restore one.

`src/lib/supabase.ts` replaces the website's file of the same name: it sends questions about these tables to the database
and everything else (friends, sharing, sign-in) to the server, so shared code works in both places unchanged.

When someone is signed in, `src/lib/sync.ts` keeps films in step with their account. If both sides changed the same
thing, this computer wins, and deleting a film on the website does not delete it here. On the first start everything
in the account is copied. Viewings are not sent to the account; `../watch-log.sql` is only needed by the website.

## Shortcuts

| Shortcut | |
| --- | --- |
| Ctrl K, Ctrl N | Search or add a movie |
| Ctrl F | Filter the current list |
| Alt ←, Alt →, mouse side buttons | Back, forward |
| Ctrl , | Settings |
| Esc | Close the open movie |
| + − 0 T | On the timeline: zoom in, zoom out, everything, today |
| Arrows, Enter | On the timeline: move between viewings, open one |
