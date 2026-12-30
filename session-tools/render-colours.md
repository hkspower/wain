# Paint colour in the finished renders vs the card colour

Measured on the committed hero render of each car (`press/renders/<car>.png`): median colour of the pixels near the card hue. Hue in degrees, saturation and value 0-1. A highlight or trim can fool this, so only the cars marked Clean are firm results.

| Car | Card | Render | Hue card/render | Sat card/render | Value card/render | Result |
|---|---|---|---|---|---|---|
| Black Demon | #0b0a0d | #17161a | 260 / 249 | 0.23 / 0.14 | 0.05 / 0.1 | Renders a little lighter and greyer (#17161a vs #0b0a0d): studio reflections on black paint. Expected. |
| Zeta 300 GTR | #3b2a5a | #3a2c5f | 261 / 257 | 0.53 / 0.54 | 0.35 / 0.37 | Clean: matches |
| Efreet RX Kai | #6e5530 | #76572a | 36 / 35 | 0.56 / 0.64 | 0.43 / 0.46 | Clean: matches |
| Sahara V12 | #d8c9a0 | #7f5d26 | 44 / 37 | 0.26 / 0.7 | 0.85 / 0.5 | Measurement caught the gold trim, not the cream paint. Not usable. |
| Falcon 720 | #742d3a | #d34d6c | 349 / 346 | 0.61 / 0.64 | 0.45 / 0.83 | Measurement caught a bright highlight (value 0.83 vs 0.45). Not usable. |
| Storm S8 | #1f2933 | #212935 | 210 / 215 | 0.39 / 0.38 | 0.2 / 0.21 | Clean: matches |
| Bareed 30 Anniversary | #f2f2ee | #a6a6a8 | 60 / 240 | 0.02 / 0.01 | 0.95 / 0.66 | White card renders mid grey (#a6a6a8 vs #f2f2ee): the studio light does not reach the card white. A real shift. |
| Kaiju R | #4a68a8 | #47619d | 221 / 222 | 0.56 / 0.55 | 0.66 / 0.62 | Clean: matches |
| Efreet RX | #b06a52 | #b38751 | 15 / 33 | 0.53 / 0.55 | 0.69 / 0.7 | Hue reads 33 vs 15: probably trim picked up. Not confirmed. |
| Zeta 300 | #1f4a3f | | | | | Too few paint pixels in the frame (16). Not measured. |
| Gulf Coupe RS | #3f6b72 | | | | | Too few paint pixels in the frame (154). Not measured. |
| Salmiya Turbo GT | #96819e | #bc5bcc | 283 / 292 | 0.18 / 0.55 | 0.62 / 0.8 | Measurement caught a purple highlight. Not usable. |
| Hawally Sport 2T | #a88c4a | #a88735 | 42 / 43 | 0.56 / 0.68 | 0.66 / 0.66 | Clean: matches |
| Deera Sedan | #34495e | #303541 | 210 / 222 | 0.45 / 0.26 | 0.37 / 0.25 | Renders less saturated and darker (sat 0.26 vs 0.45, value 0.25 vs 0.37). Possible shift, not confirmed. |
| Jahra Pickup | #6e7f8d | #798997 | 207 / 208 | 0.22 / 0.2 | 0.55 / 0.59 | Clean: matches |
| Sharq Hatch | #6f8a6a | #9ee0a5 | 111 / 126 | 0.23 / 0.29 | 0.54 / 0.88 | Measurement caught a highlight (value 0.88 vs 0.54). Not usable. |
| Wain Special | #f2f4f7 | #a9aaac | 216 / 225 | 0.02 / 0.02 | 0.97 / 0.67 | White card renders mid grey (#a9aaac vs #f2f4f7). A real shift. |

Summary: 6 cars match within a few degrees of hue (Clean). 2 white cars render grey. Black Demon renders a little lighter. The rest need a cleaner method (a paint-only mask pass) to be sure.
