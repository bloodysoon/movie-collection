# Movie Collection for Windows

The desktop app. It has its own interface and shares the data layer in `../src`
(Supabase, OMDb, auth, types) with the website, so both show the same collection.

Keys come from `../.env.local` and are built into the app. Share links point to
`NEXT_PUBLIC_APP_URL`, or to the production site when that is empty.

```
npm install
npm run dev     # live reload
npm start       # production build, unpackaged
npm run dist    # installer in release/
npm run icon    # rebuild icon.ico from build/icon.svg
```

| Shortcut | |
| --- | --- |
| Ctrl K, Ctrl N | Search or add a movie |
| Ctrl F | Filter the current list |
| Alt ←, Alt →, mouse side buttons | Back, forward |
| Esc | Close the open movie |
