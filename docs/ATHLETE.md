# Realistic look (docs/ATHLETE.md)

Replaces the cartoon look of docs/TOON.md. The engine and the phone control are unchanged; only `cartoon/src/view/real/` is new.

| file | what |
|---|---|
| `view/real/athlete.js` | six athletes: real human meshes, 57+ bones, PBR skin / cloth / hair, hands that grip the racket, springy ponytail |
| `view/real/moves.js` | body motion for every stroke (key poses, kinetic chain: hips, shoulders, then arm), drives the skeleton through IK |
| `view/real/stadium.js` | centre court: hard, clay, grass; day and floodlit night; about 7000 spectators as sprites baked from the athletes |
| `view/real/sky.js` | sky dome and image-based light |
| `cartoon/dev_athlete.html` | preview: `?mode=looks`, `?mode=sheet&stroke=fh_topspin&ph=0.2,0.5,1` |

Rules: writing inside the 3D scene is Latin only; tournament, sponsors and player names are invented.

Licence: the human base mesh, body shapes and rig come from MakeHuman and are CC0 1.0 (public domain). Kit, hair, skin paint, racket, stadium and motion are made in this project. Rebuild steps: `tools/athletes/README.md`.
