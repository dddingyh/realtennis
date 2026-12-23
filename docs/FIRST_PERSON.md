# First person (`first-person/`)

A page of its own: https://dddingyh.github.io/realtennis/first-person/ . It shares the engine, the stadium, the opponent and the phone link with the broadcast version, but has its own picture, control and tuning. The player's own body is never drawn: only the racket and the hand that holds it.

| file | what |
|---|---|
| `src/tuning.js` | every number of the feel: racket size, arm, how much the view turns with the body, waiting and meeting times |
| `src/racket.js` | the racket at real size (moulded frame, bumper, open throat, 16x19 woven strings, wrapped grip) and the hand, cut from the athlete mesh and closed around the handle |
| `src/view.js` | eyes, body turn, racket |
| `src/input.js` | phone orientation, mouse, keys -> `live()`; swings go to the engine |
| `src/guide.js` | ring in the air where the ball will be met |
| `dev.html` | close-up of racket and hand (`?z=0.75&y=0.02`) |

How the racket moves: its heading (phone, mouse or keys) is the turn of the body. The hand travels on an arc around the shoulder, the view follows a quarter of the turn, and the hand never leaves the picture. A stroke that is ahead of the ball waits just behind the contact point; around the contact the strings are led onto the ball (5 to 8 cm in the tests).

Rules: a ball on the right needs a stroke from the right, a ball on the left one from the left. The wrong side only blocks it back softly (`mishit: 'side'`, engine option `players[i].sided`). No automatic run-around, so about half of the balls are backhands. Overheads can be hit from any side. Footwork is automatic.

Phone: the heading has no absolute reference. It starts where the phone points, settles slowly while the phone is held still, and 重置方向 on the phone sets it again. The shot goes where the swing goes.

Tests: `first_person.test.mjs`, `first_person_e2e.mjs` (mouse), `first_person_phone_e2e.mjs` (controller page with a synthetic IMU). Not tested: a real phone, motion sickness.
