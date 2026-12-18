import { useEffect, useRef } from 'react'

// ONE DIALOG BEHAVIOUR for every editor in the admin.
//
// Each of the five editors (Products, Brands, Slides, Discounts and the Orders drawer) declares role="dialog" and
// aria-modal="true", and only Brands and the Orders drawer actually behaved like one. The /backends scan of
// 2026-12-16 (BACKENDS-SCAN-2026-12-16.md, forms-2 / forms-11 / code-4 / code-16) measured the other three:
//
//   * Tab walked straight out of the open dialog and into the page behind it, which aria-modal="true" promises it
//     cannot do. A screen reader is told the rest of the page is inert while the keyboard says otherwise.
//   * Escape, Cancel and the X threw away everything typed, with no question — in the Product editor even while its
//     own "Unsaved changes" chip was on screen saying there was something to lose.
//
// This is Brands' own handler, lifted out so all five share it instead of three of them growing their own copy.
//
// WHAT IT DOES
//   - moves focus into the dialog when it opens (to `initialFocus` if given, else the first control it finds);
//   - keeps Tab and Shift+Tab inside it;
//   - closes on Escape through the same guard as the X and Cancel;
//   - returns focus to whatever opened it.
//
// WHAT IT DOES NOT DO: decide whether there is anything to lose. The caller owns that, because only the caller knows
// what "changed" means for its form, and passes `confirmClose` — a function that returns true when it is safe to
// close. `requestClose()` is what the X, Cancel and the backdrop should call.
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]):not([type="file"]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

export function useDialog(panelRef, { onClose, confirmClose, initialFocus } = {}) {
  // The latest guard and close handler. The key listener is attached once, so it must reach the CURRENT ones through
  // a ref: with the handler captured, a dialog that became dirty after mount was closed by Escape without a question.
  const closeRef = useRef(null)
  closeRef.current = () => {
    if (confirmClose && !confirmClose()) return
    onClose?.()
  }

  useEffect(() => {
    const opener = document.activeElement
    const focusFirst = () => {
      const target = initialFocus?.current || panelRef.current?.querySelector(FOCUSABLE)
      target?.focus?.()
    }
    focusFirst()

    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); closeRef.current(); return }
      if (e.key !== 'Tab' || !panelRef.current) return
      const items = panelRef.current.querySelectorAll(FOCUSABLE)
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      const inside = panelRef.current.contains(document.activeElement)
      // `!inside` matters as much as the edges: focus can already be out in the page (a click on the backdrop, or a
      // control the browser focused) and Tab has to bring it back rather than walk further away.
      if (e.shiftKey && (!inside || document.activeElement === first)) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && (!inside || document.activeElement === last)) { e.preventDefault(); first.focus() }
    }

    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      // Back to the button that opened the dialog. Without this the keyboard user was dropped at the top of the page
      // and had to tab through the whole screen again to reach the row they were editing.
      opener?.focus?.()
    }
    // panelRef and initialFocus are refs, and onClose/confirmClose are read through closeRef, so this runs once per
    // open — re-running it would steal focus back from the field the owner is typing in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // While a dialog is open the page behind it must not move: a swipe or a wheel over the backdrop used to scroll the screen under
  // the dialog, which is exactly what aria-modal="true" promises cannot happen. The previous value is put back when it closes.
  useEffect(() => {
    const body = document.body
    const before = body.style.overflow
    body.style.overflow = 'hidden'
    return () => { body.style.overflow = before }
  }, [])

  return { requestClose: () => closeRef.current() }
}

// The question every editor asks before throwing work away. One wording, both languages, so the admin does not ask
// it three different ways.
export function confirmDiscard(dirty) {
  if (!dirty) return true
  return window.confirm(
    'Discard the changes you have made? / هل تريد تجاهل التغييرات التي أجريتها؟',
  )
}
