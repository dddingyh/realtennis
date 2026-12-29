// Tunable constants of the arcade simulation (all times in SIM seconds unless noted, lengths in metres).

// ---- timing -> direction (ARCADE.md 2.2). t = swingTime - idealContactTime.
export const T_FULL = 0.200;        // |t| >= T_FULL => full lateral aim (|dir| = 1)
export const T_MISS = 0.400;        // |t| beyond => whiff; between T_FULL and T_MISS = dragged wide, weak mishit
export const T_PERFECT = 0.050;
export const T_FULL_EARLY = 0.200, T_FULL_LATE = 0.140, T_MISS_LATE = 0.270;   // sided windows (a late swing is judged tighter)     // |t| <= this is labelled 'perfect'
export const REMOTE = { T_MISS: 0.435, T_MISS_LATE: 0.305, T_PERFECT: 0.060 };   // a little more forgiving (latency jitter)
export const AIM_X = 3.45;          // lateral target (m) at |dir| = 1 (sidelines are at 4.115)
export const AIM_WIDE = 3.4;        // extra metres of drag at |dir| = 1.7 (T_MISS)

// ---- movement
export const VMAX = 4.4;            // top running speed (m/s)
export const ACC = 8.5;                 // acceleration (m/s^2)
export const DEC = 11;              // braking
export const RUSH_VMAX = 5.8;       // sprint toward the net
export const WALK_SPEED = 3.4;      // between points
export const HUMAN_REACTION = 0.17; // auto-movement reaction after the opponent's contact (s)
export const SETUP_TIME = 0.10;     // wanted time standing still before contact
export const NET_Z = 2.6;           // net position distance from the net
export const NET_ARRIVE = 5.5;      // zone becomes 'net' when closer to the net than this
export const BASE_Z = 12.65;        // |z| of the baseline home position
export const BACK_Z = 13.7;         // defensive home depth
export const NET_LATERAL = 0.55;     // lateral speed factor at the net (covers less width)

// ---- contact geometry
export const IDEAL_LAT = { fh: 0.85, bh: 0.72 };
export const IDEAL_FWD = 1.30;
export const IDEAL_LAT_V = 0.80;
export const REACH = { fh: 1.32, bh: 1.18 };
export const LUNGE = 0.30;
export const REACH_Y = 2.35;
// professional style: pace / quality factor for a mere wrist flick (form 0) and for a complete swing (form 1)
export const FORM_V = [0.62, 1.08], FORM_Q = [0.6, 1.12], FORM_SPIN = [0.6, 1.15];
export const SMASH_HIT_Y = 3.25, SMASH_REACH = 0.9;      // highest ball a jump-smash meets; how far beyond normal reach it still gets it
export const SMASH_NOW_R = 1.5, SMASH_EARLY = 1.1;       // an overhead swing hits at the first moment the ball is inside this horizontal radius below SMASH_HIT_Y; how early such a swing may come (s)
export const SMASH_Y = 3.2;

// ---- phases (s)
export const TIMING = { prep: 1.25, pointOver: 1.7, changeover: 2.6, matchOver: 4, serveRetry: 0.8 };

// ---- stamina
export const STAMINA = { rush: 0.4, drain: 0.26, jog: 0.006, rest: 0.010, between: 0.35 };

// ---- serve
export const SERVE = {
  raise: 0.25,                      // swing 1 -> release of the ball (s)
  releaseY: 2.0, apexY: 3.75,       // release height / apex height of the toss
  tossQuiet: 0.28,                  // phone: movements this soon after the release still belong to the toss
  catchAfter: 1.0,                  // no hit this long after the apex => toss is caught (re-toss, no fault)
  catchY: 0.45,                     // ...or when the ball falls below this height (it lands ~0.79 s after the apex)
  tSlow: 0.45,                      // serve timing error (s) of the slowest / least placed serve (still mostly in)
  contactBack: 0.12,
  contactY: 3.0,                     // ideal contact height (after the apex on the way down; reachable with the jump)
  releaseFwd: 0.35,                 // toss hand / release point in front of the feet
  contactFwd: 0.45,                 // ball in front of the feet-at-contact (0.35..0.55)
  contactLat: 0.17,                 // toward the racket-arm side (0.10..0.25)
  jumpLead: 0.16, jumpY: 0.24,      // take-off this long before the ideal contact; jump height at contact
  stepIn: 0.42, stepTime: 0.40,     // forward step into the court during the jump
};

