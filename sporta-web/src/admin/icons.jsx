// Admin-only icons that the storefront's set (src/components/icons.jsx) does
// not have. That file belongs to the shop and every page imports it, so an icon
// only the admin needs is drawn here instead: same 24x24 stroke grid, same
// stroke width and caps, so the tab bar cannot tell them apart.

const Svg = ({ children, size = 20, stroke = 1.75, className = '', ...rest }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={stroke}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
    focusable="false"
    {...rest}
  >
    {children}
  </svg>
)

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

// Four tiles: the catalogue, a grid of products.
export const IconGrid = (p) => (
  <Svg {...p}>
    <path d="M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z" />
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
