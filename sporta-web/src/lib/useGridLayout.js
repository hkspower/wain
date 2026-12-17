import { useCallback, useState } from 'react'

// The shop grid's layout, chosen by the visitor and remembered on this device.
//   'compact'  the shop's own grid: 2 columns on a phone, 3 on a tablet, 4 on a laptop.
//   'large'    one step bigger everywhere: 1 column on a phone, 2 on a tablet, 3 on a laptop.
// 'compact' is what every visitor sees until they choose, so nothing changes for anyone who never touches the switch.
// A saved value that is not one of the two (a hand-edited store, an older build) reads as 'compact'. Storage that throws
// (private mode, blocked site data) is survived: the choice then lasts until the page is closed.
const KEY = 'sporta_grid_layout'

function read() {
  try {
    return localStorage.getItem(KEY) === 'large' ? 'large' : 'compact'
  } catch {
    return 'compact'
  }
}

export function useGridLayout() {
  const [layout, setLayout] = useState(read)
  const choose = useCallback((next) => {
    const value = next === 'large' ? 'large' : 'compact'
    setLayout(value)
    try {
      localStorage.setItem(KEY, value)
    } catch {
      /* the choice still applies to this page */
    }
  }, [])
  return [layout, choose]
}
