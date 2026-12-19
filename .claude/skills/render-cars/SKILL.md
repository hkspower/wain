---
name: "render-cars"
description: "Use when modelling, lighting, shading, animating, capturing or checking a car in a game such as Night Racer, from in-race cars up to flagship hero renders for key art, store pages and trailers: real proportions and sizes for every car type and the rear end, clean edges, glowing paint, paint types and liveries, gloss and finishes, rims, carbon fibre and aero kits, headlights and rear lights, reflections, sun glints, shadows, night scenes, cinematic render settings and a flagship quality score."
---

# Rendering cars

Use this skill whenever you model, light, shade, capture or check a car (Night Racer or any other game). It goes with the render games skill.
Numbers are starting ranges from real-world car design and Unreal Engine 5 practice. Tune them in the scene and check on the slowest target phone.
Stay original: never copy a real car's shape, grille, light signature, badge, logo or brand name. Use the Night Racer names in car-classes/CAR_NAMES.md.

### Quality tiers

| Tier | Where it shows | Bar |
|---|---|---|
| Race | In-game on phones and PC | Sections 1 to 8 and the checklist, inside BUDGET.md, steady frame rate |
| Photo mode | Garage, turntable, in-game photo mode | Race plus section 8 lighting and higher reflection quality |
| Flagship | Key art, App Store and Google Play art, trailers, social posts, website hero | Everything here plus sections 9 to 11, scoring 18 of 20 or more on the flagship score |

Build the Race car first, then raise one car per class to Flagship. Flagship work never changes the Race asset's budget; it uses its own capture-only versions.
For the scene around the car (track, city, lighting rig, post, captures and trailers), also load the render-games skill.

## 1. Proportions and sizes (side view decides everything)

Build the side view before the front or rear. Block it out with two wheel cylinders and a box, then shape.
Unreal units: 1 unit = 1 cm, so a 4.4 m car is 440 units long. Car faces +X, root at ground level under the middle of the wheelbase, wheels touching the ground at normal ride height.

### Main body

| Measure | Normal (compact, front-drive feel) | Mid (front-engine, rear-drive coupe feel) | Super (mid-engine feel) |
|---|---|---|---|
| Length | 4.0 to 4.4 m | 4.3 to 4.7 m | 4.4 to 4.7 m |
| Width (body, no mirrors) | 1.75 to 1.80 m | 1.85 to 1.95 m | 1.95 to 2.05 m |
| Width with mirrors | about +0.20 m | about +0.20 m | about +0.15 m |
| Height | 1.42 to 1.50 m | 1.25 to 1.35 m | 1.10 to 1.20 m |
| Wheelbase | 2.55 to 2.70 m | 2.55 to 2.75 m | 2.60 to 2.75 m |
| Front overhang | 0.85 to 0.95 m | 0.80 to 0.90 m | 0.95 to 1.10 m |
| Rear overhang | 0.65 to 0.80 m | 0.95 to 1.15 m | 0.85 to 1.00 m |
| Track (wheel centre to centre, across) | 1.50 to 1.56 m | 1.58 to 1.65 m, rear 30 to 50 mm wider | 1.65 to 1.72 m, rear 50 to 80 mm wider |
| Ground clearance | 140 to 160 mm | 110 to 130 mm | 90 to 110 mm |
| Window sill (belt line) height | 0.95 to 1.00 m | 0.85 to 0.95 m | 0.75 to 0.85 m |
| Bonnet front edge height | 0.70 to 0.80 m | 0.60 to 0.70 m | 0.45 to 0.55 m |
| Headlight centre height | 0.65 to 0.75 m | 0.60 to 0.70 m | 0.50 to 0.65 m |
| Seat hip point above ground | 0.50 to 0.55 m | 0.40 to 0.45 m | 0.30 to 0.35 m |
| Height ÷ tyre diameter | about 2.2 to 2.4 | about 1.8 to 2.0 | about 1.5 to 1.7 |
| Glass height ÷ side height | about 1/3 | about 0.28 to 0.30 | about 0.25 |

Check: front overhang + wheelbase + rear overhang = length. If it doesn't add up, the car will look wrong.

### Real body sizes by car type (traffic, new classes and scale checks)

Use these for traffic cars, parked cars and any new class, so every car in a street has believable size next to the Normal, Mid and Super cars.

| Car type | Length | Width (no mirrors) | Height | Wheelbase | Ground clearance |
|---|---|---|---|---|---|
| City car (small) | 3.5 to 3.9 m | 1.62 to 1.70 m | 1.45 to 1.55 m | 2.35 to 2.50 m | 130 to 160 mm |
| Compact hatchback | 4.0 to 4.4 m | 1.75 to 1.80 m | 1.42 to 1.50 m | 2.55 to 2.70 m | 130 to 160 mm |
| Family saloon (sedan, also taxis) | 4.7 to 4.95 m | 1.80 to 1.86 m | 1.42 to 1.48 m | 2.75 to 2.90 m | 130 to 150 mm |
| Large luxury saloon | 5.0 to 5.3 m | 1.90 to 1.95 m | 1.45 to 1.50 m | 2.95 to 3.20 m | 130 to 150 mm |
| Compact SUV | 4.4 to 4.7 m | 1.82 to 1.90 m | 1.60 to 1.70 m | 2.65 to 2.80 m | 180 to 210 mm |
| Large SUV (very common in Kuwait traffic) | 4.9 to 5.3 m | 1.95 to 2.05 m | 1.75 to 1.95 m | 2.85 to 3.10 m | 200 to 250 mm |
| Double-cab pickup | 5.3 to 5.9 m | 1.85 to 2.10 m | 1.80 to 1.95 m | 3.10 to 3.70 m | 220 to 260 mm |
| Van or minibus | 4.9 to 5.4 m | 1.70 to 1.95 m | 1.95 to 2.30 m | 3.00 to 3.40 m | 150 to 190 mm |
| Box truck | 6 to 8 m | 2.2 to 2.5 m | 3.0 to 3.5 m | 3.5 to 4.5 m | 200 to 250 mm |
| City bus | about 12 m | 2.55 m | 3.0 to 3.2 m | about 6 m | about 250 mm |

- [ ] Kuwait traffic mix: plenty of large SUVs and pickups, saloons and taxis, some vans and trucks on highways. A street full of small hatchbacks looks like another country.
- [ ] Every traffic car type gets its own silhouette and original design; no copies of real models or badges.
- [ ] Traffic and parked cars use the same master car material and paint types, cheaper LODs, and emissive-only lights.

### Wheels, brakes and small parts

| Part | Normal | Mid | Super |
|---|---|---|---|
| Rim size | 16 to 17 in | 18 to 19 in | 20 in front, 20 to 21 in rear |
| Tyre outer diameter | 0.62 to 0.66 m | 0.66 to 0.70 m | 0.68 to 0.72 m |
| Tyre width | 195 to 215 mm | 235 to 255 mm front, up to 275 mm rear | 245 to 265 mm front, 305 to 335 mm rear |
| Tyre profile (sidewall %) | 55 to 65 | 40 to 45 | 30 to 35 |
| Front brake disc | 280 to 300 mm | 340 to 380 mm | 380 to 410 mm |
| Exhaust tip | 70 to 90 mm | 90 to 110 mm | 100 to 130 mm |

