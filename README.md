# Cajones

The scoreboard for Cajones. We play first to 12 on the extended board. It reads the scores live from our Google Sheet, asks who won when you open it, and adds the game to the sheet.

- **The board** is the current league. Each player's settlements and cities add up to their average points in it (settlement 1, city 2, rounded). Every league gets its own island. Tap a hex to see its number "rolled".
- **A league** is 50 rounds. The highest average points wins, with at least half the rounds played.
- **Statistics** opens on who's best, for all games together or any one league. It works everything out again each time a game is added.
- **Drop-ins** are players with fewer than 20 games. New players can be added while logging a game.

## Put it online

Name the repository `Cajones` and turn on **Settings > Pages > Deploy from a branch > main**. The address is then `https://refto.github.io/Cajones/`.

## Turn on adding games

Reading works on its own, as long as the sheet is shared as "Anyone with the link can view". Writing needs a small script inside the sheet:

1. Open the sheet on a computer, then **Extensions > Apps Script**.
2. Replace what's there with `Code.gs` from this repo and save.
3. **Deploy > New deployment > Web app**. Run as **Me**, access **Anyone**. Approve the permission it asks for.
4. Copy the web app address into `WRITE_URL` in `config.js`.

Anyone who has the site can then add a game. The script only adds rows, adds a column for a new player, and only clears a row it wrote itself (Undo).

## Files

- `config.js`: sheet and web app addresses
- `data.js`: reading, writing, player colours, and the queue of games not yet sent
- `share.jpg`: the picture that shows when the link is shared. Its full address is in `index.html`, so change it there if the site moves
- `faces/`: player photos
- `board.js`: the extended board's layout and building rules
- `island.js`: draws the board
- `stats.js`: works out every record and fun stat
- `app.js`: the questions, leagues, players, race, head to head and records
- `snapshot.js`: a copy of the scores for when the sheet can't be reached

No build step. To run it locally: `python3 -m http.server`.

Unofficial and made for our own games. Based upon CATAN, a creation and design of Klaus Teuber and property of CATAN GmbH. Not made, endorsed or approved by CATAN GmbH or CATAN Studio.
