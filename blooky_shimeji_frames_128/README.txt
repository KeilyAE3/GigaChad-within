Blooky Shimeji sprite-sheet split

- Grid: 8 columns x 9 rows
- Frame size: 128 x 128 px
- Extracted non-empty frames: 38
- Every output PNG stays 128x128 with transparency preserved.

Why not crop tightly?
Tight-cropping each pose changes its coordinate origin and can make the character jump during animation. Use these full-size frames unless your runtime also supports per-frame pivot/offset metadata.

Filename format: blooky_rRR_cCC.png (zero-based source grid row and column).
