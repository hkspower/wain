import { ImageRejected } from './downscaleImage'

// A picture the way Instagram takes it: a JPEG, at most 1080 px wide, cut to the shape its place needs. A picture that is all of that
// already is sent as it is, byte for byte, so nothing is lost. One that carries camera data (EXIF or XMP, which can hold the place it
// was taken) is always drawn again, because this file goes out to the public.
const STORY = 9 / 16
const TALLEST = 4 / 5
const WIDEST = 1.91
const WIDTH = 1080
const MAX_CHARS = 1390000                       // the server takes 1,400,000 (instagram.php IG_IMAGE_CHARS)
const MAX_SOURCE = 25 * 1024 * 1024

const say = (en, ar) => (document.documentElement.lang?.startsWith('ar') ? ar : en)
const read = (file) => new Promise((done, failed) => {
  const r = new FileReader()
  r.onload = () => done(r.result); r.onerror = () => failed(r.error); r.readAsDataURL(file)
})

/** @param {{kind: 'feed'|'story', shape?: number}} o  shape = width / height of the post's first picture: the others are cut to it, as Instagram would */
export async function instagramPicture(file, { kind, shape }) {
  if (!/^image\/(png|jpeg|webp)$/.test(file?.type ?? '')) throw new ImageRejected(say('Choose a PNG, JPEG or WebP picture.', 'اختر صورة PNG أو JPEG أو WebP.'))
  if (file.size > MAX_SOURCE) throw new ImageRejected(say('This picture is larger than 25 MB. Choose a smaller one.', 'هذه الصورة أكبر من 25 ميغابايت. اختر صورة أصغر.'))
  let bitmap
  try { bitmap = await createImageBitmap(file) } catch { throw new ImageRejected(say('This picture could not be read. The file may be damaged.', 'تعذّرت قراءة هذه الصورة، وقد يكون الملف تالفًا.')) }
  try {
    const { width: w, height: h } = bitmap
    const target = kind === 'story' ? STORY : shape ?? Math.min(WIDEST, Math.max(TALLEST, w / h))
    const cut = Math.abs(w / h - target) > 0.005
    const cw = Math.min(w, h * target)
    if (cw < 320) throw new ImageRejected(say('This picture is too small for Instagram. It needs at least 320 pixels across; 1080 looks best.', 'هذه الصورة صغيرة على إنستغرام. تحتاج إلى 320 بكسل عرضًا على الأقل، والأفضل 1080.'))
    if (!cut && file.type === 'image/jpeg' && w <= 1440 && file.size < MAX_CHARS * 0.74) {
      const start = new TextDecoder('latin1').decode(await file.slice(0, 65536).arrayBuffer())
      if (!/Exif\0|ns\.adobe\.com\/xap/.test(start)) return { image: await read(file), width: w, height: h, cut: false }
    }
    const canvas = document.createElement('canvas')
    canvas.width = Math.min(WIDTH, Math.round(cw))
    canvas.height = Math.round(canvas.width / target)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'                       // a JPEG has no transparency
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, (w - cw) / 2, (h - cw / target) / 2, cw, cw / target, 0, 0, canvas.width, canvas.height)
    let image = ''
    for (const q of [0.93, 0.88, 0.8, 0.7]) {
      image = canvas.toDataURL('image/jpeg', q)
      if (image.length <= MAX_CHARS) break
    }
    return { image, width: canvas.width, height: canvas.height, cut }
  } finally { bitmap.close?.() }
}