// ---- timing -> lateral target curve: x = AIM_X * (1 - (1 - |dir|)^AIM_CURVE); a moderate timing offset already
// opens the court (so a human with ~45 ms timing error can still place the ball), the last bit toward the line is costly.
export const AIM_CURVE = 1.7;
export function aimToX(aim) {
  const a = Math.abs(aim), s = aim < 0 ? -1 : 1;
  return a <= 1 ? s * AIM_X * (1 - Math.pow(1 - a, AIM_CURVE)) : s * (AIM_X + (a - 1) * AIM_WIDE / 0.7);
}
export function xToAim(x) {
  const a = Math.min(1, Math.abs(x) / AIM_X), s = x < 0 ? -1 : 1;
  return s * (1 - Math.pow(1 - a, 1 / AIM_CURVE));
}
export const RUSH_ACC = 12.5;          // acceleration while sprinting to the net
export const NET_PRESSURE = 1.0;     // extra scatter factor (x(1+this)) for passing shots against a fully set net player
export const PRESSURE_REACT = 0.6;  // s of extra (or fewer) reaction time for a ball with pressure 1 (0 = average ball at 0.35)
export const PRESSURE_Q = 0.5;         // quality loss for a reply to a maximum-pressure ball
export const PRESSURE_NET = 9.5;       // multiplier of both pressure effects when the hitter is following the ball to the net

// ---- how far behind the hip line a ball can still be struck (fwd < 0 = behind the body)
export const FWD_CLEAN = -0.7;     // cleanly struck down to here
export const FWD_WHIFF = -2.6;     // between CLEAN and WHIFF = weak frame shot (mishit 'frame'); beyond = whiff reason 'late'

// =================================================================== ENGINE v2 additions (docs/ENGINE2.md section 7)
// Every tunable lives in one flat object (see DEFAULTS); each sim owns a copy (sim.K) that setTuning() mutates live.
// -- flight physics (flight.js)
export const LIFT_GAIN = 1.8, KICK_GAIN = 1.6, SKID_GAIN = 1.4, SIDE_KICK = 0.1;      // SIDE_KICK 0.5 made the ball jump back across its own line
export const SIDE_SCALE = 0.4, SPIN_SCALE = 1.0, BALL_SPEED_SCALE = 1.04;
// -- contact point -> face yaw psi (deg; + = pulled across the body): psi = G_T*clamp(-t/T_FULL) + G_F*(fwd-FWD_IDEAL) + G_L*(lat-LAT_IDEAL)
export const G_T = 9, G_F = 2, G_L = 2.0, G_C = 0.9, PSI_MAX = 55;
export const PSI_REF_DIST = 20, PSI_DIST_EXP = 0.2;                  // timing gain grows for short targets (volleys)
export const PSI_CURVE = 0.8;             // psi_t = G_T * (a|x| + (1-a)x^2), x = -t/T_FULL (a = 1 -> linear, as in the spec)
export const PSI_T_CLAMP = 1.7;
// -- sidespin: sideRpm = S_type * (k0 + k1 * |psi| / 30deg) (rpm, signed by stroke/hand in arcade.js)
export const SIDE_RPM = { topspin: 1500, flat: 500, slice: 1500, lob: 800, volley: 600, smash: 350 };
export const SIDE_K0 = 0.6, SIDE_K1 = 0.55;
// -- errors / quality
export const SCATTER = 0.22;                // global scale of the landing scatter
export const DIR_CHANGE_K = 1.3;            // scatter multiplier = 1 + K * (angle/45deg)^0.8 * clamp(vIn/30, .4, 1.3)
export const SPIN_IN_K = 0.5;               // quality loss from heavy incoming topspin kick above the shoulder
// -- movement
export const JERK = 110;                    // m/s^3 (acceleration slew)
export const REACT = HUMAN_REACTION;        // alias (live: sim.K.HUMAN_REACTION is used)
export const SETTLE = 0.18;                 // wanted time standing still before contact (alias of SETUP_TIME)
export const AGGRESSION = 0.5;              // 0 = drop back / safe, 1 = step in and take it on the rise

