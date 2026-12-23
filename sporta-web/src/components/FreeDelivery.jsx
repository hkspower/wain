import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLang } from '../i18n/LanguageContext'
import { formatKWD } from '../lib/format'
import { IconCheck, IconTruck } from './icons'

// HOW FAR THE BAG IS FROM FREE DELIVERY (PROMOTIONS 1223).
//
// The owner sets the amount in /backends -> Shipping ("free from"), and until now the shop said nothing about it before
// the last page: a shopper 2 KWD short of free delivery paid the fee without ever being told. `free` is worked out in
// lib/useBagQuote.js from the server's own figures (the goods after every discount against the owner's amount), and is
// null when the owner has set no amount: then this draws nothing and takes no room.
//
// The sentence carries all of it ("Add KWD 3.600 more for free delivery" / "You have free delivery"); the bar under it is
// a picture of the same thing and is hidden from a screen reader.
//
// WHILE THE ANSWER IS ON ITS WAY (`free.pending`) the line keeps its room and its words are a place holder: the sentence
// that stood there was about another bag, and it is taken off the page, not left for anyone to read. The bar stays where
// it was, dimmed, and moves on from there when the answer lands (a bar that emptied and filled again on every tap would
// be the loudest thing in the summary).
//
// WHAT A SCREEN READER HEARS. A change is said once, politely: "You have free delivery" the moment a "+" tips the bag
// over the amount, the new gap when the gap changes. The words on the screen cannot be the status themselves: they come
// and go with every answer, and a status that is emptied and filled again is read out again ("You have free delivery"
// after every tap on "+"). So the saying has an element of its own, written only when the sentence is a NEW one, and
// emptied a few seconds later (the sentence stays on the screen to be read; emptying a status says nothing). The first
// sentence of a page is not news either: it is there to be read, and is not announced on arrival.
export default function FreeDelivery({ free, className = '' }) {
  const { t, lang } = useLang()
  const part = useRef(0)
  // The sentence's own height, so its place holder is as tall: on a narrow phone the sentence takes two lines, and a
  // one-line place holder would let everything under it step up and down with every answer.
  const line = useRef(null)
  const tall = useRef(0)
  useLayoutEffect(() => {
    if (free && !free.pending && line.current) tall.current = line.current.offsetHeight
  })
  // Three things it can say: the gap, that it is reached, or (when the server could not price the bag) only the amount.
  const text = !free || free.pending
    ? ''
    : free.reached
      ? t.promo.freeReached
      : free.left === null
        ? t.promo.freeFrom.replace('{amount}', formatKWD(free.over, lang))
        : t.promo.freeLeft.replace('{amount}', formatKWD(free.left, lang))
  const [say, setSay] = useState('')
  const last = useRef('')
  useEffect(() => {
    // On its way: nothing about the last bag is left standing, here either.
    if (!text) { setSay(''); return undefined }
    if (text === last.current) return undefined
    const first = last.current === ''
    last.current = text
    if (first) return undefined
    setSay(text)
    const id = setTimeout(() => setSay(''), 4000)
    return () => clearTimeout(id)
  }, [text])
  if (!free) return null
  if (!free.pending) part.current = free.part
  const state = free.pending ? 'pending' : free.reached ? 'reached' : free.left === null ? 'from' : 'left'
  return (
    <div className={`free-delivery ${className}`} data-free-delivery={state} aria-busy={free.pending || undefined}>
      <p
        ref={line}
        className="free-delivery__line flex items-center gap-2 text-sm font-semibold text-slate-800"
        style={free.pending && tall.current ? { minBlockSize: tall.current } : undefined}
      >
        {free.pending
          ? <span className="sum-wait" style={{ inlineSize: '70%' }} aria-hidden="true" data-sum-wait />
          : (
            <>
              {free.reached
                ? <IconCheck size={16} className="free-delivery__icon" />
                : <IconTruck size={16} className="free-delivery__icon" />}
              <span>{text}</span>
            </>
          )}
      </p>
      <p role="status" className="sr-only" data-free-said>{say}</p>
      <div className="free-delivery__track" aria-hidden="true">
        <span className="free-delivery__fill" style={{ inlineSize: `${Math.round(part.current * 100)}%` }} />
      </div>
    </div>
  )
}
