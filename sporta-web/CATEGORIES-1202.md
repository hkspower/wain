# CATEGORIES-1202 — the categories setup (owner, 2026-12-02: "make catogories setup at backends")

The contract the three parts are built to. Nothing here is deployed; no migration (one `settings` row).

## What exists today (measured on the live capture)

- A product's category is free text in `products.category` (varchar 40). `admin.php` `store_admin_category()` keeps the typed text,
  settled to a spelling the catalogue already uses. Live: outerwear 11, women 17, men 3, accessories 1.
- The compiled storefront (no source) hard-codes FIVE filter chips on /shop, in this order: All, Women (نساء), Men (رجال),
  Hoodies & Jackets (هوديز وجواكيت, id `outerwear`), Accessories (إكسسوارات). `/shop?category=<id>` filters only for those four ids; any
  other value is treated as "all". The chips are `.catalog-filters > button.catalog-filter` (text node child = the name; `aria-pressed`;
  `is-active` class when selected). The count is `.catalog-result-count > span:first-child`.
- `catalogue.php` has its own names (`STORE_CATALOGUE_CATEGORY_NAMES`) and default order (men, women, outerwear, accessories); the catalogue
  settings carry the catalogue page's own `categories_order` and `hidden_categories`.
- `sporta-features.js` META-1117 sets the /shop?category= heading and title from four fixed names.

## The setting

`settings` row `categories`, value JSON `{"list": [{"slug": "women", "name_en": "Women", "name_ar": "نساء", "hidden": false}, ...]}`.
The array order is the owner's order.

- `slug`: `^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$` (no trailing hyphen), unique, not `all`.
- `name_en`, `name_ar`: trimmed, 1-40 characters, no control characters; both required.
- `hidden`: boolean (true = not offered as a filter in the shop; products stay listed and reachable).
- At most 30 entries.
- NO ROW = the defaults, which are exactly the build's four in the build's order: women (Women / نساء), men (Men / رجال),
  outerwear (Hoodies & Jackets / هوديز وجواكيت), accessories (Accessories / إكسسوارات), none hidden.
- A read degrades entry by entry (a bad entry is dropped); an empty result reads as the defaults.
- BUILT-IN = the four ids the compiled shop filters natively (`women`, `men`, `outerwear`, `accessories`). A built-in category can be
  renamed, reordered and hidden, never removed. Any other slug is a CUSTOM category: the storefront add-on draws its chip and filters
  for it.

A product belongs to category S when `store_catalogue_category_slug(products.category) === S` (lower-case, non `[a-z0-9_-]` runs to `-`).

## Server (dropin/php-store)

New include `categories.php` (required by `store.php`; listed in the api `.htaccess` include-only deny list):

- `store_categories_defaults(): array`, `store_categories(PDO $db): array` (the list as above, defaults when no row),
  `store_categories_public(PDO $db): array` (= the list, for `?r=content`).
- `store_categories_admin(PDO $db): array` →
  `{ "categories": [ { "slug", "name_en", "name_ar", "hidden", "set_up": true|false, "builtin": bool,
                       "products": { "total": n, "active": n, "listed": n }, "spellings": ["Outerwear", ...] } ],
     "limits": { "max": 30, "name": 40, "slug": 40 } }`
  Set-up categories first in the owner's order, then categories that products carry but that are not set up (`set_up: false`, names =
  the slug), by slug. `listed` uses the shop's listing rule (`store_filter_listable`). `spellings` = the distinct stored texts that
  fold to the slug.
- Admin routes (`admin.php`, below the admin gate):
  - `GET categories` → `store_categories_admin`.
  - `POST categories_save` body `{ "list": [ {slug, name_en, name_ar, hidden}, ... ] }` → 200 with the admin read. Validated whole;
    nothing written unless every entry passes. 400 tokens: `invalid_categories` (shape), `invalid_category_slug`,
    `duplicate_category`, `invalid_category_name`, `too_many_categories`, `reserved_category`. 409 `category_builtin` (a built-in
    left out of the list), 409 `category_in_use` (a set-up category that still has products left out of the list).
  - `POST categories_move` body `{ "from": slug, "to": slug }` → moves every product whose category folds to `from` to `to` (stored as
    the `to` slug), one transaction; 200 `{ "moved": n } + the admin read`. 400 `invalid_category_slug`, `same_category`;
    404 `unknown_category` (`to` is not set up). `from` need not be set up.
  - Both in `$activityActions`.
- `store_admin_category()`: a typed value equal (trimmed, case-insensitive) to a set-up slug, English name or Arabic name is stored as
  that SLUG; otherwise unchanged behaviour.
- Public `api.php?r=content` gains `"categories": store_categories_public($db)`.
- `catalogue.php`: `store_catalogue_category_names()` returns the owner's names first (then its own map, then the fallback); the
  catalogue's DEFAULT order (when its own `categories_order` is empty) is the owner's order, then the rest. Its own hidden list is
  unchanged. `llms.php` headings use the owner's names.

## Admin (public/sporta-admin-brands.js, both names; block ADMIN CATEGORIES)

A "Categories" / "الفئات" button in the Catalogue screen header beside the other add-on buttons; a dialog: one row per category
(order with up / down, slug, English name, Arabic name (rtl), "Show in shop" switch, product counts, built-in mark), Add category (slug
made from the English name, editable until saved), Remove (only a custom one with no products), Move products (to another set-up
category; confirm first), the "not set up" rows with an "Add" action, Save / Cancel (discard question when changed), refusals shown as
sentences. The product editor's category suggestions (ADMIN PRODUCT EDITOR 1202) list the set-up categories.

## Storefront (public/sporta-features.js)

- SITE CONTENT keeps `categories` in its sanitised copy (`sporta_content_v1`), checked against the rules above.
- New block CATEGORIES-1202, on /shop only, from the kept copy and the `sporta:content` event: the built-in chips take the owner's names
  (text node `nodeValue` only), order (CSS `order`) and visibility (a built-in left out or hidden is not shown); a visible custom
  category with at least one listed product gets its own chip (same classes) after the built-ins in the owner's order; choosing it puts
  `?category=<slug>` in the address (the router's own history, so Back works), shows only its products (cards marked and hidden by CSS),
  the right count, its name as the heading and title, the All chip not pressed; leaving it gives everything back. No React node is
  removed, moved or re-classed except the documented `is-active` / `aria-pressed` of the All chip while a custom category is chosen.
- META-1117 uses the owner's names for the category heading and title.

## Proof

`npm run test:categories` (server), `npm run test:admin-categories` (admin), `npm run test:categories-storefront` (storefront), each
mutation-checked.
