# ButtonMania

A quiz buzzer for game nights. One person hosts, up to 16 play from their phones, the first tap wins.

## Play on your own Wi-Fi

```bash
npm install
npm start
```

It prints an address such as `http://192.168.1.20:3000`. Open it on any phone on the same Wi-Fi. Sessions live in memory: stopping the server ends them.

## Work on it

| Command | What it does |
|---|---|
| `npm test` | Rules, sessions, server, and 300 random games |
| `npm run check` | Types |
| `npm run load` | 16 players per session against a real server, measures tap to last screen. Add `-- --bad` for slow, dropping connections |

`server/` decides everything, `web/` only shows it, `shared/` is used by both. Settings for a real server: `PORT`, `PUBLIC_URL` (the address in links and QR codes), `ADDRESS_HEADER` (the header where the host puts each visitor's address, in lowercase. Only one that visitors cannot fake).

The approved design is in `docs/superpowers/specs/`.
