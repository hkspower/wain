# almuhallab-code.com: deploy zips

These zips are fetched by the almuhallab server at a pinned commit and applied by its
deployer. The deployer takes a snapshot of the whole site folder first and then copies the
zip's files over the site. It does not delete anything.

## The company page (9 December)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-company-926f4a17.zip` | `index.html`, `favicon.svg`, `og.png`, `sitemap.xml`, `robots.txt`, `llms.txt`, `404.html`, `manifest.webmanifest`, `icon.svg`, `logo.svg` | `926f4a17b1cb3eafbcacf64059a74d6e4fed662b6fba972ada2db6a2a34d37f4` |

- **The company page** as it stands on `main` at `644881f` and later: the fixed masthead with its
  spacer, the voice button, the 14px labels, the colour fixes, and the mobile fixes.
- **Not in this zip:** the service worker, the stylesheets, the service pages and the fonts already on
  the server. The page keeps the server's current `sw.js`, and the fonts it references are on the server.
- **Files** are `0644`, so the deployer keeps the modes.

## The company page (10 December)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-company-ccd79b53.zip` | `index.html`, `favicon.svg`, `og.png`, `sitemap.xml`, `robots.txt`, `llms.txt`, `404.html`, `manifest.webmanifest`, `icon.svg`, `logo.svg` | `ccd79b53891799cc510ae69d2b8ece1b54cc6dc55727c0ff97a954b39f6fcbe4` |

- **The company page** as it stands on `main` at `51512fc`: the fixed masthead with its spacer, the phone
  bar without the tagline at the top, the voice button, the 14px labels, the 1.6px icon line, the colour
  and token tidy-up, and the markup fixes.
- **Not in this zip:** the service worker, the stylesheets, the service pages and the fonts already on the
  server. The page keeps the server's current `sw.js`.
- **Files** are `0644`, so the deployer keeps the modes.

## The company page (10 December, second build)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-company-8519b123.zip` | `index.html`, `favicon.svg`, `og.png`, `sitemap.xml`, `robots.txt`, `llms.txt`, `404.html`, `manifest.webmanifest`, `icon.svg`, `logo.svg` | `8519b12354b0a65c56c492f17cf2599f18868b4c46736cd71b7c8565f2cfee0c` |

- **The company page** as it stands on `claude/almuhalla-code-editor-hbzc8z` at `8270055`: the darker card
  and panel borders (`--border` #959fab), the English "Contact us" button in the hero, and the «مشاريعنا الخاصة»
  rail. It replaces `almuhallab-company-ccd79b53.zip` for the company page.
- **Not in this zip:** `nizam.html`, `nokhatha.html` and `admin.html`, which also carry the new border token.
  They need their own zips.
- **Files** are `0644`, so the deployer keeps the modes.