Same on every class: mirror housing about 0.20 to 0.25 m wide and 0.10 to 0.14 m tall; door handle 0.15 to 0.30 m long; driver's eye about 0.65 m above the seat hip point; windscreen glass 5 to 6 mm thick, side glass 4 to 5 mm; visible panel edges (door, bonnet, boot lid) 3 to 5 mm thick.
A person next to the car is the fastest size check: drop a 1.75 m human dummy in the scene. The roof of Super should reach about the person's waist to lower chest, Normal about the shoulder.

### Body part sizes (panels, glass and pillars)

| Part | Normal | Mid | Super |
|---|---|---|---|
| Windscreen angle (from vertical) | 55 to 62 degrees | 60 to 65 degrees | 63 to 70 degrees |
| Rear window angle (from vertical) | 20 to 35 degrees (hatch) | 55 to 65 degrees (fastback) | flat engine cover or near-flat glass, often with louvres |
| Front door length | 1.0 to 1.15 m (with rear doors) | 1.2 to 1.4 m (two doors) | 1.1 to 1.3 m |
| Side window height (tallest point) | 0.40 to 0.48 m | 0.32 to 0.38 m | 0.26 to 0.32 m |
| Sill (rocker) top above ground | 0.30 to 0.36 m | 0.26 to 0.32 m | 0.22 to 0.28 m |
| A-pillar width seen from the front | 80 to 110 mm | 70 to 100 mm | 60 to 90 mm |
| Wheel arch lip radius | tyre radius + 40 to 60 mm | tyre radius + 25 to 45 mm | tyre radius + 15 to 35 mm |

Same on every class: panel gaps (door, bonnet, boot shut lines) 3 to 5 mm wide and evenly spaced, darker and rougher inside; fuel flap about 0.17 to 0.20 m across on the rear quarter; roof header above the windscreen 60 to 100 mm deep; bumper corners wrap round into the arches without a hard seam.

### Rules that make a car read as real

- **Wheelbase:** the open space between front and rear tyres is about 3 tyre diameters on most cars (about 4 diameters centre to centre). Much shorter looks toy-like, much longer looks like a limousine.
- **Overhangs:** front-drive (Normal) has a longer front overhang and short rear. Rear-drive (Mid) has a short front overhang and a longer rear. Mid-engine (Super) has the cabin pushed forward and a long rear deck. Unequal overhangs look dynamic.
- **Dash-to-axle** (windscreen base to front wheel centre): short on Normal, long on Mid, very short on Super.
- **Stance:** wheels fill the arches. Gap between tyre top and arch lip: Normal 30 to 45 mm, Mid 15 to 30 mm, Super 10 to 20 mm. Tyre face almost flush with the body side (within 10 to 20 mm).
- **Plan view:** corners rounded and tapered from above. Cabin narrower than the shoulders (tumblehome), most on Super.
- **Wheel visual mass:** bigger rim plus thinner sidewall reads faster. Stop before it looks like a cartoon.
- Check the silhouette black-on-white at thumbnail size. If Normal, Mid and Super can't be told apart, fix proportions before detail.

### Rear of the car

In a racing game players look at the rear of their own car (chase camera) and the rear of opponents far more than the front. Give the rear the most care after the side view.

| Part | Normal | Mid | Super |
|---|---|---|---|
| Rear lamp centre height | 0.80 to 1.00 m | 0.70 to 0.85 m | 0.60 to 0.75 m |
| High brake light (third brake light) | top of the rear window or roof spoiler | top of the rear window or boot lip | on the engine cover, wing or rear light bar |
| Number plate area | about 520 x 110 mm (long style) or about 300 x 150 mm (short style); use one size for Night Racer's own original plate design | same | same |
| Number plate height | 0.40 to 0.60 m (bumper) or 0.75 to 0.90 m (boot lid) | 0.40 to 0.60 m | 0.30 to 0.45 m |
| Exhaust tips | one small tip, often hidden, 0.25 to 0.35 m above ground | two tips, one each side, or a pair on one side | two to four tips or one big centre exit, 0.25 to 0.45 m above ground, set into the diffuser |
| Diffuser depth (bottom of the bumper) | 0 to 0.10 m, often just a black panel | 0.10 to 0.18 m | 0.15 to 0.25 m with 4 to 8 fins |
| Rear track compared with front | about the same | 30 to 50 mm wider | 50 to 80 mm wider |

- [ ] **Hips and tumblehome:** from straight behind, the body is widest at the rear arches and the cabin leans in above it, about 5 to 10 degrees per side on Normal and up to 12 to 15 degrees on Super. Wide hips over wide rear tyres are what make a car look planted.
- [ ] **Tyres from behind:** the bottom of the tyres shows under the bumper, the tyres fill the arches to the edge, and the tyre faces stay nearly flush with the body. Tyres tucked deep inside look toy-like.
- [ ] **Rear layers top to bottom:** roof spoiler or wing, rear glass or engine cover, light band, boot lid or deck with the badge area (original emblem only), bumper with plate and reflectors, diffuser and exhausts. Each band has a clear edge so the rear reads at a glance.
- [ ] **Small rear parts:** red reflectors low in the bumper corners, a reversing camera above the plate, rear wiper on hatchbacks, shark-fin antenna on the roof, tow eye cover, and heat-darkened metal around the exhaust tips.
- [ ] **Class reads from behind:** Normal is tall and upright with a near-vertical hatch; Mid has a long deck and a short tail; Super is low and wide with a light bar, big diffuser and visible rear tyres. Test the rear silhouette black-on-white at thumbnail size, as for the side.
- [ ] **Chase camera detail:** keep rear lights, diffuser, exhausts and plate on higher LODs for longer than the front; spend texture detail on the rear panel. Heat haze from the exhausts and brake glow sell speed from behind.
- [ ] **Rear lights:** sizes, brightness and the light bar are in section 6, "Headlights and rear lights".

## 2. Surfaces and edges

Real cars are read through their reflections, and the edges are where a CG car gives itself away.

### Surfaces
- [ ] One clear shoulder line along the side catches a long, unbroken highlight.
- [ ] Large panels gently curved, never perfectly flat. Flat panels give dead, mirror-like reflections.
- [ ] Curvature changes smoothly. Check with a zebra (striped) material or a line of rect lights: stripes flow without kinks or wobbles.
- [ ] Topology follows highlight flow, evenly spaced loops, no triangles or poles in the middle of big reflective panels.

### Edge sizes (bevel radius)

| Edge | Radius | Segments LOD0 PC | Segments mobile LOD0 |
|---|---|---|---|
| Panel edges at gaps (doors, bonnet, boot) | 2 to 4 mm | 2 | 1 |
| Character lines (shoulder, bonnet creases) | 3 to 8 mm | 2 to 3 | 1 to 2 |
| Wheel arch lips | 4 to 8 mm | 2 | 1 |
| Window seals and rubber | 2 to 3 mm | 1 | normal map only |
| Lamp lens and grille edges | 1 to 2 mm | 1 | normal map only |
| Small trim, vents, badge-free emblems | 0.5 to 1.5 mm | normal map | normal map |

