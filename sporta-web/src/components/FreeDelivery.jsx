import { useLang } from '../i18n/LanguageContext'
import { formatKWD } from '../lib/format'
import { IconCheck, IconTruck } from './icons'

// HOW FAR THE BAG IS FROM FREE DELIVERY (PROMOTIONS 1223).
//
// The owner sets the amount in /backends -> Shipping ("free from"), and until now the shop said nothing about it before
// the last page: a shopper 2 KWD short of free delivery paid the fee without ever being told. `free` is worked out in
// lib/useBagQuote.js from the server's own figures (the goods after every discount against the owner's amount), and is
// null when the owner has set no amount or the server has not answered: then this draws nothing and takes no room.
//
// The sentence carries all of it ("Add KWD 3.600 more for free delivery" / "You have free delivery"); the bar under it is
// a picture of the same thing and is hidden from a screen reader. It is a status: when a "+" tips the bag over the
// amount, that is said once, politely.
export default function FreeDelivery({ free, className = '' }) {
  const { t, lang } = useLang()
  if (!free) return null
  // Three things it can say: the gap, that it is reached, or (before the server has priced the bag) only the amount.
  const text = free.reached
    ? t.promo.freeReached
    : free.left === null
      ? t.promo.freeFrom.replace('{amount}', formatKWD(free.over, lang))
      : t.promo.freeLeft.replace('{amount}', formatKWD(free.left, lang))
  return (
    <div className={`free-delivery ${className}`} data-free-delivery={free.reached ? 'reached' : free.left === null ? 'from' : 'left'}>
      <p role="status" className="flex items-center gap-2 text-sm font-semibold text-slate-800">
        {free.reached
          ? <IconCheck size={16} className="free-delivery__icon shrink-0" />
          : <IconTruck size={16} className="free-delivery__icon shrink-0 rtl:-scale-x-100" />}
        <span>{text}</span>
      </p>
      <div className="free-delivery__track" aria-hidden="true">
        <span className="free-delivery__fill" style={{ inlineSize: `${Math.round(free.part * 100)}%` }} />
      </div>
    </div>
  )
}
