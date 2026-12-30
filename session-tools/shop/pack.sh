D=/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/shop; cd $D/repo; rm -f $D/mod-shop-changed-files.zip
python3 - <<'PY'
import zipfile
F="""src/game/mods.ts
src/game/shopParts.ts
src/game/brakePads.ts
src/game/brakes.ts
src/game/engine.ts
src/game/cars.ts
src/app/(en)/race/Garage.tsx
src/app/(en)/race/ModShop.tsx
src/app/(en)/race/modshop.module.css
src/app/(en)/race/PartIcons.tsx
src/app/(en)/race/shopCats.ts
src/app/(en)/race/shopSpecs.ts
scripts/check-catalogue.mjs
tests/brakepads.mjs
tests/modshop.mjs
package.json""".split("\n")
z=zipfile.ZipFile("../mod-shop-changed-files.zip","w",zipfile.ZIP_DEFLATED)
for f in F: z.write(f)
z.close(); print(len(F),"files")
PY
