# The icon set

On a 24-unit grid with 2px rounded strokes (1.5 until 23 December), in four files:

| File | What is in it |
|---|---|
| `src/components/icons.tsx` | the outlines many pages draw. Every page downloads this file whole |
| `icons-rare.tsx` | the outlines one or two pages draw, and at its end what is true of a place, in two colours. Its header says what may never go in it |
| `icons-category.tsx` | the kinds of place, in two colours: `CategoryIcon` draws them |
| `icons-tabs.tsx` | the tab you are on, solid: `AppTabBar` draws them |

The 52 places' own drawings are `PlaceIcon.tsx`, on a 48 grid: in colour on a result
row, an outline on a map pin (`npm run audit:place-icons`). On a card and on the place's
page `PlaceDrawing.tsx` stands the same drawing on a line as wide as the box, with the
sea under it (`npm run audit:hero` holds the two to one another).

```
npm run audit:icons
```

Renders every icon in a browser, measures it, and writes a contact sheet to
`docs/icons.png`. It exits 1 on anything out of line, since 23 December: it only
ever printed, so a scan with six things to look at in it was a green scan.

## Two colours, and a solid tab, 23 December

The owner asked for better icons five times. What he liked was the drawings on the
cards: a black line, the sun, one part in the sea's blue. The signs around them were
thin and colourless and could have been any site's. So:

- **The kinds of place speak the drawings' language.** The outline is
  `currentColor`, because the same picture stands on a white chip and, chosen, on a
  black one. The fills are fixed, the sun and the sea and nothing else: red is the
  logo's and the pins'. A black mark (the seeds on the bun) may lie on a fill and
  nowhere else, clear of the outline: off the fill it is gone on the black chip, and
  across the line it cuts it. They are drawn for 20 to 24px, and hold at 16.
- **What is true of a place is drawn the same way**, with one colour or both: Coins
  (a price tag), Cool, Outdoors, Both, Kids, Shisha, Parking. They stand in one row
  with its kind, and as plain black lines beside it the row was two sets.
- **The line is black wherever the chip is white**, though the word beside it may be
  grey: `text-ink-900` until the chip is chosen.
- **The tab you are on is solid**, on its sun. Each is its outline twin filled, so
  nothing moves when one turns into the other, and what was drawn inside it is cut
  out in the sun, inside the shape.
- **Eighteen signs the site had no picture for**: Recent, Trend, Best, Near, Cool,
  Outdoors, Both, Kids, Shisha, Parking, Closed, Cup, Keypad, Headset, Transfer,
  Repeat, Hold, Fill.
- **Redrawn because they read weakly at 16px**: Sparkle's small stars are solid (one
  was a blob with a pinhole), the ticket has three dots for its tear, Open's box
  stops short of its arrow, Locate has a dot the size of a person, Home has an arch
  for a door, WhatsApp's handset is solid as WhatsApp's own is.

A fill is written as a style (`fill: var(--color-sun-300)`), not a class: the phone
app and the Figma sheet take the icons out of a page that has no stylesheet.
`scripts/lib/theme-tokens.mjs` turns the tokens into colours for them.

**On the site the two fills are red since 1 January 2027** (white first, red second):
`var(--art-sun, …)` and `var(--art-sea, …)` are pink and red there, set in
`src/app/styles/cards-and-icons.css`, and inside a red chip the water turns blush.
The app and the Figma sheet have no such rule and keep the sun and the sea.

**The small icons' second fill is a lighter red than the water** (`--art-mark`, coral-400),
since the owner's «improve icons» the same day. Filled with the logo's red, the black line on
it was 3.4:1, and at 20px the tower, the masks and the dallah were dark blobs; lighter, it is
5.9:1. The air conditioner has its own name (`--art-cool`, blush): red said heat. The big
drawings keep the full red, and the water lines with them. `tests/colours.test.mjs` holds
both, and `tests/icons-in-place.test.mjs` that a map pin's drawing is as heavy as its size
calls for: the pins sized theirs `size-[20px]`, which `PlaceIcon` could not read, so every
pin was drawn thinner, as if 40px across.

### Shown to somebody who had not been told the names

The sheet can only be judged by whoever drew it, and he knows what each one is. So a
second person was shown the drawings with no names, the same day, and said what they
saw. This is what was drawn again because of it:

| Icon | What they saw | What it is now |
|---|---|---|
| Cutlery | a yellow three-pin plug and a sail | the tines run into the bowl, the blade has a straight edge |
| Both | a house with a hook and three crumbs; the weather | a blue house, and a whole sun behind its roof |
| Tower | lollipops by the sea, and a fourth ball | the sun is a disc behind them, and each spire runs on above its spheres |
| Shisha | a flask; a man beside a wheelchair | the tray is up under the bowl, the vase is blue |
| Shouq | a boy in a cap | her hair is parted at the side and hangs past her chin |
| Cool | steam | snow under the unit |
| Coins | two rings and an «i» | a price tag |
| Family | a third head, or a ball | no sun; the child is the yellow |
| Sparkle, New | the first «new» or «AI», the second «featured» | they changed places: Sparkle is «new», and the other is Best |
| MapSolid, HomeSolid | three books on a shelf; yellow hanging out of the door while the pill turns | folds and door stay inside the shape |
| Pause, EndCall | two doors, a moustache | solid, as on every player and phone |
| Repeat | a swap | the replay mark |
| Closed | a picture frame, a battery | a bigger cross, a shorter string |

