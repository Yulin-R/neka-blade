# Wanderer V13 compass silhouette

V13 is a small-scale readability correction to the V10 side-view design. In the live 1280×720 view, the two long copper scarf tails read as wings before the player can read the small compass clasp. The role mark was too dependent on zoomed detail.

V13 keeps the indigo hood, half-mask, short boots, and equipped weapon. It replaces the two long scarf points with one shorter mantle folded close behind the torso, then makes the forward shoulder/collar compass the strongest warm-to-cool accent: a 9×9 native-pixel copper-rimmed turquoise compass rose with a pale forward needle (about 10×10 pixels at runtime scale). The mark and eye slit face the same way. The cape clears the arm and legs, so the role accent stays visible during combat poses.

The concept image is a direction reference only. Its soft shading and uneven pixel scale are not used at runtime. `src/presentation/wanderer-pixels.js` contains the hand-drawn production pixels; Phaser still renders the character with its existing foot anchor, scale, animation timing, weapon geometry, physics, and hit rules.

![V13 pathfinder silhouette concept](wanderer-v13-compass-silhouette.png)

Prompt: [`wanderer-v13-compass-silhouette.prompt.txt`](wanderer-v13-compass-silhouette.prompt.txt).

The pixel regression checks the compact mantle bound, limited palette, eye direction, and compass-star color and tip at native coordinates. Formal 1280×720 browser screenshots and results are in [`evidence/wanderer-v13-runtime-20261218/`](../../evidence/wanderer-v13-runtime-20261218/). This establishes runtime legibility and action regression, not final human art approval.
