# ButtonMania: design

Status: approved by the owner, including the look. Nothing in phase 1 is still open. Items marked **(call)** were decided by Claude, not by the owner.

## Intent

A real-time buzzer for game nights with friends in the same room. A host reads a question aloud,
players race to tap, the first tap locks everyone else out, and the host judges and scores.
It will probably be sold later (single payment, no ads), and it is also a practice project.

**Priorities, in order (set by the owner)**
1. Speed and reliability.
2. An absolutely stunning look.

When the two conflict, speed wins: no visual effect may delay a tap.

**Goals**
- Scan a QR code and be ready to play in seconds, with nothing to install, on Android or iPhone.
- Nobody argues about who was first: one server decides and every screen shows the same winner.
- Feels like a TV game show (huge button, sound, vibration, flashing screen) with a cyberpunk,
  Nothing-phone look made of small glowing lights.

**Non-goals for now:** paywall, licensed question packs, remote play, tournament brackets, iPhone app.

**Failure even if it works:** joining feels slow, or two phones both believe they were first.

## Phases

The split and its order are a **(call)**. The owner asked for accounts, and agreed that browsing comes later.

1. **Buzzer.** Everything below except accounts and questions. Developed on the Mac, and finished when it is deployed with HTTPS and playable on game night.
2. **Accounts and questions.** Optional accounts, own questions stored in the cloud, each marked public
   or private. Guests can still play and host without an account.
3. **Browse trivias.** Page to find public questions, plus our own library.

Phases 2 and 3 each get their own short design before they are built.
Public questions are other people's content in a store app, so phase 3 needs a way to report and hide them.

## Approaches considered

| | Trade-off |
|---|---|
| **A. One web app wrapped for Android (picked)** | One set of screens for app and guests. Background features need some native code. |
| B. Native Android plus separate web app | Best Android feel, but every screen is built twice. |
| C. Flutter | One codebase, but heavier page for guests and a new language. |

The owner picked A because browser guests need the full player and judge screens anyway.
Android Studio is not installed: only a JDK and the Android command-line tools, tested on a real phone.

## Parts

- `server/`: Node 24 and TypeScript, WebSocket (`ws`). Holds live sessions in memory and owns all rules,
  timers and scores. Also serves the web app.
- `web/`: TypeScript, Vite and Preact. **(call)** Preact because guests download it on every first join.
- `shared/`: message types used by both sides.
- `android/`: Capacitor wrapper. Adds QR scanning, system share, notifications and strong vibration.

Clients send intentions ("buzz", "judge correct") and the server broadcasts the resulting state.
The server gives each device a random secret token when it creates or joins a session. The token proves
who is the host, the referee or a returning player, and the server checks it on every action.

Live sessions are lost if the server restarts. **(call)** Acceptable for phase 1.

## Creating and joining

1. Greeting, then "Host a game" or "Join a game" (scan QR, or type the two-word name).
2. Host sets: session name, optional password, color palette (each with 16 colors), color mode, game template.
3. After Create: QR code, share button, two-word name, and live player list.
4. Guests open the link, enter the password if there is one, then pick a name and a free color.
5. Host can rename or remove players at any time and close the door to new ones.

- Up to 16 players in total, including the host if the host plays. **(call)**
- Hosting also works in a browser, since nothing is behind a paywall. Background notifications need the app.
- **Color modes.** The host chooses with a switch, "Unique colors per player", under the palette.
  - **Shared (switch off, the default (call)):** 16 colors for everyone, one player each. Nothing is greyed out: once
    someone taps "I'm ready", their color leaves everyone else's dial. Anyone who was on it sees "Leo got Emerald"
    and their dial moves by itself to the next free color. They still tap "I'm ready" themselves. **(call)**
  - **Unique (switch on):** each player gets their own version of all 16 colors, 256 in total, so no color is ever
    taken. The versions combine 4 tones (vivid, pale, deep, soft) with 4 small hue shifts. **(call)**
    Players are numbered as they join and the first four get the four tones, which differ the most.
  - The server decides who got a color first, the same way it decides a buzz.
  - Limit: in unique mode, two players who pick the same color can look nearly the same, above all with more than
    four players. Measured on the mockup, the closest pairs cannot be told apart by eye.