### Edge rules
- [ ] Every visible edge has a bevel. Razor-sharp edges look CG, too-round edges look like soap or a toy.
- [ ] Big glossy body panels: bevel in real geometry. Normal-map bevels on large paint panels make wobbly, broken reflections.
- [ ] Small or rarely seen parts (underbody, interior, vents, bolts): bake the bevel into the normal map, with a UV seam at each baked bevel.
- [ ] Use face-weighted normals on the low-poly mesh so big faces stay flat and only the bevel bends the shading. Triangulate before export with normals kept, then import with normals in Unreal (tangents MikkTSpace).
- [ ] Bevels per LOD: full at LOD0, one segment at LOD1, baked into the normal map from LOD2. Keep the outer silhouette edges in geometry down to LOD2.
- [ ] Panel gaps: Normal 4 to 5 mm, Mid 3.5 to 4.5 mm, Super 3 to 4 mm wide, even along their length, flush within about 1 mm, groove 5 to 10 mm deep. Bake ambient occlusion into the gap (ORM red channel) and give the gap walls roughness 0.6 or more so they read dark and don't sparkle. From LOD2, normal map and AO only.
- [ ] Wheel round-ness (sides around the tyre): LOD0 PC Normal 36, Mid 40, Super 48; mobile 24, 28, 32; LOD1 about two thirds; LOD2 about half; LOD3 10 to 12.
- [ ] Shimmering edges at a distance: add a small amount of "Normal Curvature to Roughness" in the paint material, use TSR on PC, and 4x MSAA on mobile forward rendering.
- [ ] Edge test: sweep one thin rect light over the car. Every edge shows a thin, continuous highlight. Dotted or broken highlights mean bad normals or a missing bevel.

## 3. Materials (one master car material, instances per car)

Keep to the BUDGET.md slots: paint, glass, lights, wheels and tyres, interior, trim (merged on mobile).

| Material | Starting values |
|---|---|
| Car paint (Clear Coat) | Clear Coat 1.0, Clear Coat Roughness 0.02 to 0.08. Base Roughness 0.3 to 0.5. Metallic 0 solid, 0.6 to 1.0 metallic. Colour as a parameter. Avoid pure black (sRGB under 25) and pure white (over 240). |
| Metallic flakes | See "Paint glow" below. |
| Paint types (pearl, candy, colour shift and more) | See "Paint types" below. |
| Orange peel | Very faint low-frequency normal on the coat, Mid and Super hero shots only. |
| Matte wrap | No clear coat, roughness 0.5 to 0.7. |
| Chrome | Metallic 1, roughness 0.05 to 0.15, base sRGB about 200 to 215. Sparingly. |
| Aluminium | Metallic 1, roughness 0.3 to 0.45. |
| Black plastic trim | Metallic 0, sRGB 25 to 40, roughness 0.5 to 0.7 or 0.2 to 0.3 gloss. |
| Carbon fibre | See section 5. |
| Tyre tread | sRGB 30 to 40, roughness 0.85 to 0.95. Sidewall 0.7 to 0.8, no real tyre brands. |
| Brakes | Disc metallic 1, roughness 0.35 to 0.5. Caliper is a colour parameter. |
| Glass | Outer and inner windscreen meshes (Sort Priority 1 and 0). Roughness 0 to 0.05, opacity 0.2 to 0.4, grey tint, darker edges. Mobile low: opaque dark glass with a reflection. |
| Lamps | Clear cover, tinted inner lens, emissive element. Model the reflector and LED shapes inside. |

Specular stays 0.5. Every material fully metallic or fully non-metallic, except flakes.
Texture detail (body, with left and right sides sharing UV space): PC Normal about 5 px per cm, Mid about 6, Super about 9 to 10; mobile about half. Keep decals and number plates on their own non-mirrored area.

### Paint glow (depth and richness)

Paint looks deep and glowing when three layers show at once: coloured base, sparkling flakes, and a sharp clear coat on top.
- [ ] **Clear coat on top:** Clear Coat Roughness 0.02 to 0.05 for hero cars, up to 0.08 for opponents. A smooth coat gives the sharp, wet look.
- [ ] **Colour shift with angle (flop):** metallic paint is bright where it faces the camera and darker and richer at the edges. Base Roughness 0.35 to 0.45 with Metallic 0.8 to 1.0 gives this naturally. For candy or pearl paint, blend the base colour to a deeper, more saturated tone at grazing angles with a Fresnel node (exponent 3 to 5). Pearl hue shift 10 to 20 degrees, never more.
- [ ] **Flakes:** fine tiled flake normal on the Clear Coat Bottom Normal (enable Clear Coat Enable Second Normal). Tiling 200 to 600 flakes per metre, strength 0.1 to 0.3. Fade flakes out between 2 and 8 m from the camera on PC (1.5 to 4 m on mobile) so they don't shimmer. No flakes on Normal mobile.
- [ ] **Dark paints** (black, deep blue): base roughness 0.2 to 0.3 and keep base colour above sRGB 25, or they turn into a flat hole.
- [ ] **White and silver:** base colour sRGB 220 to 235, a touch warm. Pure white looks like plastic and blows out under bloom.
- [ ] **Paint at night** glows mostly from what it reflects. A dark car in an empty scene will never glow; give it neon, street lights and light strips to reflect (section 7).
- [ ] **Mobile:** if Clear Coat is too slow on low-end phones, use Default Lit with roughness 0.15 to 0.25 and add a car reflection cubemap (section 7) for the coat look. Test on device.

### Paint types

Every paint below is the same master car material with different parameters, so players can repaint any car without new textures.

| Paint | How to build it | Starting values |
|---|---|---|
| Solid (no flakes) | Clear coat over a plain colour | Metallic 0, base roughness 0.4 to 0.5. Best for bold race colours and classic looks |
| Metallic | Fine flakes under the coat, bright face, darker edges | Metallic 0.6 to 1.0, base roughness 0.35 to 0.45, fine flakes (Paint glow above) |
| Pearl | Softer, larger flakes and a gentle hue shift at the edges | Metallic 0.3 to 0.6, flake strength 0.05 to 0.15, Fresnel hue shift 10 to 20 degrees. White pearl: base sRGB 225 to 235 with edges tinted slightly warm (gold) or cool (blue) |
| Candy | Deep see-through colour over a bright silver or gold base | Metallic 1.0, bright face, much darker and more saturated edges (Fresnel exponent 3 to 5). Example candy red: face about sRGB 150, 10, 20; edges about 60, 0, 8 |
| Colour shift (flip-flop) | Hue changes strongly with the viewing angle | Camera angle to the surface (Fresnel or a dot product of camera vector and normal) picks a colour from a 2 to 4 colour ramp texture. Shift 60 to 180 degrees of hue. Rare unlock paints only |
| Chrome or mirror wrap | Pure mirror, no clear coat | Metallic 1, roughness 0.02 to 0.05, base sRGB about 210 to 230. Only looks good with a rich scene to reflect; on phones it needs a car reflection cube map (section 7). Use rarely |
| Brushed metal wrap | Streaked metal that stretches highlights | Metallic 1, roughness 0.25 to 0.4, Anisotropy 0.5 to 0.8 along the car's length |
| Satin and matte | Soft sheen or no reflections | See "Gloss and finish levels" below |
| Neon and fluorescent | Very saturated colour that seems to glow | Saturated base, not emissive. In night styling only, a tiny emissive (0.05 to 0.2) that stays under the bloom threshold |

