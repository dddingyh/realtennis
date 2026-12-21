# Switch-Sports-like feel + racket pose lab — contract (2026-12)

User feedback: phone swinging still doesn't feel fluid, the serve has problems; make it feel like a motion-controlled
party tennis game (Nintendo Switch Sports tennis) first, then iterate. Also: a lab page that shows, in real time,
whether the phone tracks the racket's attitude/motion when you just swing it.

Branch `switchlike`. Engine v2 (`cartoon/src/engine/`) is the base. Original designs only (no Nintendo assets/characters).

## Target feel ("Switch-like")
1. **Immediate response**: the instant a swing message arrives, the player's character starts its swing (no waiting);
   the host plays a whoosh, the phone gives a haptic tick on its own detection (Android) — before any contact.
   If the ball is hittable, contact happens when the ball reaches the racket and the animation is time-warped so the
   racket meets the ball; if not, it's a visible air swing.
2. **Forgiving**: almost every swing in a generous window returns the ball. Timing → direction (early = pull/cross,
   late = push/line) stays, but mistimes cost pace/direction control before they cost a miss. Whiffs only when
   clearly off (no ball coming, or far outside the window).
3. **Fully automatic movement** for both players (net rush stays a one-button extra).
4. **Shot types from the swing shape** (upward = topspin, level+fast = flat, downward = slice/drop, steep scoop = lob),
   power from swing speed. Volleys/smashes automatic near the net.
5. **Serve**: (a) toss = an upward lift of the phone (or tapping the big 抛球 area on the phone, or any first swing);
   (b) hit = the next swing; hitting near the top = fastest serve, earlier/later = slower and less placed, but it goes
   in most of the time; if no hit within ~1 s after the apex the ball is caught and re-tossed without a fault;
   the timing of the hit swing still chooses wide / T. No refractory period may swallow the hit swing after a toss.
6. Moderate ball speed, long rallies possible, points won by angles, pace and net play.

## Contract
Phone → host (all existing messages stay):
- `{t:'btn', id:'toss'}` — toss request (from the phone's lift detector or the on-screen 抛球 area) while `state.youServe && !state.tossUp`.
- `{t:'swing', …}` unchanged (it also tosses if no toss happened yet, for compatibility).
- `{t:'pose', q:[x,y,z,w], w:[wx,wy,wz] (deg/s, world), a:[ax,ay,az] (m/s², world, gravity removed), ts}` — only while the host
  has asked for pose streaming (see below), ~60 Hz on the unreliable channel. World frame: y up (gravity), yaw zero =
  phone orientation at the last recenter.
- `{t:'swingdbg', …swing event diagnostics (shot, side, power, conf, speedDps, rise, face, emitDelayMs, rawShot, unsure, ts)}` —
  sent alongside every swing while pose streaming is on.
- `{t:'btn', id:'recenter'}` — the user tapped 重置方向 on the phone.
Host → phone:
- `{t:'mode', pose: true|false}` — start/stop pose streaming (the racket lab sends true on connect).
- existing `fb`, `state` (now also `tossUp`, `canServe`), `haptic`.

Sim (engine v2) additions:
- `sim.serveToss(i)` — toss without a swing (from `btn toss`); `RemoteAdapter` maps `btn toss` to it.
- swing → immediate `anim` swing start for the hitter (`anim.name='swing'`, phase advancing from the swing time), plus a
  `swingstart {by, shot, side}` event the host uses for the whoosh sound.
- Tuning keys for the forgiveness (`T_*` windows, serve windows) stay live-adjustable via `setTuning`.

## Ownership
| Area | Files | Agent |
|---|---|---|
| Phone side + racket lab | `cartoon/controller.html`, `cartoon/css/controller.css`, `cartoon/src/controller/*`, `cartoon/racket.html`, `cartoon/css/racket.css`, `cartoon/src/racketlab/*`, additive edits to `src/net/protocol.js` (sanitize the new messages), `tests/racket_*.mjs`, `tests/arcade_ctl*.mjs`, `docs/ARCADE_CONTROLLER.md` | **R-LAB** |
| Engine + game feel | `cartoon/src/engine/*`, `cartoon/src/input/remote.js`, `cartoon/src/main.js`, `cartoon/src/ui/*`, `cartoon/src/view/*` except `view/character/`, `cartoon/lab.html` + `cartoon/src/lab/*` (wiring only), `tests/engine_*.mjs`, `tests/switch_*.mjs` | **SW** |
