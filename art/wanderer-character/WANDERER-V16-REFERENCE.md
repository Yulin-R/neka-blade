# Wanderer V16 integrated survey pack

The V15 shoulder pennant stayed visually detached from the hood and read as a loose ribbon in normal gameplay. V16 replaces it with a compact, back-mounted map case whose frame, folded chart panel, copper straps, and mint route mark form one carried object.

The generated triptych below is an original design study. The center concept supplied the rigid case-and-map silhouette; its oversized details were simplified for the 72×72 Phaser pixel source. The production drawing stays within the existing palette and uses the existing body pose offsets so the pack follows the torso behind the arms and weapons.

![Three original survey-pack silhouette concepts](wanderer-v16-surveyor-silhouette-study.png)

The production implementation is in `src/presentation/wanderer-pixels.js`. The body foot anchor, player scale, weapon geometry, action timing, collision, hit areas, and combat rules remain unchanged. The formal 1280×720 canvas views and a 5× nearest-neighbor character crop are in `evidence/wanderer-v16-runtime-20261218/`. This reference does not count as final art approval or complete animation-asset acceptance.

Prompt: [`wanderer-v16-surveyor-silhouette-study.prompt.txt`](wanderer-v16-surveyor-silhouette-study.prompt.txt).
