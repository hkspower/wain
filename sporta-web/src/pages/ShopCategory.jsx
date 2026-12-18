import { useParams } from 'react-router-dom'
import Shop from './Shop'
import NotFound from './NotFound'
import { categoryPageBySlug } from '../lib/categoryPages'

// /shop/<slug>: one of the six category landing pages (SEO brief, 2026-12-18). The page itself is the shop's grid, filtered; an
// unknown slug is the site's own "not found" page, which says noindex.
export default function ShopCategory() {
  const { category } = useParams()
  const landing = categoryPageBySlug(category)
  if (!landing) return <NotFound />
  return <Shop landing={landing} />
}
