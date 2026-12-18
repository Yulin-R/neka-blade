# Wanderer character direction v10

V10 is a player-readability redesign of the Wanderer, prompted by review of the live camp and combat views. The earlier blue hood, open steel helmet, and narrow gold scarf did not give the small side-view character a distinct outline.

The new identity uses three large, repeatable shapes: an indigo hood with swept-back split points, a short copper-orange mantle with two broad tails, and a turquoise compass clasp. A small ivory half-mask with one mint eye slit, one bronze shoulder plate, a single waist pouch, and short wrapped boots support the pathfinder role without adding fine surface detail.

The IGA image below is a nine-pose concept study. It helped settle the silhouette and color placement, but its gradients, inconsistent pixel scale, and pose-to-pose geometry make it unsuitable as a production sprite sheet. The live character remains hand-authored with hard-edge pixels in `src/presentation/wanderer-pixels.js` and rendered through Phaser Graphics.

At native side-view size, the character body occupies 36×48 pixels and uses 13 flat colors. The existing 1.10 presentation scale produces an approximately 40×53-pixel silhouette while keeping the feet on the same anchor. Weapon geometry, action timing, collision, movement, and combat rules are unchanged.

![V10 nine-pose character concept](wanderer-v10-readable-redesign.png)

Prompt: [`wanderer-v10-readable-redesign.prompt.txt`](wanderer-v10-readable-redesign.prompt.txt). Runtime screenshot and animation acceptance: [`evidence/wanderer-v10-runtime-final-20261218/`](../../evidence/wanderer-v10-runtime-final-20261218/).
