// The website's name and copy, in one place. The pages read it from here so
// the name cannot drift between the header, the footer and the page titles.
export const SITE = {
  name: "Night Racers",
  nameAr: "متسابقو الليل",
  tagline: "The Gulf Road, after dark.",
  description:
    "Night Racers is a night street racing game on Kuwait's Gulf Road. Race rivals from Salmiya to the Towers, build the car that beats them, and see the city after dark.",
} as const;

/** The copyright line, shown on the website footer and on the game's
 *  settings and loading screens. One source, so the year and the holder
 *  cannot differ between them. */
export function copyrightLine(year: number = new Date().getFullYear()): string {
  return `© ${year} ${SITE.name}. All rights reserved.`;
}
