# Control pass: making the phone swing usable

Addendum to `ENGINE2.md` / `SWITCHLIKE.md`. Constants live in `cartoon/src/engine/tuning.js` ("control pass"), sliders in the lab under 手感 (真人).

## What was wrong (measured with `tests/phone_model.mjs`)
The older bots swung at the engine's own ideal moment. A person swings at the ball on the screen: display delay, message delay and the habit of
meeting the ball beside the body make every swing ~150-200 ms late. Late = pushed to one side, so balls drifted that way and out.
Second, a fast backswing was recognised as a (weak) swing and its 420 ms refractory period swallowed the real stroke.

| modelled casual player, comfortable balls, wants left / middle / right | before | now |
|---|---|---|
| ball comes back in | 57 % | 99 % |
| the same at full power | 56 % | ~92-95 % |
| left / right as intended | 48 % | 97 % |

This is a model, not a recording of real players. The aim drill's "copy data" button exists to replace it with real data.

## Mechanisms
1. **Rhythm** `biasMs` (real ms, per phone player): timing is judged around `ideal - lag + bias`. Starts at `BIAS0`, learned from every swing,
   set directly by the lab calibration (`sim.setBias`). Stored in localStorage `realtennis.rhythm` (`cartoon/src/input/rhythm.js`), shared by lab and game.
2. **Aim assist** (humans only): timing still chooses the direction; the target saturates softly inside the lines (`AIM_ASSIST`, `AIM_LIMIT`).
   Scatter of humans is truncated. Over-hitting (`power > RISK_POWER` with a poor contact) sometimes sails just past the line aimed at, never to the other side.
3. **Save**: a ball up to `SAVE_REACH` beyond normal reach, or a very poor contact, comes back slow, short and high. The hitter is off balance for
   `SAVE_STAGGER`; the opponent gets a `chance` (steps in, more pace, smash if it is high enough). The AI attacks chances too.
4. **Onset** `swingpre`: the phone announces a swing ~130 ms before its peak. The character prepares, and time slows briefly (`HOLD_*`) if the ball is already there.
5. **Backswing**: `gesture.js` option `reopen` lets a comparable swing open during the refractory period after a dip; the engine lets the later
   stroke replace an unresolved earlier one. A remote swing that is far too early waits for its successor,
   and a new onset (`swingpre`) extends that wait. Known limit: a very quick backswing (~0.34 s before the stroke) combined with a deliberately late
   stroke can still be taken for an early stroke (5 of 40 in the test).

## Second pass (after the first real session, 18 balls)
The real player landed left / right as asked in only 38 % of the balls: he did not vary his timing, 10 of 13 strokes were classified as slices, and
6 weak "strokes" 250-500 ms early were most likely backswings. The model above was too optimistic. Changes:
6. **Swing direction** (lab, `手机方向`, default there; the game still uses timing). The phone sends the racket heading at contact (`head`, plus `headA`,
   `headE`, `vdir` for analysis). `cartoon/src/input/aim.js` compares it with the player's own recent strokes per side (Kalman filter: two centres and a
   common gyro drift; aimed strokes are softly assigned to left / centre / right). Only movements that really struck a ball are learned. Calibration
   strokes count as straight. Engine: `swing({dirX})` sets the target, timing then only decides quality.
   Synthetic IMU, 10 deg human noise, gyro drift: right side ~90 %, opposite ~2 %. Real accuracy unknown until a session is recorded.
7. **Bounce**: `SIDE_KICK` 0.5 -> 0.1, `SIDE_SCALE` 1 -> 0.4. A sliced ball used to turn ~9 deg at the bounce, across its own line.
8. **Slice**: needs a clearly downward path (measured below -11 deg, or below -6 deg with an open face). Skidding slices hurt the reply (`SLICE_IN_Q`, `SLICE_IN_V`).
9. **Weak early swings** (`BACK_*`) wait longer for the real stroke and are never learned as rhythm.
10. **Drill log**: every ball stores what the phone reported: `['s', ms, dps, side, shot, rise, face, head, vdir, headA, headE, dirX, epoch]`,
    `['p', ms]` onset, `['r', ms, dps, why]` movement not taken for a swing (`weak` / `busy` / `shake`). An empty log = the phone reported nothing.

