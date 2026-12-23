// The shop's icons — stroke-based, 24×24, currentColor.
// Inline SVG (no dependency, no bundle cost) so icons stay crisp at any DPI,
// inherit text colour, and render identically on every OS (emoji do not).
//
// ONE SET (ICONS 1223b). The drawings are the masters in /brand/iconset: the bag with the Sporta swoosh, the truck with
// its speed lines, the arrows with their trailing dash. scripts/build-shop-icons.mjs copies them into ./iconset.js and
// the suite holds that copy to the masters. The phone app is generated from the same files, so a bag is the same bag
// in the shop, in the app and in the back office's menu. Before this the React shop carried stock drawings of its own.
// The few icons with no master are drawn here by hand in the same style (the list view, the speaker, stop, the
// assistant's bubble), and the three companies' marks are their own official shapes.
//
// ONE SIZE SCALE. An icon is drawn at one of four sizes, by what it is for:
//   16  inside a line of words or a button's label: the tick of a list, the arrow after a link, "+" and "−", a lock
//       beside the small print
//   20  a control's own picture, and the picture that leads a row: the heart, the bin that removes a line, the slider's
//       arrows, a select's chevron, the truck beside "Delivered within 24 hours"
//   24  the page's chrome: the bag in the header, the cross that closes a sheet, the mark on a contact card
//   40 and up  a mark that IS the message: the tick of the confirmation page, the bag of an empty bag
//
// ONE MEANING, ONE DRAWING. The masters say what each drawing stands for (their <title>): the bin takes a line out of
// the bag and the cross closes a sheet, so the two are no longer the same picture; the ruler is the size guide.
//
// DIRECTION. A drawing that points or travels follows the page: it is mirrored when the page reads right to left. Each
// of them mirrors ITSELF (`dir` below), so no page can forget (the home page's offer arrow had): the forward arrow, the
// back arrow, the corner arrow of a tile, the truck (it drives the way the page reads) and the return (a turn back).
// The chevron, the tick, the cross and the rest point no way.
import { ICONSET } from './iconset'

// ONE LINE WEIGHT AT EVERY SIZE (ICONS 1223). A fixed 1.75 on the 24 grid is drawn 1.2 px thick at 16 px and 2 px at 28, so the small icons
// looked faint beside the big ones. The weight follows the size instead: 1.5 px on the screen at 16, 1.6 at 20, 1.75 at 24, 1.9 at 28.
const weight = (size) => Math.round((1.5 + (Math.max(14, size) - 16) * 0.032) * (2400 / size)) / 100