// -- side choice / intercept
export const FH_PREF = 0.30, RUN_AROUND = 1.2, RUN_SPARE = -0.04;   // forehand tie-break (m), run-around window (m), required spare time (s)
export const Z_BACK = 13.7, Z_FRONT = 11.0, MARGIN_MIN = 0.12;       // preferred contact depth for aggression 0 / 1, min comfortable margin (s)
export const PACE_PEN_FH = 0.014, PACE_PEN_BH = 0.011;               // quality loss per m/s of incoming speed above 22 (bh steadier)
export const FH_POWER = 1.04, BH_POWER = 0.97, TX_MAX = 7.5;

export const VOLLEY_SCATTER = 4.0;                                    // volleys keep their risk when the global scatter is low
export const RECOVER_SPEED = 0.75;                                     // recovery run speed (share of VMAX)
export const BACKRUN = 0.62;                                         // speed factor when running straight away from the net (lobs!)
export const LOCK_TIME = 0.45;                                       // side is locked this long before contact

export const TAU_V = 0.09, BRAKE_K = 0.7;                           // velocity-tracking time constant (s), braking-profile deceleration fraction
export const REPLY_W = 3.9, BISECT_GAIN = 1.0;                      // half width of the reply fan for the recovery bisector

// =================================================================== control pass (docs/CONTROL.md): phone rhythm, aim assist, desperate saves
// -- rhythm: a person swings at the ball he SEES (display delay, "the ball is beside me now"), which is systematically later than the
//    engine's ideal moment. Each phone player has a learned offset biasMs (real ms); timing is judged around it.
export const BIAS0 = 170, BIAS_MIN = -60, BIAS_MAX = 380;           // starting guess and limits (real ms)
export const BACK_T = 0.16, BACK_POWER = 0.6, BACK_WAIT = 0.14, PREP_WAIT = 0.20;      // a weak swing earlier than BACK_T (sim s) is probably a backswing: wait this much longer (sim s) for the real one
export const AIM_SWING_X = 3.3;                                     // swing-direction control: lateral target (m) of a full left / right swing
// -- a skidding slice stays low: replies lose quality and pace (deg. 1 = full backspin, ankle-high ball)
export const SLICE_IN_Q = 0.52, SLICE_IN_V = 0.22;
export const BIAS_ADAPT = 1;                                        // 0 = never learn, 1 = normal
export const T_FULL_PHONE = 0.165;                                  // sim s: full aim, same on the early and the late side
// -- aim assist (humans only): the timing picks left / middle / right; the target is softly kept inside the lines
export const AIM_ASSIST = 0.9, AIM_LIMIT = 3.45, AIM_GAIN = 1.25;
// -- contact slow-down: once the phone has announced a swing, time slows while the ball is beside the body until the swing data arrives
export const HOLD_RATE = 0.3, HOLD_MAX = 0.17, HOLD_FWD = 0.75;     // speed factor, max real s per ball, starts when the ball is this far in front (m)
// -- desperate save: a ball that is barely reachable (or hit very badly) comes back as a slow, short, high ball instead of an error
export const SAVE_REACH = 0.65, SAVE_Q = 0.28, SAVE_DASH = 1.1;      // extra reach (m), quality below which a stroke becomes a save, last-moment sprint
export const SAVE_EL = [15, 30];                                     // launch angle (deg) of the best / worst blocked ball
export const FLOAT_Y = 2.9, FLOAT_V = 16;                            // a ball that rises higher and travels slower than this (m, m/s) is attacked by running up to it
export const HIT_Y = [0.8, 1.25];                                   // comfortable contact heights of ground strokes (m)
export const BOUNCE = 1;                                             // factor on the vertical restitution of the court (how high the ball comes up)
export const SERVE_V = [104, 160], SERVE_REACT = 0, SERVE_WEAK = 0, SERVE_RISK = 0;    // km/h of a flat first serve at power 0 / 1; extra reaction time (s) against a perfect hard serve; slower serves than this are attacked; how much a hard but mistimed serve strays
export const VOLLEY_WINDOW = 1, IDEAL_FWD_V = 0;                     // timing window of volleys against ground strokes; own stand distance for volleys (0 = as IDEAL_FWD)
export const AI_SLICE = 1;                                           // how often the computer opponent slices
export const PLAY_OUT = 0;                                           // 1: balls that will land out are run for and may be struck like any other, the call comes when they land
export const AI_PACE = 1, CLEAN_PACE = 0;                             // pace of the opponent's strokes; extra pace of a firm, clean stroke of the player
export const REWIND = 0, REWIND_FWD = 0.95;                         // the stroke of a phone is known up to this long (s) after it really happened: the ball is hit where it was then, at most until it is this far in front (m), and flies on from there
export const AIM_MAX = 1;                                            // how far beyond "all the way to the side" a swing may point (first person: a little, that ball is wide)
export const DOMINANCE = 0;                                          // how much good strokes of the player wear the computer opponent down: time, quality and length of his replies, growing from stroke to stroke
export const SERVE_SWING = 0;                                        // 1: a mistimed serve of the player flies long (early) or into the net (late), extreme directions miss the box
export const AI_SERVE = 1;                                           // speed of the computer opponent's serves
export const SERVE_PACE = 1, AI_STEADY = 1;                           // speed of serves; timing noise of the computer opponent
export const SAVE_Z = [9.2, 6.6];                                    // depth (m from the net) of the best / worst blocked ball
export const VOLLEY_FIRST = 0;                                       // 1 = a player at the net takes every ball he can reach out of the air, instead of letting it bounce
export const VOLLEY_PACE = 1;                                        // pace of volleys (firm ones profit most)
export const SAVE_STAGGER = 1.1;                                   // s off balance after the worst save (cannot recover yet): the open court is the price
export const CHANCE_PACE = 0.12;                                    // extra pace when a weak ball is attacked with a firm swing
// -- risk for humans: the assist keeps ordinary balls in, but hitting very hard while not set up is a gamble
export const RISK_POWER = 0.72, HUMAN_TRUNC = 1.7, RISK_P = 0.6;                     // over-hit chance at full power with a bad contact

