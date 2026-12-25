# ButtonMania

A quiz buzzer for game nights. One person hosts, up to 16 play from their phones, the first tap wins.

Play at [buttonmania.party](https://buttonmania.party).

## Play on your own Wi-Fi

```bash
npm install
npm start
```

It prints an address such as `http://192.168.1.20:3000`. Open it on any phone on the same Wi-Fi. Sessions live in memory: stopping the server ends them.

## Run it with Docker

Nothing else to install. Replace the address with the one phones should open:

```bash
docker build -t buttonmania .
docker run --rm -p 3000:3000 -e PUBLIC_URL=http://192.168.1.20:3000 buttonmania
```

Run only one container per address: games live in its memory, and two would not share them.

## Work on it

| Command | What it does |
|---|---|
| `npm test` | Rules, sessions, server, and 300 random games |
| `npm run check` | Types |
| `npm run load` | 16 players per session against a real server, measures tap to last screen. Add `-- --bad` for slow, dropping connections |

`server/` decides everything, `web/` only shows it, `shared/` is used by both. Settings for a real server: `PORT`, `PUBLIC_URL` (the address in links and QR codes), `ADDRESS_HEADER` (the header where the host puts each visitor's address, in lowercase. Only one that visitors cannot fake), `DAILY_GB` (after sending this much in a day, nobody new gets in).

The approved design is in `docs/superpowers/specs/`.

Fonts: [Doto](https://fonts.google.com/specimen/Doto) and [Geist](https://vercel.com/font), both under the SIL Open Font License.

## License

[AGPL-3.0](LICENSE). Use it, change it and share it. If you run a changed version for other people, share your changes with them too.
