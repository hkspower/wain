// Admin-only icons that the storefront's set (src/components/icons.jsx) does
// not have. That file belongs to the shop and every page imports it, so an icon
// only the admin needs is drawn here instead: same 24x24 grid, same line weight
// (it follows the size) and the same round corners, so the menu cannot tell them apart.
import { Svg } from '../components/icons'

// Two people: customer profiles are accounts, plural.
export const IconUsers = (p) => (
  <Svg {...p}>
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </Svg>
)

// The same drawings as the set's outline icons, each in one path: the admin
// shell is a single chunk with a size budget (profiles-split), so every element
// here costs bytes that every admin visitor downloads.

// A house: the overview, the first screen.
export const IconHome = (p) => (
  <Svg {...p}>
    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 22V12h6v10" />
  </Svg>
)

// Four tiles: the catalogue, a grid of products (the shop's own grid icon).
export { IconViewGrid as IconGrid } from '../components/icons'

// A camera: Instagram, in line like the rest of the menu (the filled mark is for the shop's links).
export const IconInstagram = (p) => (
  <Svg {...p}>
    <path d="M7.5 3h9A4.5 4.5 0 0 1 21 7.5v9a4.5 4.5 0 0 1-4.5 4.5h-9A4.5 4.5 0 0 1 3 16.5v-9A4.5 4.5 0 0 1 7.5 3zM12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 1 0 0-7.6M17 7h.01" />
  </Svg>
)

// A price tag: the brands the shop sells.
export const IconTag = (p) => (
  <Svg {...p}>
    <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82zM7 7h.01" />
  </Svg>
)

// A megaphone: promotions.
export const IconMegaphone = (p) => (
  <Svg {...p}>
    <path d="M3 11l18-5v12L3 14v-3zM11.6 16.8a3 3 0 1 1-5.8-1.6" />
  </Svg>
)

// A percent sign: discounts.
export const IconPercent = (p) => (
  <Svg {...p}>
    <path d="M19 5L5 19M6.5 4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5M17.5 15a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5" />
  </Svg>
)

// Three sliders: settings.
export const IconSliders = (p) => (
  <Svg {...p}>
    <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
  </Svg>
)

// A handset: the call log (Calls). Same drawing as the admin's phone button, in the shell's own file.
export const IconPhone = (p) => (
  <Svg {...p}>
    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
  </Svg>
)