And on the place page the season has the calendar: a sun says summer, and most places
that name a season name the cold one.

Kept, though they were slow to read alone: Transfer, Hold, Open, Fill, Near and Grid.
Each is only ever beside its word, or is the mark every phone uses for it. Globe
stays the heaviest outline, because with a line fewer it is a ball.

## The second half, 22 December

Twenty more, approved from a sheet: WhatsApp, Share, Calendar, Copy, Filter,
Mic, MicOff, EndCall, Menu, Open, Info, Edit, Trash, Camera, Ticket, People,
Retry, Plus, Minus, Chevron. Six are on the pages, each on a button that had
no icon or borrowed one: the calendar button used the clock, directions used
the arrow every in-site link has, and hanging up was IconPhone turned 135
degrees. The rest wait for a use, and cost the site nothing until then.

`icons-rare.tsx` holds the ones only one or two pages draw, so the others do not
download them. Its header says what may never go in it.

## One path, not two (history — the wash is gone)

The wash used to be a second copy of the same path stacked underneath the
outline — the same `d` string written out twice, once filled and once stroked.

`fill-opacity` is a separate attribute from `opacity`, so a single path can
carry a 15% fill *and* a full-strength stroke. Same picture, and:

- **107 SVG nodes → 87** across the set, on every page that renders an icon;
- the two halves can no longer drift apart, because there is only one of them.

That second point was not hypothetical. IconPalm's wash had ended up 0.6 units
off its own outline and the icon rendered as a smear.

When the wash went, two shapes turned out to have been closed by their fill
alone: the knife's blade (its straight edge was never stroked) and the
dishdasha place mark (one outline and a placket). The blade is a closed path
now and the robe has cuffs. Any fill that comes back should be checked the
same way — take it off and look at what is left.

## What the audit measures, and why

**Each family has its own rule.** One rule for all four could only be a loose one.

**Size is judged on area, not height.** Height was the obvious measure and it
was wrong: a car and a speaker are wider than they are tall, and forcing either
to the height of a clock face turns the car into a van. What makes one icon
look a different size from its neighbours is how much ink it puts down, so
that is what is checked — against the middle of its own family, with a generous
30% band. This is for catching the glaring, not for tuning. A filled one (Star,
PinSolid, Pause, Play, EndCall) is held to how black the set is instead: a solid star
in the box of a clock is twice as black as the clock.

**Nothing is wider than 20.6 units, line and all.** In a row the wide ones are the
ones seen: the towers and the palm stood on 21.2 of water among neighbours of 19.

**Centring is checked on everything.** A glyph a unit off the grid's centre
looks dropped or floating next to the text it sits beside.

**An outline has the set's line and no colour of its own.** Every line is 2, and
how much of the box is line stays within half of the set's middle: a blot or a
hairline is outside it.

**A kind of place shows both its colours.** They are counted in pixels, because a
dot of blue in a black ring is a black ring: the dallah's lid was 2.4% of its box
before it was drawn bigger, and 3% is the least that shows. A fact needs one of them.
No third colour, and no black mark off its fill or across the outline.

**A solid tab is seen at arm's length**, where an icon is a smudge of some
darkness, so it is measured as one, in the bar's own colours: at least half as dark
again as its outline. The bar used to draw the same outline in black on the sun,
which is 1.2 times. The new ones are 1.7 to 2.5. And its yellow stays inside it: the
pill under it takes 200ms to turn, and for that long whatever ran past the edge hung
out.

**Some marks are meant to be short**, and the audit knows which. A horizontal
arrow drawn to the full 17 units would tower over its label; a tick and a cross
are read as gestures rather than objects and are conventionally smaller. They
carry a reason in the report instead of a warning. Flagging them taught the
tool to cry wolf, which is how a real outlier gets scrolled past.

## What the first run found

Thirteen problems, all invisible from reading the file:

| Icon | Was |
|---|---|
| Palm | wash 0.6 units off its outline; five fronds merged into a black smear |
| Star | 2.2 units left of centre — visible in a rating row, where it repeats five times |
| Sparkle | 1.8 units right of centre |
| Sun | rays reached 2.6–21.4, making it 36% heavier than anything beside it |
| PinSolid | 18% taller than the set |
| Locate | the largest box in the set, purely from over-long crosshair arms |
| Car, Masks | both sitting a unit low |
| Instagram | its corner dot was a stroked `r=0.4` circle, so the 1.8 stroke rendered it three times the size it claimed |

Two more came from looking at the contact sheet rather than the numbers, which
is why the sheet exists:

- **Palm**, redrawn once, was still wrong. Its fronds were closed shapes about
  two units across, and a 1.8 stroke centred on a two-unit shape fills it in
  completely — four of them merged into one canopy that read as a mushroom.
  They are open strokes now.
- **Cutlery** had a two-tined fork, which reads as a tuning fork. It has three.


## Accessibility

Every icon is `aria-hidden`, so an icon beside a label is not read out twice.
That makes an icon-only button a control with no accessible name unless it
carries an `aria-label` — checked across the home, explore, search, place,
orders, queue, add, about and admin pages, and every one of them has a name.
