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

## The service worker (16 December)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-worker-dcd8c4a4.zip` | `sw.js` | `dcd8c4a4ed4b326b86a727dd1d9d8fa49347ddfb825c9a8d0c7c38c68808a982` |

- **The worker** as it stands on `claude/almuhalla-code-editor-hbzc8z` at the commit that adds this zip. Page
  navigations are network-first, so a deployed page reaches visitors at once. The cache name is `nokhatha-v40`,
  so the old cache is cleared when the new worker activates.
- **Replaces** the worker the server holds now (`almuhallab-v218-lock14`). The company page and the portal both
  register `sw.js`, so this one file serves both.
- **File** is `0644`, so the deployer keeps the mode.

## The company page (16 December, index only)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-company-d6774ad0.zip` | `index.html` | `d6774ad066fa0821fdd407d56986a77fb94e656ee5c6f84491558dc5d00c152b` |

- **The company page** with the nine chart tokens added to `:root` (`--ord-1` to `--ord-5`, `--viz-grid`,
  `--viz-neg`, `--viz-pos`, `--viz-zero`). They match `nizam.html` and are unused here, so nothing
  visible changes. The `index.html` inside is byte-identical to the repo's.
- **Delivery:** the zip is placed on the VPS by hand, not fetched from a repository.
- **Not in this zip:** `nizam.html`, `nokhatha.html` and `admin.html`. Their repo versions differ from
  the live pages by about 1,400 to 1,800 diff lines and have not been approved for deploy.
- **File** is `0644`, so the deployer keeps the mode.

## The company page with the coming-soon page (16 December, second build)

| file | contents | sha256 |
|---|---|---|
| `almuhallab-company-c40d09e5.zip` | `index.html`, `coming-soon.html` | `c40d09e59926fbe30fcddff976410f9e12632802bbd56ca115fe8c0c6c8d8e51` |

- **`index.html`** as above: the nine chart tokens, unused, so nothing visible changes.
- **`coming-soon.html`** is new. It is `noindex`, has no script, and is linked from no page. It replaces nothing.
- **Delivery:** placed on the VPS by hand. This zip replaces `almuhallab-company-d6774ad0.zip`, which was not yet applied.
- **Files** are `0644`, so the deployer keeps the mode.