export const DEFAULTS = {};
for (const k of ['LIFT_GAIN', 'KICK_GAIN', 'SKID_GAIN', 'SIDE_KICK', 'SIDE_SCALE', 'SPIN_SCALE', 'BALL_SPEED_SCALE']) {
  const camel = k.toLowerCase().replace(/_([a-z])/g, (m, c) => c.toUpperCase());
  DEFAULTS[camel] = { LIFT_GAIN, KICK_GAIN, SKID_GAIN, SIDE_KICK, SIDE_SCALE, SPIN_SCALE, BALL_SPEED_SCALE }[k];
}
Object.assign(DEFAULTS, { timeScale: 0.8 });

/** Names accepted by setTuning in addition to the exported constants of this module (camelCase physics gains + timeScale). */
export function makeK(overrides = {}) {
  const K = {};
  for (const [k, v] of Object.entries(MODULE)) K[k] = (v && typeof v === 'object') ? { ...v } : v;
  Object.assign(K, DEFAULTS);
  K.SETUP_TIME = SETTLE;
  applyTuning(K, overrides);
  return K;
}
/**
 * Real gravity. timeScale 0.8 shows the whole match in slow motion, which also makes every ball float (gravity looks like 0.64 g). These settings keep the
 * same rhythm for the player but at true speed: the clock runs at 1, strokes and legs are slower instead, reaction and timing windows keep their real length.
 * Use: new ArcadeSim({ timeScale: 1, tuning: realPace(0.8) }).
 */