## Third pass (second real session: 8 of 18 balls missed) - two root causes
11. **Wrong gyro axes.** `rotationRate` is alpha = x, beta = y, gamma = z in the current W3C text and in the Chromium and WebKit sources; the recogniser
    assumed the old alpha = z, beta = x, gamma = y, and the synthetic phone (`simtrace.js`) shared the mistake, so every test passed. On real phones only
    |omega| was right: side, path, face and heading were noise. Fixed in both.
12. **The stroke was thrown away.** The recorded movement is take-back (~400 deg/s), loop behind the body (~1000), stroke (~1600) ~0.2 s after the loop.
    The refractory logic took one of the first two and reported the stroke as `busy` in 16 of 18 balls. `seqStep` in `gesture.js` now follows the peaks:
    a faster peak, or a comparable one turning the other way, supersedes the earlier one; slower ones are follow-through.
    `prep` = clearly slower than this player's usual top speed (`ref`, learned): the engine waits `PREP_WAIT` for the stroke.
13. Path elevation comes from the gyro (racket axis) when the accelerometer clips. Lob needs an unmistakable upward scoop. Power is relative to `ref`.
    A save is announced as a save, not as a lob. Stored rhythms were measured on the wrong peak and are discarded (`realtennis.rhythm2`).

`tests/real_motion.mjs` generates that three-phase movement in the browser convention; `tests/real_swing.test.mjs` runs it through recogniser, network
delay and engine. Same movements, old code -> new code: ball struck by the real stroke 4 % -> 100 %, stroke side 83 % -> 100 %, shot type 13 % -> 100 %,
left / right 53 % -> 97 %. (Take-back and stroke shapes are still assumptions; only peak rates and spacing come from the recording.)

## Fourth pass: the whole swing instead of one instant
14. `cartoon/src/input/stroke.js`: every swing carries its path (heading, elevation, face opening; 21 points, 40 ms apart, ending at contact). Take-back,
    racket head drop, climb / fall and overhead preparation are measured; `classifyPath` decides from them. Two families: racket strokes (the head tilts a
    lot: the path decides) and arm strokes (the head hardly tilts: the measured hand travel decides, as long as the accelerometer did not clip).
    A phone cannot track its position: double integration drifts within a second and hard swings clip the sensor.
15. Personal model (lab: ③ 教它认识我的动作): 7 strokes x 4 recordings, DTW nearest neighbours per side, used only where it beats the rules in a
    leave-one-out test and is clear; otherwise the rules decide. Stored in `realtennis.strokes`, shared by lab and game.
    Published single-sensor studies: forehand / backhand / serve 93-97 %, topspin against slice ~80 %; backhand slice path 15-25 deg downward.
    Synthetic strokes (`tests/real_strokes.mjs`, key poses are assumptions): rules 93-100 %, unusual styles 75 % -> 96 % with recordings.

## Fifth pass: no setup for anybody
16. The game needs no calibration and no recording. Recorded strokes (15.) are used only in the lab (`RemoteAdapter({personal: true})`); rhythm, direction centre
    and usual speed are learned while playing, with small weights so that a friend can take over. `tests/friends.test.mjs`: 40 random players (hand, grip, tempo,
    speed, rhythm, phone, network), 16 balls each, nothing set up: every ball hit, fh / bh 100 %, a drive taken for a slice / lob 0.4 %, left / right ~80 %.
17. If only a take-back turning the wrong way was seen, a plain central ball is played. Onsets re-arm after any clear dip, so a racket head drop that runs
    straight into the stroke is followed by the stroke.
18. The game has the swing-direction control too (menu 往哪挥打哪, default; 早挥晚挥定左右 = timing). The playing hand comes from the phone (`sim.setHand`).

## Tests
`tests/stroke.test.mjs`, `tests/teach_e2e.mjs` (browser, ~90 s), `tests/swingdir.test.mjs` (bounce, swing direction, centre tracking, weak backswings, slice), `tests/control.mjs` (placement, saves, matches on the modelled phone), `tests/backswing.test.mjs`, `tests/drill.test.mjs`, `tests/lab_e2e.mjs` (browser, ~100 s).