- [ ] **Two-tone:** split along a real body line (the beltline, under the windows, or a roof and pillars in a contrasting colour). Use a mask (vertex colour or a UV mask) in the same material, with a thin 2 to 5 mm pinstripe or dark gap on the split line. The coat runs unbroken over both colours.
- [ ] **Liveries and wraps:** stripes, numbers and graphics as a mask under the clear coat (Flagship paint, section 9). Place big graphics on gently curved panels (doors, bonnet, sides), keep them crisp across panel gaps, and make door numbers about 30 to 45 cm tall. Original designs only: no real brands, sponsors or logos.
- [ ] **Player paint menu:** expose Colour 1, Colour 2, flake colour, pearl tint, paint type and finish as material instance parameters (Custom Primitive Data for many traffic cars). Clamp the colour picker to sRGB 25 to 240 and limit how dull or grey a colour can go, so no player colour breaks the look or turns into a flat hole at night.
- [ ] **Colours that work at night:** deep blues, rich reds, white pearl, candy colours and neon accents read well under city lights. Mid greys and browns fade into the street; keep them for traffic cars.
- [ ] **Paint wear and damage (race):** chips on front edges (bumper, bonnet nose, mirrors), scratches that show grey primer or bare metal underneath, wall scrape marks along the sides, and dust building up over a race. Drive them with damage and dirt masks; hero stills stay clean.
- [ ] **Phones:** pearl, candy and colour shift are cheap as a Fresnel colour blend in the shader with no extra textures. Flakes stay off on Normal mobile; chrome needs the reflection cube map.

### Gloss and finish levels

Gloss is how sharp the reflections are. The eye judges gloss from how crisp the edges of reflected lights and lines look, not from how bright the car is.

| Finish | Clear coat | Clear Coat Roughness | Base roughness | Looks like |
|---|---|---|---|---|
| Show gloss (hero, freshly polished) | 1.0 | 0.01 to 0.03 | 0.3 to 0.45 | Wet, liquid, mirror-sharp lines |
| Factory gloss | 1.0 | 0.03 to 0.06 | 0.35 to 0.5 | Sharp but with a touch of softness |
| Daily car (used) | 1.0 | 0.06 to 0.12, with swirl marks | 0.4 to 0.5 | Slightly softer, scratches in highlights |
| Satin | 0.5 to 1.0 | 0.25 to 0.4 | 0.4 to 0.5 | Soft sheen, blurry highlights |
| Matte paint or wrap | 0 | none | 0.5 to 0.7 | No reflections, only soft light falloff |
| Gloss black trim (piano black) | 1.0 | 0.02 to 0.05 | 0.3 | Very sharp, dark mirror |
| Satin black trim | 0 | none | 0.35 to 0.5 | Soft dark sheen |
| Textured plastic | 0 | none | 0.6 to 0.8 | Dull, grainy |

- [ ] **Make gloss read:** gloss only shows when there is something sharp to reflect. Give the scene thin bright lines (light strips, building edges, a clear horizon). A glossy car in an evenly lit, soft world looks satin.
- [ ] **Contrast of finishes:** put gloss next to matte. Gloss paint beside satin black trim, gloss black pillars beside matte tyres, a polished lip on a satin rim. The contrast makes the gloss look glossier.
- [ ] **Keep gloss clean:** sharp reflections show every surface error. Gloss only works on smooth, well-bevelled panels (section 2); fix the zebra test first.
- [ ] **Wet look and ceramic coating:** for "just detailed" shots, Clear Coat Roughness 0.01 to 0.02, a slightly deeper base colour, and optionally water beads on the bonnet and roof (section 9).
- [ ] **Shimmer:** very low roughness sparkles on thin edges at distance. Keep "Normal Curvature to Roughness" on in the paint material and test in motion.
- [ ] **Phones:** if Clear Coat is too slow, gloss comes from a low roughness (0.1 to 0.2) plus the car reflection cube map (section 7).
- [ ] **Gloss in the store and capture shots:** check the reflections of the key light have crisp edges at 100 percent zoom; soft or noisy edges mean the coat is too rough or the reflection quality is too low.

## 4. Rims and wheels

Rims are the jewellery of the car and the first thing players customise. They spin, so they must look good sharp and blurred.

### Sizes

| Measure | Normal | Mid | Super |
|---|---|---|---|
| Rim diameter | 16 to 17 in | 18 to 19 in | 20 in front, 20 to 21 in rear |
| Rim width | 6.5 to 7.5 in | 8 to 9.5 in front, 9 to 10.5 in rear | 8.5 to 9.5 in front, 11 to 12 in rear |
| Bolt circle (wheel nut circle diameter) | 100 to 114 mm | 112 to 120 mm | 112 to 130 mm, or one centre-lock nut |
| Wheel nuts | 4 or 5 | 5 | 5, or centre lock |
| Spoke depth (concave look) | flat to mild | mild to medium | medium to deep |

- [ ] **Keep the tyre the same outer size when rims change:** rim diameter plus two sidewalls equals the tyre diameter in section 1. A bigger rim means a thinner sidewall, so the car's height and arch gap stay the same.
- [ ] **Tyre face flush:** rim and tyre sit within 10 to 20 mm of the arch edge (section 1, stance). Change offset per rim so every rim sits right.
- [ ] Rims and their tyres take about 15 to 25 percent of the car's triangle budget in BUDGET.md; the rim face gets most of it, the inner barrel very little.

### Parts to model
- [ ] **Face and spokes:** 5 to 10 spokes for sporty looks, 10 to 20 thin spokes for luxury, mesh for classic. Spokes taper and get thicker at the hub. Bevel every spoke edge (1 to 3 mm) so it catches a highlight.
- [ ] **Lip and barrel:** outer lip 10 to 40 mm wide (polished or painted), inner barrel darker and rougher, never a void.
- [ ] **Centre:** hub, wheel nuts, a centre cap with the game's own logo or a plain design (no real brands), valve stem on the barrel.
- [ ] **Behind the spokes:** brake disc, caliper and hub always visible through the spokes (section 1 sizes), dark arch liner behind.
- [ ] **Tyre:** invented sidewall text and pattern in the normal map, tread pattern that is directional on Mid and Super, a small bulge at the bottom where the tyre meets the ground.

### Finishes

| Finish | Metallic | Base colour (sRGB) | Roughness | Notes |
|---|---|---|---|---|
| Painted silver | 1 | 180 to 200 | 0.25 to 0.35 | Most common factory finish |
| Gunmetal | 1 | 90 to 120 | 0.25 to 0.4 | Dark, sporty |
| Gloss black | 0 + clear coat | 15 to 25 | coat 0.03 to 0.06 | Sharp highlights on spoke edges |
| Satin or matte black | 0 | 20 to 30 | 0.4 to 0.6 | Contrast with a polished lip |
| Bronze or gold | 1 | warm, 150 to 200 | 0.25 to 0.4 | Satin metal look |
| Machined face | 1 | 200 to 220 | 0.15 to 0.3, fine circular lines | Use anisotropy so highlights run in circles |
| Polished lip or chrome | 1 | 220 to 250 | 0.03 to 0.1 | Mirror; small areas only |
| Carbon fibre rim (Super) | see section 5 | | | Hero and photo mode only |

