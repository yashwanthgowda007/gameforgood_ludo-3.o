# Ludo 3.0

[**Play Ludo 3.0 live**](https://yashwanthgowda007.github.io/gameforgood_ludo-3.o/)

On GitHub Pages, choose **Continue as Guest** to play against bots or use **Pass & Play** on one device. The demo stores profiles and match saves in the browser and runs the Game Master in Local Fallback mode. Use the local server setup below for online rooms, ranked play, SQLite profiles, and Intel OpenVINO inference.

Play in a 3D game lounge with four animated animal players. Sign in, create an account, or continue as a guest to open the game lobby. Choose quick matchmaking, private rooms, solo bots or pass and play. Quick matchmaking starts after all seats for the selected format fill. Use the match menu to resume, restart, adjust settings or return to the lobby. Online turns continue while the menu is open.

The [FastAPI service](README_OPENVINO.md) stores accounts, guest profiles, room and dice selections, and match rewards in `ludo3.db` when running locally. Set `LUDO_DATABASE` to use a different database path. When the service is unavailable, browser profiles use local storage. Use a demo password for browser-only accounts.

## Run locally

Use Node.js 22.13+ or 24 and a browser with WebGL 2 enabled. From this folder, run `npm ci` followed by `npm run dev`. Open [the game](http://localhost:5173). To use another port, run `npm run dev -- --port 5180`.

For a production build, run `npm run build` followed by `npm start`. The Node server serves the compiled client and manages private rooms. Both modes listen on the local network and support the PORT environment variable.

## Play

- **Offline** — Open **Game modes**, pick a format and choose solo or pass and play. Easy bots choose randomly. Normal bots prioritize finishes, captures and safe tiles. Expert bots also weigh exposure to capture. The browser saves one local match as you play. Resume from the start prompt or the Offline tab. The production build caches game assets after the first visit on localhost or HTTPS.
- **Private** — Enter a name, pick a format and create a room. Share **Copy invite** with friends who can reach the server, or have them enter the six-digit code on the same server. The host can change capture bonuses, the three-sixes rule and the turn timer. Bots fill open seats.
- **Ranked** — Find another Classic 1v1 player on this server. The search widens the rating range every five seconds. Each browser profile starts every UTC calendar month at 1,000 points. Elo results update Bronze, Silver, Gold and Diamond tiers, consecutive wins and the top 25. Leaving forfeits the game. The server stores standings in `.ludo3-ratings.sqlite` in its user's home directory. Set `LUDO_DB` to choose another path.
- **Table chat** — Use the speech bubble to send preset phrases. Online players can join spatial voice, mute their mic or leave voice. Microphone access requires localhost or HTTPS. WebRTC uses direct peer connections and a public STUN server. Networks that require a TURN relay may block calls.
- **At the table** — The smile button or E opens the emote wheel, the scroll shows recent moves, and the camera button cycles through Cinematic Auto, Tactical Locked and Free Orbit. Open **?** for the rules or settings for sound and restart options.

Hover over a glowing pawn to preview its route and landing tile, then click to move. On a touchscreen, tap a pawn to preview and tap it again or press **Move piece** to confirm. When several of your movable pawns share a tile, numbered buttons above the roll control also let you choose each pawn individually. Arrow keys cycle through legal moves. Enter or Space confirms the selection, or moves the first available pawn. Enable **Smart Auto-Move** in Settings to play automatically when exactly one pawn can move.

Roll a six to bring a piece onto your start star. By default, moving on a six, capturing or reaching the finish earns another roll. A third consecutive six forfeits the turn when that house rule is enabled. Any roll with zero legal moves displays **No Legal Moves** and passes the turn. All eight star squares are safe. Landing on an unsafe opposing stack sends the entire opposing stack back to its pedestals. Finish by exact count.

Classic records finish order in free-for-all matches and awards the last remaining player the final place. A duel ends on the winning pawn’s landing. Blitz uses two pawns per player, one already in play, with faster animations. Team Up pairs Red with Yellow and Green with Blue. The first two humans are partners. Partners share tiles safely, finished players sit out, and the first pair to bring all eight pawns home wins.

## Sound, lighting and feedback

A soft synthesized lounge loop begins after the first input. When any player brings a third pawn home, a brighter harmony fades in and a warm spotlight builds on the victory platform. Dice releases, velocity-scaled wood-and-glass clatter, pawn clicks and soft synthesized character reactions play at their animation cues. Toggle ambient music, sound effects and haptic feedback independently in Settings. Supported phones vibrate for dice release, impacts, sixes and captures. Compatible controllers receive short rumble cues.

## Collection and progression

Open **Settings → Collection** to see match stats, daily goals and earned cosmetics. Each non-forfeit match awards a Star, a win awards a bonus Star, and each completed daily goal awards another. Spend Stars on outfit colors, headwear, dice finishes and board accents. Match and capture milestones unlock additional cosmetics; progression is stored on that browser, with a toast when rewards arrive. The Confetti gesture unlocks after three daily goals. Cosmetics are visual only and do not change dice results or legal moves.

## Camera controls

Cinematic Auto follows the throwing hand and die, then returns to the angled table for pawn selection. A possible winning roll or capture briefly slows the replay and brings the die into focus. Captures, a three-sixes forfeit and victory briefly frame the reacting player. Tactical Locked holds the tabletop view throughout play. Free Orbit lets you drag to rotate and pinch or scroll to zoom. Your browser remembers the selected mode. Reduced-motion preferences start the game in Tactical Locked.

## Throw the die

Tap the die, press **Roll Dice** or hit Space for a standard throw. The first die starts beside the active avatar. After a throw it stays where it landed until the next pickup. For more control, hold the die or button and drag. Distance controls power, and sideways travel steers the launch. Flick left or right just before releasing to change spin. The dotted arc previews the flight before contact. The ring shows power, and the arrows show spin direction. Escape cancels aiming.

## Avatar controls and reactions

Use **1** to wave, **2** to laugh, **3** to taunt, **4** to applaud, **5** for mind-blown, or **6** for sweat-drop. You can also press **E**, use the arrow keys to navigate and press Enter to perform a gesture. Escape dismisses the wheel. Room emotes are shared with everyone at the table.

The four avatars take turns shifting their weight, tapping a foot, glancing around, drumming their fingers, folding their arms and resting on the rail. A threatened piece or a piece within six steps of home makes its owner grip the rail. All four players track the die and moving pieces. A six, capture, home arrival or win triggers a distinct reaction. Results open on the winning landing and show each player’s place and match statistics. **Play Again** starts a local rematch, requests a private rematch, or rejoins matchmaking. **Back to Home** returns to the lobby.

## How it works

- Choose a **Room Skin** in Home → Customize, Match Setup, or Game settings. Classic Game Room, Royal Heritage Lounge, Neon Gaming Studio, and Cozy Café Room are enclosed 3D interiors. Every camera mode stays inside the shared room dimensions. Each device remembers its room skin.
- Rules, dice physics, character reactions, camera direction and multiplayer sync are separate modules. Repeated character and board details use instanced geometry. Rendering caps pixel ratio for mobile and desktop, keeps shadow maps at 1024 pixels, and reuses the static arena render while the camera stays still. 60 FPS is the design target; actual frame rate depends on device and browser. The build does not include a device-wide performance benchmark or authored mesh LOD/texture atlases yet.
- Cannon simulates gravity, friction, inertia and impacts against the table, rails, pedestals, crown and fixed pawn colliders at 120 Hz. A stuck or tilted die receives a small off-center impulse. Escaped and unresolved throws are simulated again before playback, retaining the same result. If repeated attempts fail, the simulation can ease the power and adjust the angle to find a safe landing.
- For private rooms, the Socket.IO server draws a uniform face with Node's cryptographic randomInt and accepts only bounded throw inputs from the active seat. It applies one fixed cube rotation to the entire replay to align the pips with that draw. Dragging affects the motion only. All devices receive identical sampled poses, bounce times, a common start time and the final result. Clients estimate clock offset and catch up on late delivery. Network delay and slow devices can still produce differences in frame timing.
- The server gives each online turn 15 or 20 seconds of decision time shared between rolling and moving. Animations pause the clock. A bot completes overdue actions and temporarily covers disconnected players. Reconnect in the same tab within 60 seconds to reclaim your seat. After that a private seat becomes a bot, and a ranked player forfeits against a connected rival. Restarting the server clears live rooms.

## Game Master

For the separate INT4 language-model backend and its REST API, see [AI Director setup](README_OPENVINO.md).

**Ludo 3.0 AI Director Mode** is selected by default in Solo and Pass & Play setup. **Classic Mode** uses the standard rules. Start the [local director](README_OPENVINO.md) on port 8000 for OpenVINO inference. If it is unavailable or takes longer than 2.5 seconds, local heuristics select a legal event when the board offers one. Play continues while either director runs.

The Director checks the board every four resolved rolls and on captures, two-pawn leads, and four turns stuck in the yard. A **Bounty Ring** follows the leader's front pawn and awards a separate bonus roll on capture. A **Storm Hazard** sends pawns back three spaces. A **Turbo Boost** adds three spaces. A **Safe Shield** blocks captures on a contested tile for two rotations. Displacements award captures only at the final destination and preserve exact finish entry. Online tables use the standard rules.

The event ticker and telemetry share a compact strip above the 3D viewport. The ticker fades after 4.5 seconds while the board effect follows its normal turn timer. Use **AI Log** beside the telemetry pill to revisit the latest event and its reasoning. The **OpenVINO telemetry** toggle in Game settings controls the pill, which shows the reported device and last inference time or **Local Fallback**.

## Checks

Run `npm run build` or `npm run build:pages` to check the relevant production bundle. Run `npm run typecheck`, `npm run lint` and `npm test` for JavaScript checks and rules, physics, lifecycle and multiplayer regressions. The multiplayer tests start their own temporary servers.

The [Pages workflow](.github/workflows/pages.yml) runs these checks and publishes the browser demo on pushes to `main`. Set **Settings → Pages → Source** to **GitHub Actions** when setting up the repository.

With the development server running and Playwright Chromium installed, `npx playwright test test/browser` runs the six-face presentation check and a complete match from guest login through rematch and exit. The full-match test can also target a production preview using `LUDO_TEST_URL`. It supplies offline face values to reproduce the capture and exact finishes, advances the browser clock, and reads the live die pose without changing match state.

The Director browser test also accepts `LUDO_TEST_LIVE_DIRECTOR=1` to run against the real service instead of the controlled test response.
