# Main menu: UX and UI pass

## Status

The code changes are done and checked as far as the machine allowed.
The browser checks were NOT run, so there are no before or after screenshots yet.

The machine stayed loaded from about 01:50 to 03:15 UTC: load between 11 and 16,
with other agents' browser tests running. The rule for starting a browser
(no test processes running, load under 8, 4 GB free) was never met at the same
time. The scripts for those checks are ready (see "Not run").

## What changed

Two files. Paths are relative to the project.

### src/app/(en)/race/RaceClient.tsx

- **Controller on the main menu.** The menu had no gamepad support. The D-pad
  and the left stick now move the selection, and the bottom face button (A, or
  the cross on PlayStation) runs the selected row. It uses edge detection, so a
  held button is one press, and it stops while any overlay is open. The same
  approach is used in Garage.tsx.
- **Footer hint.** With a controller connected it reads "D-pad or stick to
  choose · A to select", using the pad's own label. Otherwise it keeps the
  keyboard wording.
- **Scroll to the selection.** Arrow keys and the pad bring the selected row into
  view. On a short screen the list runs past the fold.
- **A hint on every row.** SETTINGS, HOW TO PLAY, CREDITS and REGISTER had their
  hint text in the code but never showed it. On a phone there is no hover, so
  those rows said nothing about what they do.
- **Tier rule.** A thin line sits before the quiet group (SETTINGS and below).
- **Enter.** The keyboard handler stops the row's own Enter activation, so the
  row is not run twice (from code reading; not reproduced in a browser). It also
  does nothing when focus is on another control, such as the Settings gear or
  the Online hub link. Before this, Enter on the gear also started the race
  behind it (from code reading; not reproduced).
- **Focus leaves the row before it runs.** A row that keeps focus after it opens
  an overlay keeps it under that overlay. A later A or Enter inside the overlay
  could press the hidden row again.
- **Arabic.** CONTINUE now shows كمّل ("keep going", Gulf). START ENGINE keeps يلا.
  Before, CONTINUE showed يلا ("let's go"), which fits a first start, not a career
  in progress.
- **HOW TO PLAY hint.** "The flash, the battle, the SP bar" became "Driving,
  drift, flashing rivals and SP". The old line named things and did not say what
  the row does.
- **Online hub link.** Its tap area is 44 px tall now (it was about 15 px).
- **Driver badge.** Gets role="img", so its label is read by screen readers.
- **Label and Arabic stay on one line.** Only the hint can wrap.

### src/app/globals.css

- Focus ring on menu rows for keyboard and pad focus: white, the same as the
  site's rings. The light comfort set uses a dark ring.
- `.menu-item.is-break`: the tier rule.
- Hints are no longer hidden on landscape phones. The short-screen rule used to
  set `display: none` on every hint at max-height 620px, which is the 844x390
  landscape phone. It now only reduces padding and line height.
- Minor-row hints are a step quieter. Light comfort set gets its own colours.

## What a player will notice

- A controller works on the main menu: D-pad or stick to move, A to start the
  selected row.
- Every row has a line under its name, including in landscape.
- A thin rule separates START ENGINE, GARAGE and CRUISE ONLINE from the quiet
  items.
- Keyboard focus shows a ring.
- Enter on the Settings gear opens Settings without starting the race.
- CONTINUE reads كمّل.
- The menu is taller. The four minor rows gain a hint line, which is about 80 px
  on a 390 px wide phone (estimate). START ENGINE or CONTINUE stays where it was,
  because nothing above it changed. On a 844x390 phone the list scrolls more, and
  it follows the selection.

## Not changed, on purpose

- Items, their order, their keys and their labels. START ENGINE, CONTINUE,
  GARAGE, CREDITS and the others keep the exact text the tests click.
- The amber on level, balance and prize sits next to START ENGINE and may compete
  with it. I did not change it without a screen to judge it.
- Hints stay in English. The Arabic on the menu is the item names. Arabic hints
  would be a copy decision for the owner.
- Onboarding.tsx is untouched.

## Checks run

- Syntax parse of RaceClient.tsx with the project's TypeScript: clean. This is
  not a type check.
- Brace balance of globals.css: 445 open, 445 close.
- `npm run check:arabic`: passed (763 Arabic literals).
- `npm run check:english`: passed.
- `npm run check:arabic:grammar`: its rules pass. It lists vowel-mark notes in
  src/lib/i18n.ts and src/lib/places.ar.ts, not in the menu.
- `npm run check:ui`: passed (no emoji).

## Not run

- `npx tsc --noEmit -p .`: a full type check. It is a heavy job, so it waited for
  the load to fall, and that did not happen.
- Browser: before and after screenshots at 390x844, 844x390 and 1280x720, at
  pixel ratios 1 and 2. The script is `scratchpad/menu/shots.mjs`. Run it once
  against a dev server of `scratchpad/menu/before` and once against
  `scratchpad/menu/repo`, both on port 3071. It also writes metrics: row heights,
  hint visibility, overflow and wordmark position.
- Keyboard and gamepad pass: `scratchpad/menu/keys.mjs`. It fakes a standard pad,
  checks the arrow keys, the wrap, the focus ring, the D-pad, the stick, A on
  GARAGE, B to close, and that Enter on the gear does not start the race.
- `tests/menu.mjs` and the other menu tests. They run against localhost:3000,
  which is another agent's server, so I did not use it. I kept every label and
  selector they use: `text=START ENGINE`, `text=GARAGE`, `text=CREDITS`,
  `aria-current`, the `nav[aria-label='Main menu']` landmark, and the button
  order. Running them on port 3071 would need a port change in a copy of the test.

## Not verified on screen

- The landscape layout with hints back, and whether the list needs scrolling on
  844x390.
- The focus ring against the amber primary row.
- The wordmark's position against the menu at every size. It is in normal flow,
  so overlap is unlikely, but I have not looked.
- The controller code has not been tried on a real pad. It follows the Standard
  Gamepad mapping that Garage.tsx already uses.

## Owner's uncommitted changes

When the copy was made, /home/user/wain had uncommitted changes to both files
(`git status` shows M). The zip holds the full files, built on that state. If
the owner has edited these files since, merge with `menu-changes.diff` instead of
replacing whole files.

## Files

- `scratchpad/menu/menu-changes.zip`: the two changed files, paths relative to the project.
- `scratchpad/menu/menu-changes.diff`: the same changes as a diff against the copy's starting state.
- `scratchpad/menu/REPORT.md`: this report.
- `scratchpad/menu/shots.mjs` and `scratchpad/menu/keys.mjs`: the checks to run once the machine is free. Not in the zip.
- `scratchpad/menu/before`: the starting state (pristine files), for the BEFORE shots.
- `scratchpad/menu/repo`: the changed copy, for the AFTER shots.
