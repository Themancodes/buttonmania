# Buzzer Screens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every approved screen, playable from any phone browser on the same Wi-Fi.

**Architecture:** One Preact app served by the game server. It draws whatever snapshot the server last sent and keeps no game state of its own. The dial and the dot ring are updated directly, outside Preact, so nothing slows a tap.

**Tech Stack:** Vite 8, Preact 11, `uqr` for the QR code, Doto and Geist fonts from npm (bundled, never fetched from Google). Sounds are made with Web Audio, so there are no files to load.

**Spec:** `docs/superpowers/specs/2026-12-24-buttonmania-design.md`. Look: `docs/superpowers/specs/visual-plan.html`.

## Global Constraints

- Must work on plain HTTP over the local network: no `crypto.randomUUID`, clipboard, share or wake lock without checking they exist.
- Buzz on `pointerdown`. Animate only transform and opacity, no CSS filters.
- English and Spanish with the same keys. Flashing under 3 per second, and it can be turned off.
- Text at least 14 px, touch targets at least 44 px, works at 320 px wide and 568 px tall.

## Review Focus

1. A 20-letter name without spaces fits every place a name is shown.
2. Refreshing the page, as host or player, returns to the same place with the same score.
3. 16 players in the lobby and scoreboard on a small phone.
4. The phone sleeps and wakes mid-question: right timer, no stale button.
5. Two devices with the same browser session: the older tab says so and offers to continue here.

### Task 1: Base
- [ ] Vite build served by the game server, fonts, styles from the mockup, both languages, connection store, sounds, vibration. Test: both languages have the same keys and placeholders.
### Task 2: Joining
- [ ] Greeting, join by name, new session, password, name screen with the dial, both color modes, lobby with QR and lights.
### Task 3: Setup
- [ ] Modes, settings, templates on the device, teams at random or by captains, team names.
### Task 4: Playing
- [ ] Ring, button, orbiting lights, judge controls, referee, custom picks, result, final score, tie, undo, skip, host menu.
### Task 5: Proof
- [ ] A whole game in the browser through the local network address, both roles, all three modes, at phone size. Review Focus 1 to 5.
