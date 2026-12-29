# First person (`first-person/`)

A page of its own: https://dddingyh.github.io/realtennis/first-person/ . It shares the engine, the stadium, the opponent and the phone link with the broadcast version, but has its own picture, control and tuning. Of the player's own body only the arms are drawn.

| file | what |
|---|---|
| `src/tuning.js` | every number of the feel: view, racket size, take-back |
| `src/strokes.js` | poses for serve and overhead, and the fallback of the arm model |
| `src/view.js` | calm eyes, arms and racket, timing of the strokes |
| `src/racket.js` | the racket at real size (moulded frame, bumper, open throat, 16x19 woven strings, wrapped grip) |
| `src/input.js` | phone orientation, mouse, keys -> `live()`; swings go to the engine |
| `src/stroke.js` | where on a stroke the player is, from the heading of the own racket |
| `src/hold.js` | hand, arm and body around the player's own racket |
| `src/hitsound.js` | sound of racket and court: which recording, how loud, how bright |
| `src/tosshand.js` | the free hand that holds and tosses the ball |
| `src/marker.js` | mark on the court: serve aim, practice target |
| `src/recorder.js` | the last strokes as data, for tuning with real movements |
| `src/guide.js` | ring in the air where the ball will be met |

The racket in the picture is the player's racket (`src/hold.js`): heading, tip height and face come from the phone at every moment, waiting, taking back, swinging and finishing. No stroke animation is played for a phone. Around it, hand, arm, shoulders and eyes are placed where they belong: in front with the free hand at the throat while waiting, beside the body with a turn (forehand: the free hand lets go; backhand: two hands), over the other shoulder after the stroke. Only three things are changed: headings far behind the back are compressed (`span`), a tip that hangs down is lifted a little (`low`), and in the 0.1 s around the contact the strings are led onto the ball. Keys and mouse have no racket in the hand and use a script of the same movement.

