# First person (branch `first-person`, experimental)

Menu: 视角 → 第一人称. URL: `cartoon/index.html?view=fp`. The broadcast view is unchanged.

Rules
- The camera sits in the player's eyes, watches the ball and turns a little with the shoulders. Footwork stays automatic.
- The player chooses the side: a ball on the right needs a stroke from the right (forehand for a right-hander), a ball on the left one from the left. The wrong side only blocks the ball back softly (`mishit: 'side'`). There is no automatic run-around, so about half of the balls are backhands. Overheads can be hit from any side.
- A ring in the air shows where the ball will be met and closes at the moment to hit: lime = forehand, blue = backhand, orange = overhead.

Racket
- Phone: the orientation stream (`{t:'pose'}`, 60 Hz) turns the racket one to one and carries the hand around the body (`view/real/moves.js`, "live racket"). Around the hit the animation takes over so that the strings meet the ball. The heading has no absolute reference: it starts where the phone points, 重置方向 on the phone sets it again. The direction of the shot is the direction of the swing, as before.
- Desktop: the mouse carries the racket, a quick flick is the stroke; or arrow keys / A D.

Code: `input/fp.js` (mouse, keys, `PhoneRacket`), `view/camera.js` `first()`, `view/real/guide.js`, `athlete.setFirstPerson / eye / turn`, engine option `players[i].sided`.
Tests: `first_person.test.mjs`, `first_person_e2e.mjs` (mouse), `first_person_phone_e2e.mjs` (controller page with synthetic IMU). Not tested: a real phone, motion sickness.
