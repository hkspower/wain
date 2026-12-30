// THE PRODUCT GRID, one for every page (owner, 2026-12-22: "make all products grid same universal for all website").
//
// Columns, the same on the shop, the home page, the wishlist and the related row of a product:
//   compact (the default): 2 on a phone, 3 from 768 px, 4 from 1024 px, 5 from 1536 px, 6 from 1800 px
//   large (the shop's own switch): 1, 2, 3, 4 on the same breakpoints
// The gap is the same everywhere: 1rem between columns, 2.5rem between rows.
//
// rowFit: a page that shows ONE row of products (the home page) passes it. The grid then draws exactly as many cards as it has
// columns at each width, so a row is never left half full. The rule is in index.css (PRODUCT GRID 1222).
const COLS = {
  compact: 'grid-cols-2 min-[600px]:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 min-[112.5rem]:grid-cols-6',
  large: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4',
}

export default function ProductGrid({ ref, layout = 'compact', rowFit = false, className = '', children, ...rest }) {
  return (
    <div
      ref={ref}
      data-card-layout={layout}
      data-row-fit={rowFit || undefined}
      className={`universal-grid relative grid gap-x-4 gap-y-10 ${COLS[layout] ?? COLS.compact} ${className}`}
      {...rest}
    >
      {children}
    </div>
  )
}