References for the waiting and turning position: [MIT OpenCourseWare PE.710](https://ocw.mit.edu/courses/pe-710-tennis-spring-2007/resources/forehand_page_04/) (racket in front, tilted toward the net, free hand at the neck), [USTA brochure](https://www.sausd.us/cms/lib/CA01000471/Centricity/Domain/371/Grips_Preparation_Serve_Brochure_8.5x11.pdf) (unit turn, racket stays above the hand), [Tennis Australia](https://www.tennis.com.au/wp-content/uploads/2014/11/Technical-and-Tactical-fundamentals-guidelines_low-res.pdf) (free hand starts the turn).

What 22 recorded strokes of a real player showed (`src/stroke.js` finds the moment of the stroke in them, DOM-free):
- The phone does not know where the screen is, and players wait with the tip up and to one side. The middle is learned from how the racket is held while waiting, quickly at first, then slowly, and corrected by the strokes.
- A forehand take-back often goes over the head, where the heading flips by 180 degrees: such frames carry no speed, and a rising tip is no stroke.
- Take-backs reach 400 to 600 deg/s, strokes 800 to 1500.
- The tip is at -50 to +50 degrees while waiting, up to 80 in the take-back and -5 to -45 at the contact.
- The stroke comes about 120 ms after the ball has visibly arrived (transmission, display, reaction). The ball must NOT be moved to meet that habit: the player follows the ball, and the lateness grew from 167 to 367 ms. So the place of the contact is fixed (`biasMs` 40, `BIAS_ADAPT` 0), the timing is judged with a learned `habitMs`, and while the arm is already swinging time slows down for at most 0.2 s (`HOLD_*`).

Toss (`src/tosshand.js`): an arm of its own, because the racket arm is moved to follow the phone. Ball and hand are calculated from one path: palm, small dip, up, and the hand is as fast as the ball when it lets go.

Rhythm (`tempo(level)` in the engine tuning): simulated seconds from racket to racket 1.4 / 1.25 / 1.15 / 1.05 for the levels 0.15 / 0.35 / 0.5 / 0.9; real play is about 15 % slower. The first try (1.6 / 1.45 / 1.35) felt sleepy: the opponent's balls floated (3 m high) and took longer than the player's. `AI_PACE` makes both halves of the exchange alike, `CLEAN_PACE` rewards a firm, clean stroke, the slow motion at the contact (`HOLD_*`) is only a trace, and fast strokes that go down are flat drives instead of slow slices.

Balls that go out (`PLAY_OUT`): nobody knows beforehand. The player runs, turns and may hit as usual, OUT is called when the ball lands, a stroke after the call is allowed and does not count. The ball bounces and rolls on and comes back from the boards; after a fault it rolls away before the next one is in the hand. Tests: `out_ball.test.mjs`. Phone page on small screens: `phone_fit_e2e.mjs`.

Serve: no cursor. The ball goes where the racket head is swung through the contact (`swingHeading` in `stroke.js`: speed-weighted path of the tip over the last 0.09 s, 20 degrees from the player's own middle = the line; only what is beyond 14 degrees counts as habit at first, the middle is learned from the serves, `fp-serve` in localStorage). Pace from the fastest turn, quality from the moment: too early flies long, too late goes into the net, mistimed is slower. Near the line: about 80 % in instead of 100 %, but half of them are direct points. `SERVE_SWING`, `SERVE_V`, `SERVE_REACT`; tests in `duel_feel.test.mjs`. The landing is marked after the hit.

Flight: no arcade gains (`liftGain`, `kickGain`, `skidGain`, `BOUNCE`, `spinScale` = 1, no slow motion at the contact). The stroke of a phone is known about 90 ms late; `REWIND` hits the ball where it was then (in front of the body) and lets it fly on to the present. Balls pass the net by about a metre (1.6 with the gains) and are met at the waist.

Duel: swings may point a little past the line (`AIM_MAX`), scatter grows near it, angles stretch the opponent. `DOMINANCE`: good strokes add up (`sim.edge`, bar 压制), he gets later to the ball and replies shorter; a loose stroke or a good one of his takes it away. The view is narrow (54 degrees) while the ball is with the opponent and opens for the own stroke; he wears a bright shirt, is 13 % larger, the stands are darker.

Net: 上网 always means forward. Pressing again on the way does not cancel. The approach used to be dropped whenever the player hit from behind the line, and volleys were planned behind the running player: only a quarter of the approaches got there. The screen shows 正在上网 with the distance, the view opens by 11 degrees near the net, volleys have 0.7 of the timing window and less slow motion.

Height of the ball: most ankle-high balls were skidding slices of the opponent, the rest came from standing too close and hitting on the rise. `BOUNCE`, `spinScale`, `HIT_Y`, `Z_BACK`, `AI_SLICE`, `skidGain` in `RALLY`; contact median 1.0 to 1.1 m, also on grass (was 0.8).

Sound (`src/hitsound.js`, `assets/tennis.wav`): real hits (CC0, `assets/SOUNDS.md`), cut by `tools/make_sounds.py` and otherwise untouched: no filter, no mixing, no compressor, no echo, straight to the loudspeaker; `tier()` sorts every stroke by timing and pace together (full / normal / poor), and every tier has its own real hits and loudness: the hardest ones of the recordings with the long answer of the court, medium ones, dull and dry ones. Better recordings only have to be sorted into the same sets of `tools/make_sounds.py`. Every processed version before (calculated, equalised, mixed with a racket's ring) was rejected by the player. The menu plays the three kinds. Crowd, applause and net are still synthetic.

Phone page: the lower third is only for the hand, 上网 lies under the thumb in the middle, 校准 at the very top (hold). The racket is a rendering of the game's own model (`tools/render_racket.html`).

Direction practice (menu 玩法): a target for every ball; wish and result are in the record (`target`, `landed`), so that the direction can be tuned to what the player meant. The heading of a stroke is the speed-weighted mean of the last 0.1 s (scatter 25 instead of 31 to 38 degrees).

Recorder (`src/recorder.js`): pause menu, 复制挥拍记录 / 下载文件. The last 14 balls at 30 Hz: racket heading, elevation and speed, stroke phase, view, ball and racket position relative to the eye, and the events. No personal data; nothing is sent by itself.

Loading: the menu and the QR code come first, the court is prepared behind them. Body meshes are planar delta-coded and gzipped (0.5 MB instead of 1.1 to 1.2), the umpire shares the arms' mesh, shaders compile in parallel (`Stage.warm`), and body files are kept in the browser's Cache Storage (`VERSION` in `athlete.js`: raise it when they change). After adding a module run `node tools/preload.mjs`.

Physics (engine, both versions): bad strokes are blocked balls with a moderate arc (`SAVE_EL`), not slow moonballs. `realPace(p)` in `engine/tuning.js` runs the clock at 1, so gravity on screen is real, and keeps the rhythm through stroke speed, legs and timing windows. A high, slow ball (`FLOAT_Y`, `FLOAT_V`) is attacked by running up to smash it; without a swing the player falls back and plays it after the bounce.

Rules: a ball on the right needs a stroke from the right, a ball on the left one from the left. The wrong side only blocks it back softly (`mishit: 'side'`, engine option `players[i].sided`). No automatic run-around, so about half of the balls are backhands. Overheads can be hit from any side. Footwork is automatic.

Phone (`cartoon/controller.html`, class `racket`, switched on by `{t:'mode', game:true}`): the screen is a racket with two buttons on the grip, 上网 and 校准 (held for 0.45 s, so that the palm cannot do it). The toss needs no button: lift the phone. The heading has no absolute reference, see above; 校准 sets the middle and the grip.

How the phone lies in the hand is different for everybody (the recorded player holds it turned by 90 degrees around the handle). At the contact the strings look to the net, so every stroke tells the angle: `view.grip`, learned from the first two strokes, then slowly, kept in the browser.

The arm (`Arm.follow` in `cartoon/src/view/real/arm.js`): in first person the arm follows the racket and never the other way round. The searching solver of the broadcast players (`solve`) had no answer for the waiting position and jumped between two, 60 cm per frame at rest. Still pictures do not show this: `tests/fp_racket_e2e.mjs` measures it.

Rallies (`RALLY` in `engine/tuning.js`, only this page): ball 1.10 instead of 0.89, legs 4.8 m/s instead of 3.7, and above all `PRESSURE_REACT` 0.15 instead of 0.75 s: after a good shot of the opponent the player used to stand still that long, which made 4 to 5 % of all balls unreachable (now below 2 %). Blocked balls land deeper (`SAVE_Z`). `VOLLEY_FIRST`: a player at the net takes every ball he can reach out of the air; firm volleys are faster, half-prepared ones miss more.

Tests: `real_flight.test.mjs`, `first_person.test.mjs`, `fp_stroke.test.mjs` (player-like phone data), `fp_hold.test.mjs`, `rally.test.mjs`, `hitsound.test.mjs`, `fp_toss.test.mjs`, `fp_aim.test.mjs`, `fp_sound_e2e.mjs`, `fp_play_e2e.mjs` (serve, net, practice), `fp_racket_e2e.mjs` (quiet racket, phone screen), `menu_e2e.mjs` (from the menu, checks the picture itself), `first_person_e2e.mjs` (mouse), `first_person_phone_e2e.mjs` (controller page with a synthetic IMU). Not tested: a real phone, motion sickness.
