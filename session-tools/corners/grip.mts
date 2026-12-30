import { CARS, showroomTune } from "/home/user/wain/src/game/mods.ts";
import { gripAtSpeed } from "/home/user/wain/src/game/grip.ts";
const bends = [["Ras Al-Ard 3.06 km", 164], ["start-finish", 211], ["2.73 km", 320]] as const;
const pick = ["black-demon", "zeta-300-gtr", "sahara-v12", "falcon-720", "kaiju-r", "zeta-300", "hawally-2t", "jahra-pickup", "sharq-hatch", "wain-special"];
for (const id of pick) {
  const car = CARS.find((c: any) => c.id === id) as any; if (!car) continue;
  const t = showroomTune(id) as any;
  const topMs = (t.topSpeedKmh ?? car.topSpeedKmh) / 3.6;
  const ga = t.gripAccel ?? car.gripAccel, df = t.downforce ?? car.downforce ?? 0;
  const line = bends.map(([n, R]) => {
    // the speed the car can hold: v^2 = a(v) * R, a(v) = grip at speed v (friction limit)
    let v = 20; for (let i = 0; i < 30; i++) v = Math.sqrt(gripAtSpeed(ga, df, v) * R);
    return `${n}: ${(v * 3.6).toFixed(0)} km/h`;
  });
  console.log(id.padEnd(14), `top ${(topMs * 3.6).toFixed(0).padStart(3)}  grip ${ga.toFixed(1)} + df ${df}`, "|", line.join("  "));
}
