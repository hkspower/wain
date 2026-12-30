"use client";
// TEST PAGE, my copy only: the garage without the race behind it.
import { useEffect, useState } from "react";
import Garage from "../race/Garage";
import { EXCLUSIVE_CATS, clampTint, editBuild, fitPart, loadGarage, saveGarage, type GarageState } from "@/game/mods";
export default function Page() {
  const [g, setG] = useState<GarageState | null>(null);
  useEffect(() => setG(loadGarage()), []);
  const put = (f: (x: GarageState) => void) => { const x = loadGarage(); f(x); saveGarage(x); setG(x); };
  if (!g) return null;
  return (
    <div className="comfort-scope fixed inset-0 z-[999] bg-night-950 text-white">
      <Garage garage={g} onClose={() => { document.title = "closed"; }} onBuyCar={(id) => put((x) => { x.car = id; })} onSellCar={() => {}}
        onBuyPart={(p, c) => put((x) => { const b = editBuild(x, c); if (!b.owned.includes(p.id)) { if (x.kd < p.price) return; x.kd -= p.price; b.owned.push(p.id); if (EXCLUSIVE_CATS.has(p.cat)) (b.equipped as Record<string, string>)[p.cat] = p.id; } })}
        onFitPart={(p, c, on) => put((x) => { fitPart(editBuild(x, c), p, on); })}
        onTint={(c, n) => put((x) => { editBuild(x, c).tint = clampTint(n); })} />
    </div>
  );
}
