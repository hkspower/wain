import fs from "node:fs";
import { PAINTS } from "/home/user/wain/src/game/paints.ts";
const mods = fs.readFileSync("/home/user/wain/src/game/mods.ts", "utf8");
const parts = new Map<string, { name: string; ar: string; price: number }>();
for (const m of mods.matchAll(/\{ id: "(paint-[a-z0-9-]+)", cat: "paint", name: "((?:[^"\\]|\\.)*)", ar: "((?:[^"\\]|\\.)*)", price: (\d+)/g))
  parts.set(m[1], { name: m[2], ar: m[3], price: +m[4] });
const q = (s: string) => "'" + s.replace(/'/g, "''") + "'";
const rows: string[] = []; const miss: string[] = []; let i = 0;
for (const p of PAINTS) {
  const pr = parts.get(p.id);
  if (!pr) { miss.push(p.id); continue; }
  i++;
  rows.push(`  (${q(p.id)}, ${q(pr.name)}, ${q(pr.ar)}, ${q("#" + p.hex.toString(16).padStart(6, "0"))}, ${pr.price}, ${i})`);
}
const sql = `-- 004_colours: the paint colours the game sells, with their hex and price.
-- Seeded from paints.ts (hex) and the paint parts in mods.ts (names and prices).

CREATE TABLE paint_colours (
  id       text PRIMARY KEY,
  name     text NOT NULL,
  name_ar  text NOT NULL,
  hex      text NOT NULL CHECK (hex ~ '^#[0-9a-f]{6}$'),
  price    int  NOT NULL CHECK (price >= 0),
  sort     int  NOT NULL
);

INSERT INTO paint_colours (id, name, name_ar, hex, price, sort) VALUES
${rows.join(",\n")};
`;
fs.writeFileSync("/home/user/wain/server/backend/migrations/004_colours.sql", sql);
console.log("rows", rows.length, "missing", miss);
