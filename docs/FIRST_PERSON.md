# First person (`first-person/`)

A page of its own: https://dddingyh.github.io/realtennis/first-person/ . It shares the engine, the stadium, the opponent and the phone link with the broadcast version, but has its own picture, control and tuning. Of the player's own body only the arms are drawn.

| file | what |
|---|---|
| `src/tuning.js` | every number of the feel: view, racket size, take-back, how much of the own racket direction stays visible |
| `src/strokes.js` | stroke poses composed for the player's own eyes: forehand, two-handed backhand, slices |
| `src/view.js` | calm eyes, arms and racket, timing of the strokes |
| `src/racket.js` | the racket at real size (moulded frame, bumper, open throat, 16x19 woven strings, wrapped grip) |
| `src/input.js` | phone orientation, mouse, keys -> `live()`; swings go to the engine |
| `src/guide.js` | ring in the air where the ball will be met |

How a stroke works: between the balls the racket follows the phone one to one. When a ball comes, turning to its side is the take-back (a part of it happens by itself); the swing then runs drop, contact, finish over the other shoulder in time with the engine, and the strings are placed on the ball (0 to 9 cm in the tests). The arms are the athlete's (`createCharacter(look, { arms: true, ... })`), driven by the same skeleton and joint limits as the broadcast players; the sleeve runs to the player's own shoulder under the camera. The view turns at most 21 degrees, does not roll and does not shake.

Physics (engine, both versions): bad strokes are blocked balls with a moderate arc (`SAVE_EL`), not slow moonballs. `realPace(p)` in `engine/tuning.js` runs the clock at 1, so gravity on screen is real, and keeps the rhythm through stroke speed, legs and timing windows. A high, slow ball (`FLOAT_Y`, `FLOAT_V`) is attacked by running up to smash it; without a swing the player falls back and plays it after the bounce.

Rules: a ball on the right needs a stroke from the right, a ball on the left one from the left. The wrong side only blocks it back softly (`mishit: 'side'`, engine option `players[i].sided`). No automatic run-around, so about half of the balls are backhands. Overheads can be hit from any side. Footwork is automatic.

Phone: the heading has no absolute reference. It starts where the phone points, settles slowly while the phone is held still, and 重置方向 on the phone sets it again. The shot goes where the swing goes.

Tests: `real_flight.test.mjs`, `first_person.test.mjs`, `first_person_e2e.mjs` (mouse), `first_person_phone_e2e.mjs` (controller page with a synthetic IMU). Not tested: a real phone, motion sickness.
