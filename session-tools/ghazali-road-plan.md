# Ghazali Road (طريق الغزالي): plan and layout for a second road

Status: plan only. No game code has changed.

## 1. What the road is, and what is not known

What the sources give (all about junctions, none about the road's own length or route):

- The 6th Ring Road's partial interchange with Al-Ghazali Road opened in May 2021. It has an 800 m ring-road section and a lower Al-Ghazali section of 1,017 m, with three exits for traffic coming from Al-Ghazali: toward Jleeb Al-Shuyoukh, the 5th and 6th Rings, and Al-Jahra. ([KUNA, 15 May 2021](https://www.kuna.net.kw/ArticleDetails.aspx?id=2977673&language=en))
- The 5th Ring Road's intersection with Al-Ghazali includes an upper bridge of 120 m and a 1,500 m service road parallel to the 5th Ring. ([Times Kuwait](https://timeskuwait.com/fifth-ring-road-intersections-with-al-ghazali-muhammad-bin-qasim-set-to-open/))
- Jahra Road is being upgraded to an expressway (142 km programme), with a phase from Ghazali Road to Airport Road and an Al-Ghazali interchange. ([METenders](https://metenders.com/project_cms/project/jahra-road-upgrade-project))

Not found: the road's total length, its exact centreline, its lane count, its speed limit, its landmarks. Wikipedia, OpenStreetMap and Overpass are blocked from this environment, so no coordinates can be fetched. The same limit applied to the Second Ring Road, and `track.ts` already says how it was handled: the centreline is reconstructed from the published sequence of interchanges and proportions, not traced from survey data.

So the first deliverable is a spec you can check, not a map I pretend to know. Things only you (or a source you send) can settle are in section 5.

## 2. How the game builds its one road today

- `src/game/track.ts` defines one closed lap by module-level constants: `CONTROL_POINTS` (a Catmull-Rom through 15 points), `LAP_LENGTH`, `COAST_END_M`, `STATIONS`, `PAINT_SHOPS`, `FORECOURT`, `TUNNEL_BOX`, `LAPS`, `LANES` (four lanes of 3.5 m) and `ROAD_HALF_WIDTH`.
- 23 files reference these constants (world, engine, markings, rivals, map, tests, tools).
- `world.ts` is 8,800 lines and places most things by absolute distance along the lap (stations at 3,900 m and 6,900 m, the Liberation Tower at 7,000 m, and so on). It draws from one shared random stream in build order, so adding or removing one draw moves every object built after it (`tests/asphalt.mjs` is written around this).
- The first third of the Gulf Road lap is coastal (sea on one side). The Ghazali Road is an inland expressway, so its scenery set is different: no sea wall, flyovers at the ring-road junctions, a wide median.

Conclusion: a second road is not a new data file. The track has to become a road definition that can be chosen, and the world builder has to read from it.

## 3. Proposed approach, in stages

Each stage ends with every existing test passing and the Gulf Road unchanged.

**Stage 0: spec (this document, then your answers).** Fix the route, lane count, length and landmarks.

**Stage 1: make the road a choice, change nothing visible.** Turn the track constants into a `RoadDef` (control points, lane layout, stations, tunnels, scenery set). `GULF_ROAD` is the first definition. Prove it by comparing the built world before and after: same vertex counts, same random-stream positions, same lap length (`LAP_LENGTH`), same test results. This is the largest and riskiest stage.

**Stage 2: the Ghazali centreline.** A second `RoadDef` from the published sequence of interchanges, built at the game's compressed scale (the Gulf Road's 8 km is 3.4 km in the game).

**Stage 3: its scenery and structures.** Inland district blocks, the 5th and 6th Ring Road flyovers (the existing bridge code builds overpasses), signs for Jahra, Jleeb Al-Shuyoukh and the ring roads, a median and lighting appropriate to an expressway.

**Stage 4: the game around it.** A road choice in the menu, lap records and career progress per road, rivals and traffic spawn rules per road, the full map and minimap, the road name in Arabic and English on the HUD.

**Stage 5: checks and release.** Full race test on both roads, frame cost, the Arabic and English text checks, then your approval before any deploy.

## 4. Risks

- Stage 1 touches the world builder's random stream: one stray draw reshuffles buildings, lamps and signs on the existing road. It needs a before-and-after equality test.
- Server side: leaderboards and saves may key on the lap; the backend is not deployed, but its schema would need a road id.
- Time: Stage 1 alone is several sessions of careful work.

## 5. Decisions needed from you

1. Lap or point to point? The Gulf Road is a closed lap. The Ghazali Road is a long straight-ish expressway; a lap needs a return leg.
2. Which stretch? For example the 5th Ring to the 6th Ring interchange, or toward Jahra.
3. Lane count and speed limit, if you know them (the game assumes four 3.5 m lanes).
4. A source: a photo, map screenshot or official figure for the route would replace the reconstruction.
5. Do you want Stage 1 (the refactor) to start now, before the route is settled? It is safe to do first because it changes nothing visible.
