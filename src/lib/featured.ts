/** The car the website and the showroom lead with. Display only: it is not
 *  the starting car and changes no gameplay or save data. */
export const FEATURED_CAR_ID = "black-demon";

/** Moves the featured car to the front, keeping the rest in order. */
export function featuredFirst<T extends { id: string }>(list: readonly T[]): T[] {
  const i = list.findIndex((c) => c.id === FEATURED_CAR_ID);
  return i <= 0 ? [...list] : [list[i], ...list.slice(0, i), ...list.slice(i + 1)];
}
