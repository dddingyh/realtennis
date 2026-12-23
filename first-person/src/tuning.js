// Every number of the first-person feel in one place. Nothing here touches the broadcast version. Lengths in metres, angles in degrees, times in real seconds.
export const FP = {
  ahead: 0.48, aheadUp: -0.18,               // the eye sits this far in front of the feet during rallies (brings the contact closer) / for serves and overheads
  inView: 31,                                // the hand never leaves the picture by more than this angle
  hitTurn: 24,                               // racket at the contact: beside the body, turned this far forward
  eye: 1.66, fov: 60, fovFar: 53,            // eye height; field of view near the ball / while the ball is far away
  scale: 1.28,                               // racket size on screen (1 = real size)
  turnView: 0.24, turnMax: 100,              // how much the view turns with the body; largest shown body turn
  pivot: [0.12, -0.42, -0.02],               // shoulder seen from the eye (x toward the racket arm)
  armFront: 0.60, armSide: 0.62,             // hand distance from the shoulder: in front of the body / beside it
  lift: 0.17,                                // how far the hand rises when the racket points up
  smooth: 0.016, catchUp: 0.030,             // s: smoothing of the live racket; closing the gap after the hit
  wait: 0.28, waitTurn: 42,                  // a stroke that is ahead of the ball waits this long before the contact, this far behind it
  meet: 0.10, leave: 0.13,                   // s: the strings are led onto the ball before / released after the contact
  gazeX: 0.86, gazeUp: 64, gazeDown: 40,     // how completely the eyes follow the ball
};
