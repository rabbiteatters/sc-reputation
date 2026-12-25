# SC Faction Reputation

Reads Star Citizen's Reputation & Career screenshots and tracks your rank with every faction and guild. Everything runs in your browser, and screenshots are not uploaded.

## Use it

1. Open the page in Chrome or Edge.
2. In **Scan settings**, choose the folder where the game saves your screenshots. If you have no saved ranks yet, the page looks through your newest 100 screenshots, whatever their age. A reputation page takes a few seconds to read.
3. In the game, open Reputation & Career, choose a faction, and press Print Screen. Auto scan reads the new screenshot while the page is open.

After that, auto scan and **Scan latest** follow the limits in **Scan settings**. **Scan older screenshots** checks the newest 100 again and reads any it has not read yet.

You can also choose images with **Scan screenshot**, or drop or paste them. Firefox and Safari can scan a folder once but cannot watch it.

Brave turns the folder picker off. Drag the screenshot folder from File Explorer onto the page instead, and it is watched until you reload or close the page. To use the picker, enable `brave://flags/#file-system-access-api` and restart Brave.

## Features

- **Scan settings:** the screenshot folder, the auto scan switch, how many minutes back to look, and the most images per scan.
- **Ranks on one line:** reached ranks are lit, and the current rank is highlighted and filled with its progress. Click a rank to see its rep.
- **Rep progress:** a percentage, estimated rep, and a bar divided into tenths. Rep is estimated from the bar fill and the rank thresholds in `src/lib/repRanks.ts`.
- **Updates:** each change opens to show the values before and after.
- **Share:** make a picture of all your ranks, your starred factions, or one faction, then copy, save or send it. You can also copy the ranks as text.
- **Factions and guilds:** cards show the relation and every rank type with its level, name and progress, each guild lists its factions, and starred factions stay at the top. Tracks such as Standing and Hauling stay separate.

Scans are saved in your browser, separately for each address, so scans made on `localhost` do not appear on the published site.

## Run locally

```bash
npm install
npm run dev
```

The page opens at `/sc-reputation/`. The local server adds three things the published site cannot have: it reads `Pictures\Star Citizen` without asking for a folder, and it shows the game's own icons and faction descriptions from your Star Citizen install. The published site shows the logo cropped from your screenshot instead. Set `STAR_CITIZEN_DIR` if the game is not in a usual folder.

## Publish

Pushing to `main` builds and publishes the page with GitHub Pages. In the repository's Settings, under Pages, set the source to **GitHub Actions** once.

## Credits

Contractor and guild rank thresholds are from [Citadel](https://citadelsc.com/). The rest come from the game's own rank names.

Unofficial Star Citizen community tool, not affiliated with CIG or RSI.