- [ ] **Machined and brushed finishes:** circular brushed lines around the wheel centre. Unreal: the Anisotropy material input (enable anisotropic materials in Project Settings first) with tangents around the hub; phones: a circular fine-line normal map and roughness map instead.
- [ ] **Brake dust:** a light brown-grey dust layer on the inner spokes and barrel, stronger on the front wheels. Keep it off key art rims unless the shot is "lived-in".
- [ ] **One master rim material** with finish, colour, lip colour and dust as parameters, so players can recolour rims without new materials.

### Spinning wheels
- [ ] Motion blur on rims in captures (section 9). In game on phones, swap to a blurred-spoke texture or disc mesh above about 15 km/h on screen so spokes never strobe or look frozen.
- [ ] Keep the wheel's pivot exactly at the hub centre; a wobble shows at once when spinning.
- [ ] Wheel turn: front wheels steer up to about 30 to 35 degrees at low speed, much less at high speed.

## 5. Carbon fibre and aero kits

### Carbon fibre

| Weave | Look | Pattern size on the car |
|---|---|---|
| 2x2 twill | Diagonal stepped weave, the classic carbon look | 3K tows about 2 to 3 mm wide; 12K tows about 4 to 6 mm |
| Plain weave (1x1) | Checkerboard | Same tow sizes, smaller-looking pattern |
| Forged carbon | Random marbled chips | Chips about 5 to 30 mm, mixed sizes |

- [ ] **Real scale:** the most common mistake is a weave that is far too big. Check against the car: a 3K twill repeat is only about 1 cm. Phones and distant views can use a larger, simpler pattern so it doesn't shimmer, but never larger than about 2x real.
- [ ] **Two-tone tows:** each tow direction catches light differently, so the weave flips between brighter and darker squares as the car or camera moves. Unreal hero: Anisotropy input with a tangent map that changes direction per tow. Otherwise: a normal map for the weave plus a mask that changes base colour and roughness slightly between the two tow directions.
- [ ] **Gloss carbon:** Clear Coat 1, Clear Coat Roughness 0.02 to 0.05, base colour very dark grey (sRGB 15 to 35), base roughness 0.3 to 0.4, weave in the Clear Coat Bottom Normal so the coat stays smooth on top.
- [ ] **Matte carbon:** no clear coat, roughness 0.35 to 0.5. It reads more technical and less flashy.
- [ ] **Forged carbon:** dark chips with a slight sheen difference between chips, under a gloss coat.
- [ ] **Weave direction:** align the weave with the length of each part (along a splitter, along a wing). UVs straight and even, no stretching on curves, seams hidden on edges and folds. Real parts show a slightly larger weave on tight curves only.
- [ ] **Mixing:** carbon looks best as an accent next to paint: splitter, mirror caps, roof, wing, diffuser, bonnet vents. Full carbon bodies are for one hero Super only.

### Aero kits (body mods)

| Part | Sizes and setup | Fits class |
|---|---|---|
| Front lip or splitter | Sticks out 30 to 80 mm in front of the bumper, 5 to 10 mm thick at the edge, at least 70 mm above the ground | Lip on all; full splitter Mid and Super |
| Canards (small fins on the front bumper corners) | 100 to 250 mm long, 1 or 2 per side | Mid and Super |
| Side skirts | 40 to 80 mm deep below the doors, a few mm off the body | All |
| Wide-body arches | +25 to 60 mm per side, with tyres widened to match, bolts or rivets showing on the add-on style | Mid and Super |
| Ducktail spoiler | 40 to 80 mm tall lip on the boot | Normal and Mid |
| Rear wing | Span 1.2 to 1.6 m, blade 200 to 300 mm deep front to back, 150 to 350 mm above the boot, angle 5 to 15 degrees, endplates, pedestal or hanging (swan neck) mounts | Mid and Super |
| Rear diffuser | 4 to 8 vertical fins, angled up 8 to 15 degrees toward the back | Mid and Super |
| Bonnet vents and roof scoop | Vent openings with depth and a dark mesh inside, never painted black holes | Mid and Super |

- [ ] **Real thickness and mounting:** wing blades and splitters have real thickness with thin rounded trailing edges (2 to 4 mm), bolts, brackets and a small gap where they meet the body. Floating parts look fake.
- [ ] **Follow the car's lines:** aero parts continue the shoulder line, sill line and bumper shapes. A wing's endplates line up with the body sides.
- [ ] **Match the class:** Normal gets subtle parts (lip, skirts, small ducktail). Mid gets a splitter, ducktail or small wing. Super gets full aero (splitter, canards, big wing, diffuser). Too much aero on Normal looks like a toy.
- [ ] **Modular in game:** each aero part is its own mesh on a fixed socket so players can swap them; every combination stays inside BUDGET.md, keeps ground clearance, and has LODs like the body.
- [ ] **Materials:** body colour, gloss black, satin black or carbon (above). Use the gloss and finish table in section 3.
- [ ] **Stay original:** design the game's own kits; never copy a real tuning brand's parts, logos or names.

## 6. Lights and glow on the car at night

- Use manual exposure. Headlights bright enough to bloom, taillights much dimmer, brake lights 3 to 5 times the taillights (exact values in the headlight and rear light tables below). Bloom must not hide the lamp shape.
- Emissive goes on the LED or bulb element only, never on the clear cover glass.
- **Bloom (post process):** intensity 0.3 to 0.7 in races, 0.6 to 1.0 for night photo mode; lens flare 0.1 to 0.3 or off. Convolution bloom only for PC captures. Check bloom does not bleed over the whole car.
- **Headlight glow card:** a small camera-facing additive card with a soft round texture on each headlight, faded by how directly the car faces the camera. Cheap and strong on mobile.
- **Headlight beams:** PC: volumetric fog with the headlight spot lights' volumetric scattering 1 to 3. Mobile: a soft additive cone mesh with depth fade, low opacity (0.05 to 0.15).
- **Player car lights:** two movable spot lights (inner 15 to 25°, outer 35 to 45°, 5000 to 6500 K), one small red point if budget allows.
- **Mobile: 4 movable point or spot lights in total, no shadows** (Support Movable Spotlights on). Real lights only on the player car; opponents get a fake light pool decal plus emissive lamps and glow cards.
- **Underglow and neon trims:** emissive strip plus a small rect light on PC; a soft coloured glow decal on the road on mobile.
- Invent a new light signature for each car; never copy a real brand's.

### Headlights and rear lights

Lamps are the car's face at night. They must look rich when on, believable when off, and stay readable through bloom.

#### What each lamp holds

| Lamp | Parts to model | Colour |
|---|---|---|
| Headlight | Outer clear lens with thickness, black or dark chrome bezel, projector lens or reflector bowl, LED rows, a day running light strip (light guide), indicator section | White 5500 to 6500 K LED (3000 to 3500 K warm for a classic halogen look) |
| Day running light (DRL) | Thin light guide or LED row inside the headlight or bumper | White 6000 to 6500 K |
| Front indicator | Section of the headlight or bumper, or a light guide | Amber |
| Taillight | Outer lens (clear or red), inner red lens with an optics pattern, LED rows or light guides, reflector | Red |
| Brake light | Brighter area of the taillight, plus a third brake light high in the centre (roof edge or boot lid) | Red |
| Rear indicator | Separate section of the rear lamp | Amber |
| Reverse light | White section, one or both sides | White |
| Rear fog light | One small red lamp, usually on the driver side or in the bumper | Red |
| Number plate light | Two small white LEDs above the plate | White |
| Side markers and mirror indicators (optional) | Small amber strips | Amber |

