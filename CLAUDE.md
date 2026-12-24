# ButtonMania

Design: `docs/superpowers/specs/2026-12-24-buttonmania-design.md`. How to run and test: `README.md`.

- Priorities, in order: speed and reliability, then the look. After touching `server/` or `shared/client.ts`, run `npm run load`, clean and with `-- --bad`.
- The server decides who was first. Every open or reopen has a new `openId`, and buzzes and verdicts carry it.
- Time is sent as milliseconds left, never as a clock time.
- Game rules in `server/game.ts` get the time passed in, never read a clock.
- Animate only `transform` and `opacity`. Clocks, rings and the dial update outside Preact.
- On a local network the page is not HTTPS: no `crypto.randomUUID`, clipboard, share or wake lock without checking first.
- Every text exists in English and Spanish in `web/src/i18n.ts`.
