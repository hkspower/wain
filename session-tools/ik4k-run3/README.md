# The rig at 4K

Six 3840x2160 frames of the zeta-300-gtr, rendered by tools/shots/ik4k.mjs through the game's own 4K pin at the ultra tier, served by the dev server. 
Every number is read off the engine at the frame of the exposure — the picture is evidence, the caption is the measurement.

| frame | what the rig is doing | measured |
|---|---|---|
| [lock](lock.jpg) | full lock at 15 km/h, both fronts from ahead | fronts -0.52 / -0.366 rad; roll 0°, pitch 0°; hubs off road 0.0/0.0/0.0/0.0 mm; wing 0 rad; car in the lane at lat 1.75, camera at lat 4.96 of ±7; 14 km/h, -0.01 m/s² lateral, buffer 3840x2160 |
| [sweep](sweep.jpg) | Ras Al-Ard at 120 km/h, wheel straight | fronts 0 / 0 rad; roll -1.22°, pitch 1.1°; hubs off road 0.0/0.0/0.0/0.0 mm; wing -0.022 rad; rival storm-s8 roll -1.12°, hubs 0.0/0.0/0.0/0.0 mm, fronts 0.163 / 0.186, wing -0.022; car in the lane at lat 1.7577623324670146, camera at lat 8.5 of ±7 (lanes mirrored); 119 km/h, 5.61 m/s² lateral, buffer 3840x2160 |

The .png files are the lossless frames (kept out of git); the .jpg copies are what the repository tracks, and each frame's .json is the state it was read from.