- The player's name always appears with the color, for that reason and for color-blind players.
- Names are 1 to 20 characters and unique in the session. **(call)**
- There are no PINs. The password field is always visible on the new session screen, without a toggle, and
  leaving it empty means anyone with the link can join. Its text is readable while typing, since the host
  has to tell it to friends. **(call)** Passwords are stored hashed. Five wrong attempts cause a one-minute wait. **(call)**
- Links use two fun words in the host's language, such as `cute-squirrel` or `oruga-mojada`, instead of random letters.
  - At least 150 animals or things and 100 adjectives per language, all family friendly, which gives 15,000
    names or more. **(call)** Spanish adjectives agree in gender with the noun.
  - The server never gives two live sessions the same name. Typing it works with or without accents,
    capitals or the dash.
  - Two words are easier to guess than random letters, so repeated wrong names are slowed down, and a
    password is the real protection. **(call)**
- New players can join between questions, starting at 0. **(call)**

## A question, step by step

| State | What happens | Next |
|---|---|---|
| Ready | Button locked, host reads aloud. Early taps do nothing. | Host taps Open |
| Open | Button live. Time to buzz: 15 s by default. | First tap, or time runs out |
| Answering | Everyone sees who was first. Time to answer: 30 s by default. | Judge decides |
| Reopened | Same as Open with a fresh timer. Whoever missed cannot buzz again on this question. | Tap or time out |
| Result | Point awarded or nobody scored, shown for 3 seconds. | Ready again by itself, or game over |

- First means first to reach the server. A buzz is sent when the finger touches down, not when it lifts.
- When answer time runs out a buzzer sounds, but the judge still decides, in case the answer was
  given on the last second. **(call)**
- There is no "next question" button. The host can also open the next question during those 3 seconds.
  Taps in the first half second are ignored, so a double tap on Correct or Wrong opens nothing. **(call)**
- The winner of the first tap sees "You're first". After a wrong answer reopens the question, whoever taps
  next sees "Your turn" instead.
- If nobody buzzes, no points change.
- Reopening after a wrong answer is on by default. Advanced options: end the question, or host decides each time.
- The host can skip a question or undo the last score.

## Host as player, and the referee

- Setting "Host plays too". It needs at least 3 people: host, referee and one opponent.
- The referee is a player who judges the host's answers and cannot buzz on that question.
- The referee rotates every question by default, or can be fixed, so nobody sits out all night. **(call)**
- The host judges everyone else. In Teams mode the referee comes from another team and judges the
  host's whole team, so nobody judges their own side. **(call)**
- The host's buzz button is placed away from the Open button, to reduce the advantage of opening the
  question. **(call)** The host still knows the exact moment, so some advantage remains.

## Modes

- **Free for all:** everyone against everyone.
- **Teams:** 2 to 8 teams **(call)**, each with a name and captain. Captains pick in turns, or random.
  Anyone can buzz, the team scores, and a wrong answer locks the whole team for that question. **(call)**
- **Custom:** for each question the host picks 2 or more players, and the rest watch.

## Scoring

Two independent settings:
- **Wrong answer:** lose a point, or no penalty.
- **Game ends:** first to N points, after N rounds (one round is one question **(call)**), or when the host ends it.
- If there is a tie after N rounds, the host can play an extra question between the tied players, or
  leave it as a tie. **(call)**

## Templates

All game settings can be saved under a name and reused. They are stored on the host's device in phase 1
and sync to the account in phase 2.

## Speed and reliability

Targets **(call)**, measured with 16 players on the same Wi-Fi:

| What | Target |
|---|---|
| Button reacts under the finger | Next screen frame |
| Tap to everyone seeing the winner | Under 100 ms for 95 of 100 taps |
| Guest opens the link to the name screen | Under 2 seconds |
| Dropped phone is back in the game | Under 2 seconds after Wi-Fi returns |
| Two winners for one question | Never |

- The button shows "pressed" instantly, but "You're first" only after the server confirms it.
- Every buzz carries its question number. A lost buzz is resent, and a late or repeated one is ignored.
- Phones and server check on each other every few seconds, reconnect by themselves, and then receive the
  full current state instead of missed messages.