- Colours follow real road rules everywhere: front white, indicators amber, rear red, reverse white. A blue or green lamp reads as fake.
- A full-width rear light bar or a split front light signature are good ways to make Night Racer cars recognisable, as long as each design is original.

#### Sizes (starting points)

| Part | Normal | Mid | Super |
|---|---|---|---|
| Headlight unit (width x height) | 0.40 to 0.55 x 0.15 to 0.22 m | 0.45 to 0.60 x 0.10 to 0.16 m | 0.35 to 0.55 x 0.06 to 0.12 m |
| Taillight unit (each side) | 0.30 to 0.45 x 0.12 to 0.20 m | 0.35 to 0.55 x 0.08 to 0.14 m | 0.30 to 0.60 x 0.04 to 0.10 m, or a full-width bar |
| Rear light bar (if used) | 1.2 to 1.5 m long, 25 to 50 mm tall | same | 1.5 to 1.8 m long, 15 to 40 mm tall |
| DRL light guide | 8 to 15 mm thick | 6 to 12 mm | 4 to 10 mm |
| Third brake light | 0.3 to 0.9 m long, 15 to 30 mm tall | same | same or built into the spoiler |
| Outer lens depth (front of lens to LEDs) | 40 to 80 mm | 40 to 70 mm | 30 to 60 mm |

#### Brightness and timing

| Lamp state | Emissive starting value (Unreal, manual exposure at night) | Notes |
|---|---|---|
| Low beam element | 50 to 150 | Projector lens hottest spot, edges falling off |
| High beam element | 100 to 200 | Only when the player flashes or in photo mode |
| DRL light guide | 20 to 60 | Even along its length, brightest at the LED end |
| Taillight | 8 to 25 | Clearly lit but not glowing over the body |
| Brake light | 3 to 5 times the taillight (30 to 100) | Real brake lights are about 5 to 10 times the taillights |
| Indicator | 30 to 80 | Blink about 1.5 times a second (90 per minute), half on, half off; a sequential sweep takes 0.15 to 0.25 s |
| Reverse light | 30 to 60 | |
| Number plate light | 5 to 15 | Just enough to read the plate |

Raise or lower all values together with the scene exposure. Day scenes need about 3 to 10 times more emissive to read as lit.

#### Materials
- [ ] **Outer lens:** clear, roughness 0 to 0.02, real thickness with a slightly darker edge. Translucent with a sort priority on PC; on mobile an opaque or masked lens over the inner parts so nothing sorts wrong.
- [ ] **Inner lens:** a fine optics pattern (prisms, fresnel rings or pillow optics) in the normal map. This is what makes lamps sparkle when off and look expensive when on.
- [ ] **Red and amber lenses:** coloured translucent with the emissive behind them, so the colour stays deep in the middle and lighter where it is thin. On mobile, use an opaque lens with Bump Offset (parallax) for fake depth.
- [ ] **Reflector bowls:** dark chrome, metallic 1, roughness 0.05 to 0.2. They reflect the LEDs and give depth.
- [ ] **Emissive only on the LED or light guide,** never on the outer lens. Light guides use a gradient mask so they are even, not blotchy.
- [ ] **Off state:** lamps must look good when off in daylight: deep red rear lenses, chrome reflectors, visible LED rows. Never a flat black or grey hole.
- [ ] **One master lamp material** with switches for each state (tail, brake, indicator, reverse, high beam), driven per car. In Unreal use Custom Primitive Data or a dynamic material instance with scalar parameters; in Unity use a Material Property Block. Avoid a new material per lamp.

#### Light the world, not just the lamp
- [ ] **Headlight beam shape:** use an IES light profile or a light function on the spot lights for a real beam pattern with a flat top edge. Low beam lights the road 30 to 60 m ahead with a clear cut-off line; high beam reaches 100 m or more. Kuwait drives on the right, so the low beam kicks up slightly on the right side.
- [ ] **Source radius:** small (2 to 5 cm) so reflections of the lamp in other cars and wet roads stay sharp.
- [ ] **Rear glow:** brake and taillights tint the road and the car behind red. PC hero: one small red point or rect light behind the car (no shadows). Mobile: a soft red glow decal on the road behind the car, brighter when braking.
- [ ] **Reverse light:** a soft white glow decal or small light on the ground behind the car when reversing.
- [ ] **Wet roads:** headlights and taillights reflect as long vertical streaks. PC gets them from Lumen; mobile uses the stretched streak decals in section 7.
- [ ] **Bloom and glow cards:** headlights get glow cards and a little lens flare; taillights only soft bloom, no flare. Turn glow cards down when the lamp faces away.

#### Animate the lights
- [ ] Brake lights on with braking input (and the third brake light), off within 0.1 s of release.
- [ ] Indicators on turns and in the garage hazard mode.
- [ ] Reverse light when reversing.
- [ ] High beam flash on input; never on for opponents facing the player.
- [ ] Optional welcome animation in the garage: lights sweep on over 0.5 to 1.5 s, an original pattern per car.
- [ ] LED lamps switch on instantly; old-style bulbs fade in over about 0.1 to 0.2 s.


## 7. Reflections

What the car reflects decides how good it looks. The car's shape only shows through reflections.

### What to give the car to reflect
- [ ] **Contrast:** bright horizontal bands (light strips, lit building edges, a sky gradient) against dark areas. A flat grey world gives flat grey paint.
- [ ] **A horizon line:** a clear bright-over-dark line runs along the doors at about wheel-top height. It must run continuous from front wing to rear wing; a broken or wavy line means a surface or normal problem.
- [ ] **Ground:** the lower body reflects the road, so the bottom third of the side gets darker. If the sills look as bright as the roof, the ground is too bright or the reflection is wrong.
- [ ] **One big soft reflection** across the side in every hero shot (a light card, lit wall or neon sign).
- [ ] **Movement:** reflections must slide over the paint as the car or camera moves. Frozen reflections look painted on.

### PC (Lumen)
- Lumen reflections for paint and glass. Max Roughness To Trace 0.4 is fine for cars; raise it only for photo mode.
- Clear coat: only the top layer gets sharp reflections, the base is treated as rough. That matches real paint, so keep the coat smooth.
- Windscreen mirror reflections need High Quality Translucency Reflections (extra GPU cost): Super on PC High or Epic only.
- Hit Lighting for Reflections on Epic, photo mode and captures. Ship Lumen High (about 4 ms) for races, Epic (about 8 ms) for photo mode.
- Medium settings fall back to screen space reflections: check the car still looks good there, because reflections of things off screen disappear.
- Garage or showroom floor: a planar reflection is the cleanest mirror floor, but it draws the scene twice. Use it only in the garage or photo mode, never in a race.
- Nanite off on the drivable car, on for track and buildings.

### Mobile (no Lumen)
- Sphere Reflection Captures every 50 to 150 m along the track, overlapping 20 to 30%, plus a Box Reflection Capture fitted to each garage. Set post process Ambient Cubemap to 0.
- Raise Reflection Capture Resolution to 256 if memory allows (default 128); keep 128 on low-end phones.
- Each object uses its nearest capture, which can cause seams and wrong reflections on a moving car. Add a **car reflection cubemap**: a small (256 px) city-lights or studio cubemap sampled by the paint with the reflection vector, mixed in at 20 to 40%, and rotated slowly with the car's position so it slides over the paint. Cheap, and it makes paint glow at night.
- Street lamps Static; one Stationary moon light for car shadows.
- Wet road: roughness 0.6 to 0.8 dry, 0.05 to 0.2 in puddles. Under bright lights and neon, add long, vertical, stretched additive streak decals on the road to fake wet reflections.

