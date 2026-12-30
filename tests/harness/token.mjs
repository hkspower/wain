/**
 * What a colour of theme.css comes to on a page, as the browser writes one
 * down: `await token(page, 'sand-100')` → 'rgb(253, 246, 230)'.
 *
 * A suite asks whether an element has the control edge, or the sun's ground,
 * and not what those are this month: the numbers typed into three files went
 * red together on 22 December, when the palette changed and nothing was wrong.
 */
export const token = (page, name) =>
  page.evaluate((n) => {
    const e = document.body.appendChild(document.createElement('i'));
    e.style.color = `var(--color-${n})`;
    const colour = getComputedStyle(e).color;
    e.remove();
    return colour;
  }, name);
