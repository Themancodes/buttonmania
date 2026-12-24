# Buzzer Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A server that runs a whole buzzer game for 16 phones, always with one winner, and proves its speed before any screen exists.

**Architecture:** The rules are plain functions over a state object, an event and a passed-in time, so tests need no waiting. A session layer adds people, secret tokens, colors and passwords. A thin WebSocket layer sends every device a full snapshot after each change. The reconnecting client is shared, so the load test drives the same code the phones will run.

**Tech Stack:** Node 24.24 (runs `.ts` directly, `node --test`), TypeScript 7 for checking only, `ws` 8.

**Spec:** `docs/superpowers/specs/2026-12-24-buttonmania-design.md`

**Not in this plan:** screens (next plan, written against these message types), Android wrapper, HTTPS deployment.

## Global Constraints

- Up to 16 players, including the host if the host plays. Names 1 to 20 characters, unique in the session.
- Defaults: 15 s to buzz, 30 s to answer, reopen after a wrong answer. Result lasts 3 s; opening is ignored in its first 0.5 s.
- "First" means first to reach the server. Two winners for one question: never.
- Tap to everyone seeing the winner: under 100 ms for 95 of 100. Dropped phone back within 2 s.
- Time is sent as milliseconds left, never as a clock time, because phone clocks disagree.
- Tokens and password hashes never appear in a message to anyone but the token's owner.
- Only `ws` as a runtime dependency. TypeScript limited to syntax Node can strip (no enums, no parameter properties). Imports end in `.ts`.
- No em-dash in any text.

## Review Focus

1. Everyone has missed after a reopen: go straight to Result, do not run another 15 s. (Task 2)
2. The answering player or the referee leaves mid-answer: the question reopens, or the host picks another referee. (Task 2)
3. The host undoes the winning point after the game ended: back to judging that answer. (Task 2)
4. One friend mistypes the password five times: only their device waits, not the whole room behind the same Wi-Fi address. (Task 3)
5. The same player opens a second tab, or reconnects before the old connection dies: the newest wins and they never show as disconnected. (Task 4)

## Files

| File | Responsibility |
|---|---|
| `shared/colors.ts` | Palettes, 16 color names, 256 shades (from the approved mockup) |
| `shared/dial.ts` | Dial rules: closest free color, takeover (from the approved mockup) |
| `shared/types.ts` | Settings and every message in both directions |
| `shared/client.ts` | Reconnecting client with heartbeat and buzz resend, for browsers and Node |
| `server/words.ts` | Two-word names in English and Spanish |
| `server/game.ts` | All game rules, no input or output |
| `server/session.ts` | People, tokens, colors, password, door, snapshots |
| `server/server.ts` | HTTP, WebSocket, timers, limits |
| `server/load.ts` | 16-player speed and bad-network runs |

---

### Task 1: Project, colors, dial, session names

**Produces:** `color(q, palette, variant?)`, `PALETTES`, `COLOR_NAMES`; `dialState()`, `hop`, `closest`, `place`, `take`; `makeName(lang, taken: (key) => boolean): {slug, words} | null`, `nameKey(text): string`.

- [ ] Tests: each palette gives 256 different colors, and the first four versions of a color differ by at least 3 (OKLab x100). Taking the color under you 15 times always lands on a free one. Taking another leaves you still.
- [ ] Tests: at least 150 nouns and 100 adjectives per language, no repeats after normalizing. `nameKey('Oruga  Mojada') === nameKey('oruga-mojada')`, accents ignored. Spanish adjectives agree in gender. A taken name is never returned.
- [ ] `npm test` fails, implement, passes. `npm run check` (tsc) clean. Commit.

### Task 2: Game rules

**Produces:** `newGame(settings)`, `act(g, event, now): ErrorCode | null`, `tick(g, now): boolean`, `deadline(g): number | null`, `canBuzz(g, id)`, `judgeOf(g)`, `sideOf(g, id)`, `leaders(g)`.
Phases: `lobby, ready, open, answering, decide, result, over`. `openId` rises on every open and reopen, and buzzes and verdicts carry it, so a late one cannot count for the wrong moment.

- [ ] Buzz: first of two wins, second refused; buzz before open, with an old `openId`, from a referee, from a team that missed or from someone not picked is refused.
- [ ] Time: 15 s without a buzz gives Result with no points; 30 s sets `timeUp` and the judge can still decide; Result becomes Ready after 3 s; open refused at 499 ms, accepted at 500 ms.
- [ ] Wrong: reopen, end, or ask the host; -1 or no penalty; Review Focus 1.
- [ ] Referee: judges the host's side only, rotates evenly, fixed stays, from another team, Review Focus 2.
- [ ] Teams: random split differs by at most one, captains pick in turns, late joiner goes to the smallest team.
- [ ] End: first to N, after N questions, by the host; tie gives an extra question for tied players only; undo returns to judging (Review Focus 3); skip does not count as a round.
- [ ] Commit.

### Task 3: Sessions

**Produces:** `class Session` with `visit`, `join`, `profile`, `rename`, `remove`, `setConnected`, `snapshotFor(token)`, `checkPassword`.

- [ ] Shared colors: second person to take a color gets `color-taken`; unique mode allows it and gives each a different version number.
- [ ] Names: trimmed, 1 to 20, unique ignoring capitals. 17th player refused. Closed door refuses new people but not returning ones.
- [ ] Password hashed with async scrypt (the sync one would delay buzzes). Review Focus 4: five wrong tries block that device for 60 s, and an address only after 30 tries a minute.
- [ ] No snapshot contains another person's token, or the hash.
- [ ] Commit.

### Task 4: Live server and client

**Produces:** `startServer({port, publicUrl?, webDir?}): Promise<{port, close}>`; `connect({url, slug?, token?, password?, onMessage, onStatus}): {send, buzz, close}`.

- [ ] Over real sockets: create, join, open, buzz, judge; all see the same winner.
- [ ] Drop a player mid-game: same name, color and score within 2 s. Review Focus 5.
- [ ] Broken JSON, unknown messages and messages over 4 KB do not disturb the game. Wrong names are slowed down.
- [ ] Host gone 10 minutes ends the session. Files outside the web folder are never served.
- [ ] Commit.

### Task 5: Load test

- [ ] `npm run load`: 16 players per session, everyone taps every question. Prints the 95th percentile from the first tap to the last screen, and the number of questions with more than one winner (must be 0).
- [ ] `npm run load -- --bad`: up to 150 ms delay each way and random drops. All screens agree at the end of every question.
- [ ] This measures the server on one machine, not the Wi-Fi. The Wi-Fi target is checked with real phones after the screens exist. Commit.
