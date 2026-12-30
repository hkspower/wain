# Paint colour in the renders vs the card colour (paint-only mask pass)

Median colour of the pixels covered by the paint mask (paint material only, trim and glass excluded), in the studio hero render at 960x540. Hue shift is in degrees. Brightness ratio is rendered luminance over card luminance (display values). Flag: hue shift over 8 degrees, or ratio outside 0.6 to 1.6.

| Car | Card | Rendered | Hue shift | Sat card / render | Brightness ratio | Flag |
|---|---|---|---|---|---|---|
| Black Demon | #0b0a0d | #19181c | -5.0 | 0.23 / 0.14 | 2.35 | brightness |
| Zeta 300 GTR | #3b2a5a | #3d3260 | -6.9 | 0.53 / 0.48 | 1.13 | ok |
| Efreet RX Kai | #6e5530 | #352915 | +1.7 | 0.56 / 0.6 | 0.48 | brightness |
| Sahara V12 | #d8c9a0 | #93a581 | +46.1 | 0.26 / 0.22 | 0.79 | hue |
| Falcon 720 | #742d3a | #cb7582 | +1.9 | 0.61 / 0.42 | 2.23 | brightness |
| Storm S8 | #1f2933 | #222b33 | -1.8 | 0.39 / 0.33 | 1.05 | ok |
| Bareed 30 Anniversary | #f2f2ee | #f6f2f1 | -48.0 | 0.02 / 0.02 | 1.0 | ok |
| Kaiju R | #4a68a8 | #4665a0 | -1.5 | 0.56 / 0.56 | 0.97 | ok |
| Efreet RX | #b06a52 | #ae755c | +3.0 | 0.53 / 0.47 | 1.07 | ok |
| Zeta 300 | #1f4a3f | #366257 | +0.3 | 0.58 / 0.45 | 1.37 | ok |
| Gulf Coupe RS | #3f6b72 | #527d82 | -2.0 | 0.45 / 0.37 | 1.18 | ok |
| Salmiya Turbo GT | #96819e | #9d8ba1 | +5.6 | 0.18 / 0.14 | 1.07 | ok |
| Hawally Sport 2T | #a88c4a | #564822 | +1.7 | 0.56 / 0.6 | 0.51 | brightness |
| Deera Sedan | #34495e | #364458 | +5.3 | 0.45 / 0.39 | 0.95 | ok |
| Jahra Pickup | #6e7f8d | #b9c8d0 | -6.2 | 0.22 / 0.11 | 1.59 | ok |
| Sharq Hatch | #6f8a6a | #809479 | -6.2 | 0.23 / 0.18 | 1.09 | ok |
| Wain Special | #f2f4f7 | #f0f0f0 | +144.0 | 0.02 / 0.0 | 0.98 | ok |

Flagged: Black Demon (brightness); Efreet RX Kai (brightness); Sahara V12 (hue); Falcon 720 (brightness); Hawally Sport 2T (brightness).

Neutral cards (saturation under 0.12) are judged on brightness only, because hue means nothing for grey.