export function realPace(p = 0.8) {
  const o = { PACE: p, ballSpeedScale: BALL_SPEED_SCALE * (0.30 + 0.70 * p) }, len = (k) => { o[k] = MODULE[k] / p; };
  for (const k of ['VMAX', 'RUSH_VMAX', 'WALK_SPEED']) o[k] = MODULE[k] * (0.20 + 0.80 * p); for (const k of ['ACC', 'DEC', 'RUSH_ACC']) o[k] = MODULE[k] * p * p * 1.25; o.JERK = JERK * p * p;
  for (const k of ['HUMAN_REACTION', 'SETTLE', 'T_FULL', 'T_FULL_EARLY', 'T_FULL_LATE', 'T_MISS', 'T_MISS_LATE', 'T_PERFECT', 'T_FULL_PHONE', 'LOCK_TIME', 'BACK_T', 'BACK_WAIT', 'PREP_WAIT', 'PRESSURE_REACT', 'SAVE_STAGGER', 'SMASH_EARLY']) len(k);
  return o;
}
/** Competitive rallies: faster ball, legs that get there, desperate saves instead of balls nobody can reach, volleys at the net. On top of realPace. */
export const RALLY = {
  ballSpeedScale: 1.10, SERVE_PACE: 0.94, VMAX: 4.8, ACC: 9, DEC: 13, JERK: 110, RUSH_VMAX: 6.2, RUSH_ACC: 13, RECOVER_SPEED: 0.85, BACKRUN: 0.70, NET_LATERAL: 0.75,
  HUMAN_REACTION: 0.13, PRESSURE_REACT: 0.15,      // was 0.75 s of standing still after a good shot of the opponent: most "impossible" balls were this
  REACH: { fh: 1.40, bh: 1.28 }, LUNGE: 0.45, SAVE_REACH: 1.05, SAVE_DASH: 1.5, SAVE_Z: [10.2, 7.8], VOLLEY_FIRST: 1, VOLLEY_PACE: 1.12, VOLLEY_SCATTER: 2.3, VOLLEY_WINDOW: 0.7, IDEAL_FWD_V: 1.0, AI_STEADY: 0.95,
  // the ball comes up to the hip: more bounce and spin, the player stands a little further back, the opponent slices less (his skidding slices were most of the ankle-high balls)
  // flight and bounce as measured: no extra lift, kick or skid (the arcade gains 1.8 / 1.6 / 1.4 made the ball dive and jump). Balls pass the net by a metre instead of floating over it.
  liftGain: 1, kickGain: 1, skidGain: 1, sideKick: 0, BOUNCE: 1, spinScale: 1, HIT_Y: [1.05, 1.45], Z_BACK: 14.6, Z_FRONT: 12.8, BASE_Z: 13.2, AGGRESSION: 0.25, AI_SLICE: 0.4,
  // serves of the player: soft ones are attacked, hard ones near a line are hardly returned, hard and mistimed ones miss
  SERVE_V: [82, 180], SERVE_WEAK: 112, SERVE_REACT: 0.30, SERVE_RISK: 1.5, SERVE_SWING: 1, DOMINANCE: 0.6, AIM_SWING_X: 3.65, AIM_MAX: 1.16,
};
/** Merge `t` into K (nested objects are merged one level deep). Unknown keys are accepted (the lab may add its own). */
export function applyTuning(K, t) {
  for (const [k, v] of Object.entries(t || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && K[k] && typeof K[k] === 'object') Object.assign(K[k], v);
    else K[k] = v;
    if (k === 'T_MISS') K.REMOTE.T_MISS = v + 0.035;
    if (k === 'T_MISS_LATE') K.REMOTE.T_MISS_LATE = v + 0.035;
    if (k === 'T_PERFECT') K.REMOTE.T_PERFECT = v + 0.010;
    if (k === 'SETTLE') K.SETUP_TIME = v;
    if (k === 'REACT') K.HUMAN_REACTION = v;
    if (k === 'SETUP_TIME') K.SETTLE = v;
    if (k === 'HUMAN_REACTION') K.REACT = v;
  }
  return K;
}
import * as MODULE_NS from './tuning.js';
const { makeK: _a, applyTuning: _b, DEFAULTS: _c, ...MODULE } = MODULE_NS;
/**
 * Rhythm of the rallies by difficulty, on top of RALLY. Measured on recreational players: 0.70 strokes/s on hard courts, 0.59 on clay, that is 1.4 to 1.7 s from racket to racket;
 * professionals about 1.2 s. Easy levels play at the rhythm of a club, only the hard ones become fast. Hard serves of the player stay hard at every level.
 */
export function tempo(level = 0.35) {
  const l = Math.max(0, Math.min(1, level)), s = 0.735 + 0.37 * l, u = (l - 0.15) / 0.75;      // u: 0 at the easiest, 1 at the hardest level
  return { ballSpeedScale: s, SERVE_PACE: (0.90 + 0.134 * u) / s, AI_PACE: 1.15 - 0.08 * u, CLEAN_PACE: 0.14, AI_SLICE: 0.22 + 0.18 * u, AI_SERVE: 0.80 + 0.20 * u, HIT_Y: [0.85 + 0.15 * u, 1.10 + 0.25 * u], Z_BACK: 15.2 - 0.6 * u, Z_FRONT: 13.2 - 0.4 * u, AI_STEADY: 1.22 - 0.06 * u, SERVE_REACT: 0.42 - 0.12 * u, SERVE_WEAK: 100 + 12 * u };
}
