> Superseded by docs/ATHLETE.md: the cartoon look was replaced. Kept for the notes on ball spin display and serve.

# 3D-cartoon view (`cartoon/src/view/toon/`)

Seaside garden club in a soft 3D-animation style: no outlines, wrapped light, warm shade, rim light. Original design, all procedural.

| File | What |
|---|---|
| `moves.js` | Body motion, no three.js. Key poses per stroke (`STROKE_KEYS`): shoulders, pelvis, knees, weight, racket hand, racket axis, other hand. Contact is at phase 0.5: there the sweet spot is put exactly on the ball. Two-handed backhand, one-handed slice, volley, overhead, serve (toss - trophy - hit), footwork from the engine's gait. |
| `hero.js` | The player: bending limb tubes, twisting trunk, head, 7 hair styles, clothes, racket, swing trail. `createCharacter(look)`; looks in `DEFAULT_LOOKS`. |
| `garden.js` | Court (hard / clay / grass), net, stands with spectators, trees, sea, scoreboard. Same interface as the old `Venue`. |
| `ball3d.js` | Felt ball with seam turning about its real spin axis (slowed so the eye can follow); arrows and trail: orange = topspin, blue = backspin / slice, white = flat. |
| `mats.js`, `portraits.js` | Material, menu pictures. |

`cartoon/dev_hero.html?mode=sheet&stroke=fh_topspin&view=side` shows a stroke as a strip (`bh_topspin`, `fh_slice`, `bh_slice`, `fh_smash`, `serve`), `?mode=looks` all players.

Engine and view stay separate: another art style only needs these files.

## Play changes made together with it
- Serve = two movements. The toss (lift, any swing or tap) never hits; the hit is a second movement at least 0.28 s after the release. Toss apex 3.75 m, contact 3.0 m on the way down.
- A ball overhead is smashed: the swing waits until the ball has dropped to racket height; high bounces of lobs count too.
- Styles: casual (any swing) and pro (`strokeForm`: take-back, racket head drop, path -> pace, spin, quality, with a tip on the phone).
Tests: `tests/serve_smash.test.mjs`.
