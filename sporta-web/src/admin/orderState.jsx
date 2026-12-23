// What an order's two states MEAN for the person running the shop, in one place (ADMIN UX 1223). The server keeps a
// payment state and a fulfilment state; the list, the order sheet and the Overview all have to answer the same three
// questions from them, and three copies of that reasoning would drift:
//
//   payMark(o)   how the money stands
//   fulMark(o)   how far the parcel has got
//   nextStep(o)  the one thing the shop does next, or null when there is nothing to do
//
// Each mark names a tone, a shape (an icon, or 0-3 filled bars) and a word. The accent tone ("act") is kept for what is
// waiting on the shop; everything else is ink or grey (the owner's rule for /backends: no rainbow, no red on a list).
import { IcAlert, IcBack, IcBox, IcCash, IcCheckCircle, IcClock, IcXCircle } from './ui'

export const methodName = (m, t) => ({ cod: t('Cash', 'نقدًا'), knet: 'KNET', tpay: 'T-Pay' }[m] ?? m ?? '')
export const methodLong = (m, t) => ({
  cod: t('Cash on delivery', 'نقدًا عند الاستلام'),
  knet: t('KNET / card', 'كي نت / بطاقة'),
  tpay: t('CBK T-Pay (online payment link)', 'T-Pay من البنك التجاري (رابط دفع)'),
}[m] ?? m ?? '')

const cashDue = (o) => o.payment_method === 'cod' && o.payment_status === 'pending'

// May this order leave the shop? Paid, or cash that is collected at the door. A card the bank has not confirmed may
// not: admin.php refuses to ship it (payment_required_before_dispatch).
export const readyToSend = (o) => o.fulfilment_status !== 'cancelled' && (o.payment_status === 'paid' || cashDue(o))

export function payMark(o, t) {
  const s = o.payment_status
  if (s === 'paid') return { tone: 'done', Icon: IcCheckCircle, label: t('Paid', 'مدفوع') }
  if (s === 'review') return { tone: 'act', Icon: IcAlert, label: t('Check payment', 'تحقّق من الدفع') }
  if (s === 'failed') return { tone: 'off', Icon: IcXCircle, label: t('Payment failed', 'فشل الدفع') }
  if (s === 'refunded') return { tone: 'off', Icon: IcBack, label: t('Refunded', 'مُستردّ') }
  if (s === 'voided') return { tone: 'off', Icon: IcXCircle, label: t('Voided', 'دفع ملغى') }
  if (o.payment_method === 'cod') {
    // Delivered and still unpaid: the driver has the money, and the books do not know yet.
    if (o.fulfilment_status === 'delivered') return { tone: 'act', Icon: IcCash, label: t('Record the cash', 'سجّل النقد') }
    if (o.fulfilment_status === 'cancelled') return { tone: 'off', Icon: IcCash, label: t('Cash, not collected', 'نقدًا، لم يُحصَّل') }
    return { Icon: IcCash, label: t('Cash on delivery', 'نقدًا عند الاستلام') }
  }
  return { tone: 'wait', Icon: IcClock, label: t('Awaiting payment', 'بانتظار الدفع') }
}

export function fulMark(o, t) {
  const s = o.fulfilment_status
  if (s === 'cancelled') return { tone: 'off', Icon: IcXCircle, label: t('Cancelled', 'ملغى') }
  if (s === 'delivered') return { tone: 'done', steps: 3, label: t('Delivered', 'تم التسليم') }
  if (s === 'shipped') return { steps: 2, label: t('Shipped', 'تم الشحن') }
  if (s === 'packed') return { steps: 1, label: t('Packed', 'تم التجهيز') }
  if (readyToSend(o)) return { tone: 'act', Icon: IcBox, label: t('To pack', 'للتجهيز') }
  return { tone: 'wait', steps: 0, label: t('Not packed', 'لم يُجهَّز') }
}

// The one next thing. `to` is the fulfilment state to move to; `cash` means "record the cash as collected".
export function nextStep(o, t) {
  if (o.fulfilment_status === 'cancelled' || o.payment_status === 'review') return null
  if (o.fulfilment_status === 'unfulfilled' && readyToSend(o)) return { to: 'packed', label: t('Mark packed', 'تم التجهيز') }
  if (o.fulfilment_status === 'packed' && readyToSend(o)) return { to: 'shipped', label: t('Mark shipped', 'تم الشحن') }
  if (o.fulfilment_status === 'shipped') return { to: 'delivered', label: t('Mark delivered', 'تم التسليم') }
  if (o.fulfilment_status === 'delivered' && cashDue(o)) return { cash: true, label: t('Cash collected', 'تم تحصيل النقد') }
  return null
}

// What a fulfilment change sends or releases, read out before the tap is taken. admin.php queues the shopper's WhatsApp
// on shipped and the review invitation on delivered, and cancelled queues the warehouse's do-not-ship and releases the
// order's held stock. None of it can be taken back from this screen.
export function moveConfirm(status, t) {
  if (status === 'shipped') return t('Mark as shipped? The customer is sent a shipping message on WhatsApp.', 'تأكيد الشحن؟ سيُرسَل للعميل رسالة شحن عبر واتساب.')
  if (status === 'delivered') return t('Mark as delivered? The customer is sent a review invitation, so only do this once the parcel is in their hands.', 'تأكيد التسليم؟ سيُرسَل للعميل طلب تقييم، لذا لا تفعل ذلك إلا بعد وصول الطرد إليه.')
  if (status === 'cancelled') return t('Cancel this order? The warehouse is told not to ship it and its held stock is released.', 'إلغاء هذا الطلب؟ سيُبلَّغ المستودع بعدم شحنه وسيُفرج عن مخزونه المحجوز.')
  return ''
}

export const fulName = (s, t) => ({
  unfulfilled: t('Not packed', 'لم يُجهَّز'), packed: t('Packed', 'تم التجهيز'), shipped: t('Shipped', 'تم الشحن'),
  delivered: t('Delivered', 'تم التسليم'), cancelled: t('Cancelled', 'ملغى'),
}[s] ?? s)
export const payName = (s, t) => ({
  paid: t('Paid', 'مدفوع'), pending: t('Pending', 'قيد الانتظار'), review: t('Needs checking', 'يحتاج تحقّقًا'),
  failed: t('Failed', 'فشل'), refunded: t('Refunded', 'مُستردّ'), voided: t('Voided', 'ملغى'),
}[s] ?? s)

// The work queues the Orders screen is cut into, and the same counts the menu's badge shows.
export const QUEUES = {
  pack: (o) => o.fulfilment_status === 'unfulfilled' && readyToSend(o),
  ship: (o) => o.fulfilment_status === 'packed' && readyToSend(o),
  out: (o) => o.fulfilment_status === 'shipped',
  money: (o) => o.payment_status === 'review' || (o.fulfilment_status === 'delivered' && cashDue(o)),
  done: (o) => o.fulfilment_status === 'delivered',
  closed: (o) => o.fulfilment_status === 'cancelled',
}

// Tell the shell what is waiting, so its menu can say so on every screen (AdminApp listens; it never asks by itself).
export function announceQueues(rows) {
  try {
    window.dispatchEvent(new CustomEvent('sporta-admin:queues', {
      detail: { pack: rows.filter(QUEUES.pack).length, money: rows.filter(QUEUES.money).length },
    }))
  } catch { /* a browser without CustomEvent simply shows no badge */ }
}