// `bold`: a mark drawn in ink ON a filled orange disc (the tick of a finished step, the arrow of a tile). A dark line on a
// bright ground reads thinner than the same line in white on charcoal, so it is drawn a fifth heavier.
export const Svg = ({ children, size = 20, bold = false, stroke = Math.round(weight(size) * (bold ? 120 : 100)) / 100, className = '', ...rest }) => (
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

// A master as a component. `shrink-0` is part of every icon: a row that runs short of room must squeeze its words, never
// its picture (measured: a 18px truck drawn 17.3px wide and a lock 16.5px wide beside a long line on a phone).
// `dir` marks a drawing that points or travels: it is mirrored when the page reads right to left.
const shapes = (name) => ICONSET[name].map(([Tag, attrs], i) => <Tag key={i} {...attrs} />)
const fromSet = (name, { dir = false } = {}) => {
  const Icon = ({ className = '', ...p }) => (
    <Svg {...p} className={`shrink-0 ${dir ? 'rtl:-scale-x-100 ' : ''}${className}`} data-icon={name}>
      {shapes(name)}
    </Svg>
  )
  Icon.displayName = `Icon(${name})`
  return Icon
}

// A company's own mark: filled, in its official shape (Simple Icons, CC0), so it is recognised at a glance.
const Mark = ({ d, size = 20, ...rest }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" {...rest}>
    <path d={d} />
  </svg>
)

// The Sporta S, traced from the master logo (brand/logo/s-mark.svg). The icon files used to hold a copy cut flat on its right side.
// `size` is the height; it is never mirrored.
export const SportaMark = ({ size = 32, ...rest }) => (
  <svg xmlns="http://www.w3.org/2000/svg" height={size} width={Math.round(size * 66.9) / 100} viewBox="0 0 146.8 219.3" fill="#FF7B17" aria-hidden="true" focusable="false" {...rest}>
    <path d="M135.3 1.2C57.3 36.3 7.5 67.7 1.2 85.7C-4.9 103.1 12.4 116.9 48.8 123.6C50.9 124 53.7 124.4 58.5 125C80.9 127.9 94.7 129.9 99.5 131.1C113 134.5 116.1 140.8 108.8 149.9C98.1 163.3 62.7 185.8 12.3 211.3C6.8 214 6.6 214.1 6.2 214.9C5.3 216.8 6.5 219.3 8.4 219.3C9.6 219.3 32.5 208.6 50.6 199.6C107.7 171.2 140.8 148.1 145.7 133.5C150.6 118.6 139.2 106.7 113 99.2C105 96.9 98.9 95.7 88.1 94.3C49.9 89.4 43.1 88 38.1 84.5C29.1 78.1 35.5 67.9 58.8 51.6C76.1 39.4 105.9 22.3 136.3 7.2C140.9 4.9 141.5 4.1 140.7 1.8C140-.3 138.8-.4 135.3 1.2Z" />
  </svg>
)

export const IconBag = fromSet('bag')

// The wishlist heart: an outline, filled once the piece is saved.
export const IconHeart = ({ filled = false, className = '', ...p }) => (
  <Svg {...p} className={`shrink-0 ${className}`} fill={filled ? 'currentColor' : 'none'} data-icon="heart">
    {shapes('heart')}
  </Svg>
)

export const IconSearch = fromSet('search')
export const IconGlobe = fromSet('globe')
// Delivery. It drives the way the page reads, its speed lines behind it.
export const IconTruck = fromSet('truck', { dir: true })
// Inventory: a carton, seams and all.
export const IconBox = fromSet('box')
export const IconImage = fromSet('image')
// A return or an exchange: a turn back, against the way the page reads.
export const IconReturn = fromSet('returns', { dir: true })
export const IconLock = fromSet('lock')

export const IconInstagram = (p) => (
  <Mark {...p} d="M12 0C8.74 0 8.333.015 7.053.072 5.775.132 4.905.333 4.14.63c-.789.306-1.459.717-2.126 1.384S.935 3.35.63 4.14C.333 4.905.131 5.775.072 7.053.012 8.333 0 8.74 0 12s.015 3.667.072 4.947c.06 1.277.261 2.148.558 2.913.306.788.717 1.459 1.384 2.126.667.666 1.336 1.079 2.126 1.384.766.296 1.636.499 2.913.558C8.333 23.988 8.74 24 12 24s3.667-.015 4.947-.072c1.277-.06 2.148-.262 2.913-.558.788-.306 1.459-.718 2.126-1.384.666-.667 1.079-1.335 1.384-2.126.296-.765.499-1.636.558-2.913.06-1.28.072-1.687.072-4.947s-.015-3.667-.072-4.947c-.06-1.277-.262-2.149-.558-2.913-.306-.789-.718-1.459-1.384-2.126C21.319 1.347 20.651.935 19.86.63c-.765-.297-1.636-.499-2.913-.558C15.667.012 15.26 0 12 0zm0 2.16c3.203 0 3.585.016 4.85.071 1.17.055 1.805.249 2.227.415.562.217.96.477 1.382.896.419.42.679.819.896 1.381.164.422.36 1.057.413 2.227.057 1.266.07 1.646.07 4.85s-.015 3.585-.074 4.85c-.061 1.17-.256 1.805-.421 2.227-.224.562-.479.96-.899 1.382-.419.419-.824.679-1.38.896-.42.164-1.065.36-2.235.413-1.274.057-1.649.07-4.859.07-3.211 0-3.586-.015-4.859-.074-1.171-.061-1.816-.256-2.236-.421-.569-.224-.96-.479-1.379-.899-.421-.419-.69-.824-.9-1.38-.165-.42-.359-1.065-.42-2.235-.045-1.26-.061-1.649-.061-4.844 0-3.196.016-3.586.061-4.861.061-1.17.255-1.814.42-2.234.21-.57.479-.96.9-1.381.419-.419.81-.689 1.379-.898.42-.166 1.051-.361 2.221-.421 1.275-.045 1.65-.06 4.859-.06l.045.03zm0 3.678c-3.405 0-6.162 2.76-6.162 6.162 0 3.405 2.76 6.162 6.162 6.162 3.405 0 6.162-2.76 6.162-6.162 0-3.405-2.76-6.162-6.162-6.162zM12 16c-2.21 0-4-1.79-4-4s1.79-4 4-4 4 1.79 4 4-1.79 4-4 4zm7.846-10.405c0 .795-.646 1.44-1.44 1.44-.795 0-1.44-.646-1.44-1.44 0-.794.646-1.439 1.44-1.439.793-.001 1.44.645 1.44 1.439z" />
)

export const IconTikTok = (p) => (
  <Mark {...p} d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
)

export const IconWhatsApp = (p) => (
  <Mark {...p} d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
)

export const IconMail = fromSet('envelope')
export const IconClock = fromSet('clock')
export const IconChevronDown = fromSet('chevron-down')
// The cross closes a sheet or a dialog. Taking a line out of the bag is the bin (IconTrash).
export const IconClose = fromSet('close')
export const IconTrash = fromSet('trash')
export const IconPlus = fromSet('plus')
export const IconMinus = fromSet('minus')
// "Go": the arrow points the way the page reads (to the left in Arabic), its dash trailing behind it.
export const IconArrowRight = fromSet('arrow-right', { dir: true })
// "Back": against the way the page reads (to the right in Arabic).
export const IconBack = fromSet('arrow-left', { dir: true })
// The corner arrow of a tile: up and onward, so it leans the way the page reads.
export const IconArrowUpRight = fromSet('arrow-up-right', { dir: true })
export const IconCheck = fromSet('check')

export const IconStar = ({ filled = true, className = '', ...p }) => (
  <Svg {...p} className={`shrink-0 ${className}`} fill={filled ? 'currentColor' : 'none'} data-icon="star">
    {shapes('star')}
  </Svg>
)

// Sporta AI in the top bar (AI ICON 1217): a speech bubble with a spark inside. The bubble says "a conversation", the spark says
// "the assistant", and both are drawn in the bag's and the globe's line style (24 grid, round joins), so the row reads as one set.
// The earlier glyph was two thin stars with no outline: it was the weakest icon in the row and nothing in it said "chat".
// The spark is FILLED and sized to the bubble's body (8 of the 24 units tall, centred on it): at 22 px the old outline star
// was about 4 px across and disappeared next to the bag's stroke. A solid mark is what the eye reads at this size.
export const IconAssistant = (p) => (
  <Svg {...p}>
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    <path d="M12 6l1.2 2.8L16 10l-2.8 1.2L12 14l-1.2-2.8L8 10l2.8-1.2z" fill="currentColor" stroke="none" />
  </Svg>
)

// The authenticity mark on the product page's brand plate (BRAND PLATE 1220): a shield with a check.
export const IconShield = fromSet('shield')

// The shop grid's layout switch (APP FEEL 1220): the grid (four small cards) and the large view (two wide cards, one above the other).
// Neither points sideways, so neither needs mirroring in Arabic.
export const IconViewGrid = fromSet('grid')

export const IconViewLarge = (p) => (
  <Svg {...p}>
    <rect x="3.5" y="3.5" width="17" height="7.5" rx="1.75" />
    <rect x="3.5" y="13" width="17" height="7.5" rx="1.75" />
  </Svg>
)

// Sporta AI composer and reply controls (REPLY 1218). None of them points sideways, so none needs mirroring in Arabic.
export const IconMic = fromSet('mic')
export const IconArrowUp = fromSet('arrow-up')

export const IconVolume = (p) => (
  <Svg {...p}>
    <path d="M11 5 6 9H3v6h3l5 4V5Z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a9 9 0 0 1 0 12" />
  </Svg>
)

export const IconVolumeOff = (p) => (
  <Svg {...p}>
    <path d="M11 5 6 9H3v6h3l5 4V5Z" />
    <path d="m21.5 9.5-5 5M16.5 9.5l5 5" />
  </Svg>
)

export const IconStop = (p) => (
  <Svg {...p}>
    <rect x="6" y="6" width="12" height="12" rx="2" />
  </Svg>
)

export const IconRetry = fromSet('refresh')

// The slideshow's own two controls. The masters draw them solid, like the buttons of a player.
export const IconPause = fromSet('pause')
export const IconPlay = fromSet('play')

// The size guide.
export const IconRuler = fromSet('ruler')
