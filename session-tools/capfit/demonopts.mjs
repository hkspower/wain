import { pathToFileURL } from "node:url";
const { CARS } = await import(pathToFileURL(`${process.cwd()}/src/game/mods.ts`).href);
const record = CARS.find((c) => c.id === "black-demon");
console.log(JSON.stringify({ body: record.color, style: record.style, kit: record.kit, raceKit: record.kit === "attack", finish: record.finish, lengthM: record.lengthM, tint: record.glass?.tint, tintFilm: record.glass?.film, rims: record.rims, livery: record.livery, trike: record.trike }));