### Sun on the car (day)
- [ ] **One sun glint on purpose:** a small, very bright star on a curved edge (roof line, wheel arch, mirror, rim lip). Let it clip and bloom; the paint around it keeps its colour. A big hot patch on a flat bonnet looks blown out: move the camera or the sun.
- [ ] **Sun size:** directional light Source Angle 0.5 to 1 degree. Smaller gives a sharp sparkle and crisp flakes; larger a softer glint.
- [ ] **Flakes in sun:** metallic flakes sparkle hardest in direct sun near the glint; keep flake strength in the paint glow range so the paint doesn't look like glitter.
- [ ] **Glass and chrome** catch the sun hardest; check windscreen and polished lips don't flash over the whole frame at the hero angle.
- [ ] **Low sun for key art** (5 to 25 degrees): long highlights along the shoulder line and a bright rim on the roof. Kuwait midday sun is almost overhead, which lights the roof and bonnet hard and leaves the sides dull; avoid it for hero shots.

### Car shadow and grounding
- [ ] **Tight contact shadow under each tyre:** the darkest point of the image near the car. Without it the car floats.
- [ ] **Soft shadow under the whole car:** darker toward the middle, softer at the edges. PC: Lumen plus Contact Shadows on the sun; phones: a soft shadow decal or blob mesh under the car (fades with ride height) on top of the real-time sun shadow.
- [ ] **Shadow length and direction** match the sun and the rest of the scene; at night each strong street lamp adds a faint extra shadow on PC hero shots only.
- [ ] **Self-shadowing:** wheel arches, under the bumpers, inside vents and behind spokes are dark. If they look bright, check ambient occlusion and contact shadows.
- [ ] **Shadow quality:** no blocky or flickering car shadow; on phones keep the shadow cascade tight around the player car (render-games, Shadows).

### Night neon look (both)
- Coloured rim light along the shoulder line (magenta, cyan or amber) to separate the car from the background.
- Keep night blue, not black: shadows sRGB 10 to 25 with a cool tint.

## 8. Garage, turntable and hero shots

- **Garage:** dark floor roughness 0.4 to 0.6 (or a planar reflection on PC), two or three big rect lights drawing long highlights, small spots on wheels. Manual exposure.
- **Turntable:** one turn in 8 to 12 s, camera 0.6 to 1.0 m high, 50 to 85 mm lens.
- **Hero shot:** front three-quarter, 30 to 45°, low (0.4 to 0.8 m), 85 to 135 mm. Avoid low plus wide (under 24 mm).
- **Detail shots:** 85 to 135 mm, shallow depth of field, on edges, lamps and paint flakes.
- **Chase camera:** FOV 70 to 90°, a few degrees more with speed, car in the lower third.
- **Captures:** screen percentage 150+ or Movie Render Queue; Hit Lighting only for captures.

### Capture sizes

| Use | Size (pixels) |
|---|---|
| iPhone App Store screenshot (6.9 in) | 1320 x 2868 portrait or 2868 x 1320 landscape |
| Google Play screenshot | 16:9 or 9:16, 1080 x 1920 or 1920 x 1080 (each side 320 to 3840) |
| Google Play feature graphic | 1024 x 500 |
| Instagram or TikTok reel | 1080 x 1920 |
| Instagram feed post | 1080 x 1350 |
| YouTube trailer | 3840 x 2160 (4K) or 1920 x 1080 |
| Wallpaper or hero still | 3840 x 2160 or larger |

Render at the final size or larger and scale down, never up. Check store sizes against the store's current rules before uploading.

## 9. Flagship hero car

The hero car is a capture-only copy of the Race car with more detail. It is never loaded in a race.

### Hero asset
- [ ] **Mesh:** a static mesh copy for stills and turntables with Nanite on (it does not drive), 400k to 1.5M triangles, every bevel in real geometry. For driving shots, a skeletal copy at Race LOD0 plus extra bevels and interior, Nanite off.
- [ ] **Textures:** body 4096, or 2 to 4 UDIM tiles of 4096 for Super; wheels and tyres 2048 to 4096; interior 2048. About 15 to 20 px per cm on the body.
- [ ] **Wheels:** separate tyre, rim, brake disc, caliper, hub and nuts. Disc with slots or drilled holes on Mid and Super, visible through the spokes. Inner arch liner in dark, rough plastic so the arches never show a void.
- [ ] **Tyres:** sidewall lettering invented and embossed in the normal map, about 1 to 2 percent flattening at the contact patch, faint wear on the tread edge.
- [ ] **Interior:** seats, steering wheel, dash and gauges modelled, emissive screens at a low glow, so the cabin reads through the glass. Dark, rough materials so it never outshines the paint.
- [ ] **Lamps:** at least three layers (cover, inner lens with an optics pattern, reflector bowl or LED rows). The lamp must look good from 30 cm away.
- [ ] **Glass:** real thickness on the edges with a darker green-grey edge tint, black ceramic frit band around the windscreen (dotted fade), rubber seals and wiper blades.
- [ ] **Small parts:** mirror caps with a separate glass, door handle recess, fuel cap line, exhaust tips with a dark sooty inside, original number plate text, mesh grilles with real depth.
- [ ] **Underbody:** simple but present (floor, exhaust, suspension arms) for low angles.

### Flagship paint
- [ ] **Orange peel:** very faint, low-frequency normal on the clear coat, about 2 to 5 cm wave size, strength 0.02 to 0.05. It should only show as a soft ripple in the sharpest reflection, never as a texture.
- [ ] **Swirl marks and micro scratches:** a faint circular scratch roughness map on the clear coat (0.02 to 0.06), visible only inside highlights. Use on garage and studio shots; skip it on "factory new" key art.
- [ ] **Lived-in layer (optional):** dust 5 to 15 percent on sills, lower bumpers and wheels, brake dust on rims. Never on the top surfaces of a hero still.
- [ ] **Wet layer (rain shots):** beads on the clear coat (small sharp drops, refraction off), thin water sheet roughness 0.02 on the top surfaces, drips on the lower edges, wet tyres darker by about 30 percent.
- [ ] **Decals and liveries:** applied as a mask in the paint material under the clear coat, so the coat reflection runs over them unbroken.

### Flagship lighting rigs

**Studio (white or black cove):**
- Key: one big rect light (about 4 x 1.5 m) above and slightly in front of the car, 5600 to 6500 K. It draws the long reflection on the bonnet and roof.
- Strips: two or three long thin rect lights (2 to 4 m) at the side, placed so one highlight runs along the shoulder line and one along the sill.
- Rim: one strip behind the car to outline the roof and rear wing.
- Negative fill: big black cards (unlit planes) at the side. Black reflections are what give the paint shape; a car lit from everywhere looks flat.
- Floor: dark and glossy for drama (roughness 0.2 to 0.4), or a soft shadow catcher on white. Contact shadow under the tyres must be dark and tight.

