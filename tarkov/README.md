# Raid Ready

A Windows companion for Escape from Tarkov. Prices, items and tasks come from [tarkov.dev](https://tarkov.dev), including the season's own data. Not affiliated with Battlestate Games.

- **Sell prices**: every item a trader will buy, dearest first, with the best trader and the price per slot.
- **My stash**: scan after each raid to see what changed, or use the Sold, Bought and Lost buttons. Shows what your quests still need, and lists what to sell to which trader to free up room, and what to keep for tasks, the hideout and your kit.
- **Kit builder**: picks the best kit from what you own, and lists what to buy from which trader for the gaps.
- **Best map**: reads your task list or lets you tick it, then ranks maps by how many tasks one raid can finish.
- **Quest map**: pins for your open quest steps, and the exits.
- **Ammo**: every round for your gun, what armor it beats and where to get it.
- **Trades**: barters and crafts that beat selling your items.
- **Auto** (off until you tick it): watches for your stash and task list and updates your lists by itself.

It never clicks or types in the game, or reads its memory. It looks at tarkov.dev, screenshot files, and, while you run a stash scan (Ctrl+F9) or have Auto on, pictures of your screen. Auto finds the right screen on the PC itself, and sends pictures to Claude only when your stash or tasks changed. If it does not know a menu in Tarkov, it shows Claude one small picture of the screen, at most 20 an hour, and remembers how your stash and task screens look.

## Run it

`npm install`, then `npm start`. `npm test` runs the tests. `npm run dist` builds `dist/RaidReady.exe`. The exe is not signed, so Windows warns the first time.

Reading screenshots uses Claude Code on the same PC, signed in to your own Claude plan. Settings has a button that sets it up. Everything else works without it. This is for personal use: an app for other people would need API keys instead.

## Code

| File | What it does |
|---|---|
| `src/data.js` | Downloads and saves tarkov.dev data, turns it into the app's shapes |
| `src/sell.js`, `src/space.js`, `src/kit.js`, `src/maps.js` | The logic of each screen |
| `src/quests.js` | Which quests are done, on and next, and the items they need |
| `src/quest-order.json` | What each quest needs first. Made by `npm run quests` from the [Escape from Tarkov Wiki](https://escapefromtarkov.fandom.com) (CC BY-SA); run it after a big patch |
| `src/vision.js`, `src/match.js` | Reads screenshots with Claude, matches names to real items and tasks |
| `src/scan.js` | Picks which pictures to keep during a stash scan |
| `src/screens.js`, `src/auto.js` | Auto: spots the stash or task screen, and decides what to read |
| `src/stash.js` | Adds and removes stash items and quests after a reading |
| `src/questmap.js`, `src/map-fit.js` | Quest pins, and how game positions sit on the map drawings |
| `src/ammo.js`, `src/trades.js` | The Ammo and Trades screens |
| `src/main.js`, `src/preload.js`, `ui/` | The window |

Kit scores are a rule of thumb, set at the top of `src/kit.js`.
