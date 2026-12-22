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

## Tests
`tests/swingdir.test.mjs` (bounce, swing direction, centre tracking, weak backswings, slice), `tests/control.mjs` (placement, saves, matches on the modelled phone), `tests/backswing.test.mjs`, `tests/drill.test.mjs`, `tests/lab_e2e.mjs` (browser, ~100 s).
