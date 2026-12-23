// Every number of the first-person feel in one place. Nothing here touches the broadcast version. Lengths in metres, angles in degrees, times in real seconds.
export const FP = {
  pace: 0.8,                                 // rhythm of the match; gravity is always real (engine/tuning.js realPace)
  // ---- eyes: calm, the ball comes at you, not the camera at the ball
  eye: 1.68, fov: 66, rest: 9,                // height, field of view, and how far the calm view is tilted down (keeps the hitting zone in the picture)
  ahead: 0.30, aheadUp: -0.12, toBall: 0.25, hitX: 0.56, hitZ: 1.18,               // the eye sits this far in front of the feet during rallies / for serves and overheads; leans this far to the side of the stroke, and meets the ball this far beside / in front of the eye
  gazeX: 0.50, gazeMax: 21,                  // share of the ball's direction the head turns to, and its limit
  gazeUp: 58, gazeDown: 24,                  // looks up for serves and overheads, hardly down
  headTime: 0.24,                            // s: the head follows this slowly
  footTime: 0.10,                            // s: smoothing of the player's own running
  // ---- racket and arms
  scale: 1.20,                               // racket size (1 = real size)
  drop: 0.13, behind: 0.04,                  // the shoulders sit this much lower / further back than anatomy says, so that the arms fill the picture
  takeBack: 72,                              // own racket turned this far to the side = complete take-back
  autoBack: 0.55,                            // share of the take-back that happens by itself when the ball comes
  lead: 0.08,                                // how much of the player's own racket direction stays visible during the take-back
};