- The server owns the clock. The dots only draw the time the server says is left.
- Fonts, sounds and icons are served by our own server and loaded before the game starts.

## Look

- Black screen, white text, dot-matrix lettering for titles and numbers (Doto, an open font), plain
  lettering for everything else. Red is the only accent, so player colors stand out as light.
- **Dot timer:** a ring of 60 small lights around the central button. Opening the question lights them all,
  and they turn off one by one clockwise. The last 5 seconds turn red. The seconds also show as a number.
- **Button (call, the owner's description was cut off):** a dark glass disc with a dot pattern. Unlit when
  locked, glowing in the player's color when live, and sinking under the finger.
- **First tap:** every light on the winner's phone fires in their color and the screen flashes.
- **Watching:** while someone answers, everyone else sees that player's glowing name with lights orbiting
  it like an atom, in the player's color, until the judge decides. With reduced motion on, the lights stay still.
- Colors in every palette are bright enough to read as light on black.
- **Forms:** no boxes. Each field is a single line, with its name in dot-matrix letters where the text goes.
  The name moves up and stays visible once there is text, and the line lights up as dots while typing.
- **QR screen:** several small lights in the joined players' colors travel slowly along ovals behind the code,
  each at its own pace, brightening and dimming as they go. The glow stays close to the code, and the code
  itself stays on a white panel so every camera reads it.
- **Name screen:** the typed name appears large, in dot-matrix letters glowing in the chosen color. The line and
  the button take that color too. The color's name is written above the dial.
- **Color picker:** the real buzz button sits in the center of the name screen, with an endless, stepped dial
  below it, like a big knob peeking up from the bottom (picked by the owner over a string of lights and a wave). Turning it shifts the button's hue through 16 colors in rainbow order, and the top light is the choice.
  The two color modes below decide what happens when players want the same color.
  - Each step gives a light vibration click where the phone allows it. **(call)**
  - Every palette is ordered by hue so turning feels continuous. **(call)**
  - No CSS filters on the glowing button. In an earlier mockup, a desaturate filter was the main cause of a drop to
    16 frames per second. Dimming with opacity holds 60. The button is also drawn once in white and tinted by a
    single color layer, so changing hue does not redraw its glow.
- Glow is drawn once and only faded or moved, never recalculated, so older phones stay smooth.

## Feel

- Whoever is first also gets sound and vibration.
- Flashing stays under 3 flashes per second and can be turned off, for photosensitive people. **(call)**
- iPhone browsers cannot vibrate, so those guests get sound and flash.
- English and Spanish, following the phone's language, with a manual switch.

## Dropped connections

- Screens stay awake during a game where the phone allows it, since a sleeping phone disconnects.
- A player who reconnects from the same device keeps their name, color and score.
- If the host drops, the game waits. After 10 minutes without a host, the session ends. **(call)**
- If the referee drops, the host picks another.

## Join notifications

- With the app open: banner and sound.
- In the background: system notification while the session is live, using an Android foreground service.
  This is the riskiest native part, so it is tested on the real phone early.

## Testing

- Server rules: automated tests for simultaneous taps, reopening, timers, referee, teams, scoring and reconnecting.
- Load: 16 simulated players tapping at once, with exactly one winner on every screen, checked against the
  speed targets above. Repeated with dropped and slow connections.
- Real phone: tap speed, smooth animation, sound, vibration, QR scanning, background notification.

## Running it

**During development** the server runs on the Mac and phones on the same Wi-Fi reach it at its local address.
The server is told its public address in one setting and uses it for QR codes and links. The Android app
has the server address built in, with a different one for development builds.

Browsers restrict some features on plain HTTP, so in development:
- Guests scan with the phone's camera app, or type the two words. That works without HTTPS.
- Sharing from a browser shows the link to copy by hand. The Android app shares normally.
- Browser guests' screens may fall asleep. They reconnect by themselves when they wake the phone.
- The development build of the app must be set to allow an unencrypted connection. Release builds do not.

**To finish phase 1** the server is deployed with a domain and HTTPS, which removes those limits. The owner
deploys it, with step-by-step advice at that point.
