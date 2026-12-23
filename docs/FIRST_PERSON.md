# First person (`first-person/`)

A page of its own: https://dddingyh.github.io/realtennis/first-person/ . It shares the engine, the stadium, the opponent and the phone link with the broadcast version, but has its own picture, control and tuning. Of the player's own body only the arms are drawn.

| file | what |
|---|---|
| `src/tuning.js` | every number of the feel: view, racket size, take-back, how much of the own racket direction stays visible |
| `src/strokes.js` | stroke poses composed for the player's own eyes: forehand, two-handed backhand, slices |
| `src/view.js` | calm eyes, arms and racket, timing of the strokes |
| `src/racket.js` | the racket at real size (moulded frame, bumper, open throat, 16x19 woven strings, wrapped grip) |
| `src/input.js` | phone orientation, mouse, keys -> `live()`; swings go to the engine |
| `src/stroke.js` | where on a stroke the player is, from the heading of the own racket |
| `src/recorder.js` | the last strokes as data, for tuning with real movements |
| `src/guide.js` | ring in the air where the ball will be met |

How a stroke works (`src/stroke.js`, DOM-free): the player's own turn drives a real stroke at every moment. Heading to the side = take-back (phase 0 to 0.27), coming through = swing (to 0.5, the contact), then the finish, then ready again. The ball is played when the live racket comes through (10 to 30 ms after the real contact in player-like data), not when the phone's recogniser reports it (its message is only used for serves and overheads, or when no orientation arrives). If the hand is ahead of the ball, the racket waits just behind the contact; if the hand stops, the stroke finishes by itself; a take-back is never taken for a stroke. Most of the take-back also happens by itself early, so that the player stands sideways before the ball arrives. Mouse and keys use the same path.

The view turns to the side where the ball will be played (at most 32 degrees plus 6 for the take-back, spring-smoothed, no roll) and the ball passes 0.8 to 0.9 m beside the body. The racket stays in the picture during the whole take-back. The arms are the athlete's (`createCharacter(look, { arms: true, ... })`).

Recorder (`src/recorder.js`): pause menu, 复制挥拍记录 / 下载文件. The last 14 balls at 30 Hz: racket heading, elevation and speed, stroke phase, view, ball and racket position relative to the eye, and the events. No personal data; nothing is sent by itself.

Loading: the menu and the QR code come first, the court is prepared behind them. Body meshes are planar delta-coded and gzipped (0.5 MB instead of 1.1 to 1.2), the umpire shares the arms' mesh, shaders compile in parallel (`Stage.warm`), and body files are kept in the browser's Cache Storage (`VERSION` in `athlete.js`: raise it when they change). After adding a module run `node tools/preload.mjs`.

Physics (engine, both versions): bad strokes are blocked balls with a moderate arc (`SAVE_EL`), not slow moonballs. `realPace(p)` in `engine/tuning.js` runs the clock at 1, so gravity on screen is real, and keeps the rhythm through stroke speed, legs and timing windows. A high, slow ball (`FLOAT_Y`, `FLOAT_V`) is attacked by running up to smash it; without a swing the player falls back and plays it after the bounce.

Rules: a ball on the right needs a stroke from the right, a ball on the left one from the left. The wrong side only blocks it back softly (`mishit: 'side'`, engine option `players[i].sided`). No automatic run-around, so about half of the balls are backhands. Overheads can be hit from any side. Footwork is automatic.

Phone: the heading has no absolute reference. It starts where the phone points, settles slowly while the phone is held still, and 重置方向 on the phone sets it again. The shot goes where the swing goes.

Tests: `real_flight.test.mjs`, `first_person.test.mjs`, `fp_stroke.test.mjs` (player-like phone data), `menu_e2e.mjs` (from the menu, checks the picture itself), `first_person_e2e.mjs` (mouse), `first_person_phone_e2e.mjs` (controller page with a synthetic IMU). Not tested: a real phone, motion sickness.
