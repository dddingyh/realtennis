// Every number of the first-person feel in one place. Nothing here touches the broadcast version. Lengths in metres, angles in degrees, times in real seconds.
export const FP = {
  pace: 0.8,                                 // rhythm of the match; gravity is always real (engine/tuning.js realPace)
  // ---- eyes: turned to the side where the ball is played, slowly and without shaking
  eye: 1.68, fov: 54, fovNear: 14, fovNet: 16, rest: 8,               // height; field of view while the ball is with the opponent (he has to be seen!), how much it opens for the own stroke, and at the net; and how far the calm view is tilted down (keeps the hitting zone in the picture)
  ahead: 0.16, aheadUp: -0.12,               // the eye sits this far in front of the feet during rallies / for serves and overheads
  gaze: 0.72, gazeMax: 32,                   // share of the ball's direction the head turns to, and its limit
  toContact: 0.55,                           // how much the eyes already look at the place where the ball will be hit
  turn: 40, turnAuto: 0.40,                  // the view turns with the body: angle at a complete take-back; share that an incoming ball brings by itself
  through: 7,                                // and this far to the other side with the follow-through
  gazeUp: 58, gazeDown: 30,                  // looks up for serves and overheads, hardly down
  headTime: 0.23,                            // s: the head follows this slowly
  footTime: 0.09,                            // s: smoothing of the player's own running
  // ---- racket and arms
  scale: 1.20,                               // racket size (1 = real size)
  drop: 0.13, behind: 0.04,                  // the shoulders sit this much lower / further back than anatomy says, so that the arms fill the picture
};