**Night street:**
- The scene itself lights the car: street lamps, neon signs, shop windows. Place the car so the brightest sign reflects across the side.
- Add a hidden long rect light (cool or a neon colour) just out of frame for the shoulder highlight.
- Wet road for the mirror under the car. Headlights on, with the beam visible in light fog.

**Golden hour (day key art):**
- Sun low, 5 to 15 degrees above the horizon, 3500 to 4500 K, behind and to the side of the car to rim it. Sky fill cool. Car side in soft shade with a bright horizon reflection.

### Car in motion
- [ ] **Shutter:** 180 degrees (half the frame time) for a natural look; up to 270 to 360 degrees for extra speed in rolling shots. In Unreal this is the Motion Blur Amount on the camera or post process (0.5 is 180 degrees).
- [ ] **Rolling shots:** camera moving at the car's speed, so the car is sharp and the road and background streak. Road speed blur sells speed more than the car.
- [ ] **Wheels:** motion blur on the rims. If the spokes strobe or freeze, switch to a blurred-spoke rim texture or mesh above about 15 km/h on screen.
- [ ] **Suspension:** a little body roll in corners (1 to 3 degrees), dive under braking, squat on launch. A perfectly rigid body looks fake.
- [ ] **Extras:** heat haze behind exhausts and over the road, sparks from a bottoming chassis, tyre smoke on drifts, rain spray behind wheels.

## 10. Flagship render settings (Unreal Engine 5)

Use Movie Render Queue or Movie Render Graph for every flagship still and clip, never a plain screenshot.

| Setting | Stills | Clips |
|---|---|---|
| Output size | Final size or 1.5 to 2 times larger, then scale down | Final size (3840 x 2160 for 4K) |
| Spatial sample count | 4 to 16 | 1 to 2 |
| Temporal sample count | 1 | 8 to 16 (gives smooth, real motion blur) |
| Override anti-aliasing | None when spatial x temporal is 8 or more, otherwise TSR | Same |
| Render warm up count | 32 to 64 | 32 to 64 (no ghosting after cuts) |
| Engine warm up count | 64+ (lets particles, cloth and fog settle) | 64+ |
| Game overrides | Cinematic quality preset, Use LOD zero | Same |
| Lumen (post process volume) | Final Gather Quality 2 to 4, Reflections Quality 2 to 4, Ray Lighting Mode: Hit Lighting for Reflections | Same, if render time allows |
| Output | 16-bit EXR (for grading) plus PNG | ProRes 422 HQ or EXR sequence, then encode |

- Temporal samples above 1 also render a frame before the shot starts, so extend animation and audio tracks backwards.
- **Path tracer** (stills only): for the cleanest key art. Samples per pixel 1024 to 4096 with the denoiser on, max bounces 8 or more, check glass and emissive look right (they can differ from Lumen). Compare against the Lumen version before choosing.
- **Exposure:** manual. Day exterior around EV 13 to 15, night street around EV 0 to 3, studio set by the key light. Only light sources and the sharpest sun glints may clip to white; paint highlights must keep colour.
- **Colour:** keep the default filmic tonemapper, white balance 6500 K for studio and day, slightly cool for night. Grade with a LUT or the post process colour controls after the render, never by changing material colours.
- **Depth of field:** only on detail shots and hero shots with a long lens (aperture around f/2.8 to f/5.6 equivalent). The whole car stays sharp on store and key art stills.
- **Lens extras:** vignette 0.2 to 0.4, chromatic aberration 0 to 0.1, film grain very light (0.05 to 0.15) to hide banding in dark skies.

## 11. Flagship score

Score every flagship render before it goes out. Each line scores 0 (wrong), 1 (OK) or 2 (excellent). Ship at 18 or more, with no 0 on any line.

| # | Check | 2 means |
|---|---|---|
| 1 | Silhouette and class | Reads as Normal, Mid or Super instantly at thumbnail size |
| 2 | Proportions and stance | Sizes match section 1, wheels fill the arches, sits low and planted |
| 3 | Surfaces | One clean, unbroken highlight along the shoulder, smooth zebra |
| 4 | Edges and gaps | Thin continuous edge highlights, even dark gaps, no shimmer |
| 5 | Paint | Base colour, flakes and a sharp wet coat all visible; colour richer at the edges |
| 6 | Glass and interior | Reflection plus a readable cabin, frit band and seals present |
| 7 | Lights | Detailed headlights and rear lights, right colours and brightness, look good on and off, controlled bloom, original light signature |
| 8 | Reflections | Strong contrast, unbroken horizon line, darker lower body, black reflections shape the body |
| 9 | Grounding and sun | Tight dark contact shadow, soft shadow under the car, correct reflection or wet mirror under the car, sun glint placed on purpose |
| 10 | Camera and finish | Right lens and height, clean composition, correct size, no clipping on paint, no artefacts |

Score below 18: fix the lowest lines first, render again, score again.

## 12. Car render checklist

- [ ] Traffic and parked cars use the real body sizes for their type; panel gaps, pillars and glass angles inside the body part table.
- [ ] Rear reads clearly from the chase camera: wide hips, tyres filling the arches, clear rear bands, lights, plate, diffuser and exhausts at real heights.
- [ ] Normal, Mid and Super clearly different at thumbnail size.
- [ ] Sizes match the class tables; overhangs plus wheelbase equal the length; a 1.75 m dummy looks right next to the car.
- [ ] Tyres fill arches, sit flush.
- [ ] Rims sized for the class, tyre outer size unchanged when rims change, spoke edges bevelled, brakes and barrel visible, finish from the rim table, blur when spinning.
- [ ] Carbon weave at real scale and aligned with each part; aero parts sized for the class, mounted, with real thickness.
- [ ] Gloss level chosen from the finish table, with sharp lines in the scene to show it and matte parts next to gloss.
- [ ] Zebra test shows smooth highlights on every big panel.
- [ ] Every edge bevelled to the edge-size table; light-sweep test shows thin, continuous edge highlights; no shimmering at distance.
- [ ] Panel gaps even, the right width for the class, dark inside.
- [ ] Paint shows coloured base, flakes that fade with distance, and a sharp coat reflection; colour gets richer toward the edges.
- [ ] Paint type built with its recipe (solid, metallic, pearl, candy, colour shift, chrome, matte); player colours clamped; liveries original and under the coat.
- [ ] Horizon line in the reflection runs unbroken along the side; lower body darker than the roof; reflections slide when moving.
- [ ] Glass shows reflection and interior; no sorting errors.
- [ ] Day shots: one sun glint placed on a curve; tight contact shadow under every tyre and a soft shadow under the car.
- [ ] Lamp housings detailed; bloom and glow cards don't hide the shape.
- [ ] Headlights and rear lights: every lamp in the parts table present, road-rule colours, brightness from the table, optics pattern visible, good-looking when off, brake, indicator and reverse states animated, beam has a cut-off, rear glow on the road.
- [ ] Car separated from background by rim light and one big reflection.
- [ ] Triangles, textures and slots within BUDGET.md at every LOD.
- [ ] Mobile: max 4 movable lights, reflection captures and car cubemap in place, frame rate checked on the slowest phone.
- [ ] Captures at the right size for where they are going.
- [ ] No real brand names, logos, badges or copied light signatures.
- [ ] Flagship only: hero asset details from section 9 in place, render settings from section 10, flagship score 18 or more with no 0.
