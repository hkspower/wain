# Security — المهلب كود · النوخذة

What this system does to protect data, what it cannot do, and how to check
both. Written against the code as it stands; every claim here is either
enforced by `design/test_suite.py` or marked as a limit.

**Reporting an issue:** hello@almuhallab-code.com

---

## Where the site actually runs, and what that costs

The site is served by **Apache on the owner's own server**, behind Traefik, and Apache
reads `almuhallab/.htaccess`. Asked on 2026-12-23, `https://www.almuhallab-code.com/`
answered every header the file sets:

| Header | Live? | Set by |
|---|---|---|
| `Referrer-Policy: no-referrer` | ✅ | `.htaccess`, and `<meta name="referrer">` on every page |
| `X-Content-Type-Options: nosniff` | ✅ | `.htaccess` |
| `X-Frame-Options: SAMEORIGIN` | ✅ | `.htaccess`, and the frame-buster below |
| `Permissions-Policy` | ✅ | `.htaccess` |
| `Strict-Transport-Security` | ✅ | Traefik, in front of Apache |

A host that ignores `.htaccess` sends none of these but the first. `design/htaccess_check.py`
asks a real Apache how it reads the file, address by address; `design/ssl_check.py` asks the
live site about its certificate and its redirects, from the owner's own machine.

### HTTPS

Only the host can 301 a plaintext request, and it does (`docs/HTTPS.md`).
What the pages do themselves, either way:

- **`upgrade-insecure-requests`** in the CSP of every page. Unlike
  `frame-ancestors`, this directive *is* honoured inside a `<meta>` CSP, so any
  `http://` subresource is fetched over TLS instead.
- **A scheme upgrade** at the top of every page but `coming-soon.html`, which
  carries no script at all: a visitor who arrives over
  `http://` is sent to `https://` before anything else runs. It cannot protect
  that first request — nothing client-side can — but it protects every request
  after it. `localhost` is exempt so local testing still works.

Neither is a substitute for the redirect. Both are pinned by the suite.

### Clickjacking

`frame-ancestors` is **ignored inside a `<meta>` CSP**, and `X-Frame-Options`
exists only as a real header. So `nokhatha.html`, `nizam.html` and `admin.html`
carry a frame-buster: if the page finds itself framed it hides itself and
navigates the top window away. This is weaker than the header the live server sends —
a sandboxed frame can block the navigation, which is why the page hides *first* and
navigates second — and it is there for a copy of the site served by something else.

---

## The build itself

Whatever runs in this repository's workflows is trusted by everyone who
downloads النوخذة: two jobs hold `contents: write`, `id-token: write` and
`attestations: write` — enough to publish a release and sign a provenance
attestation in the company's name.

- **Every action is pinned to a full commit SHA**, with the tag it came from in
  a comment beside it. `actions/checkout@v4` is a moveable pointer; whoever can
  move that tag — on a third-party action especially — runs their code inside
  those jobs. Provenance an attacker can mint is worse than no provenance,
  because the download asks a stranger to trust exactly that signature.
- **The workflow default is `contents: read`.** Each job opts into the writes
  it actually performs, so a job added later inherits nothing.
- **Dependabot watches the pins**, monthly, for both the actions and the app's
  Dart packages. A pin nobody updates is a version frozen at its last known
  bug; the pin stops a silent swap, the updater stops the freeze.
- The app resolves its dependencies with `--enforce-lockfile`, so the binary is
  built from the exact versions in `pubspec.lock` or the build fails.

The suite fails if any action goes back to a tag, if a workflow's default
permission becomes a write, or if the updater disappears.

**No secret has ever been committed.** Verified by scanning every blob in every
commit in the repository's history — 1,224 files across 104 commits — for
private keys, cloud credentials, tokens and high-entropy assignments: zero
hits. The one secret this project has ever handled (an ElevenLabs webhook
signing key) was pasted into a chat and never written to a file.

---

## What is enforced, in the code

- **Content Security Policy** on every page: `default-src 'none'`, no
  external origin of any kind, `base-uri 'none'`, `form-action 'none'`. Scripts
  and styles are inline-only, so there is nothing to load and nothing to
  poison. This is why no CDN, no font host and no analytics can be added
  without deliberately weakening the policy.
- **Output encoding**: every user-supplied string rendered into HTML goes
  through `esc()`, which replaces the five characters that mean something in
  markup and inside a quoted attribute. Numbers are re-coerced and **clamped**
  on read: `localStorage` is user-writable and is treated as untrusted input.
  Verified against hostile payloads — script tags, non-numeric quantities,
  `1e308`, wrong types, broken JSON, `null` entries — none of which execute,
  crash the page, or render.
- **Service worker** (`sw.js`): same-origin GET only; cross-origin responses
  are never cached.
- **Redirect stubs** (`safi.html`, `xbrl.html`, `delivery.html`, `nokha1.html`,
  `404.html`) navigate to **hardcoded** destinations — no parameter reaches
  `location`, so none of them is an open redirect.
- **CSV export** neutralises spreadsheet formula injection: a company name
  beginning `=`, `+`, `-`, `@` or a **TAB** is prefixed with `'`, and CR/LF are
  collapsed to a space so a name can never break the row and inject a new one.

## Accounts (`nokhatha.html` — the النوخذة portal)

`index.html`, the company page, carries **no account UI at all**.

- **PBKDF2-SHA256, 310,000 iterations, 16-byte random per-user salt** via Web
  Crypto. No plaintext, no reversible form.
- Hash comparison is a **constant-time** XOR loop.
- **Login throttling**: 5 failures lock that email for 5 minutes.
- **Sessions expire after 24 hours**, signed out or not.
- Minimum password length 8; email format validated.

## Admin console (`admin.html`)

- Its own PBKDF2-SHA256 passphrase (310,000 iterations, random salt), stored
  separately from customer records; minimum 10 characters.
- It closes after **30 minutes without a press**, on a page left open too: the
  press that comes after does nothing but close it. 5 failures lock it for 10.
- Every mutating action is written to an audit log, which an imported file cannot
  rewrite; destructive actions ask first and name whom they are about, and a wipe
  asks twice. Nothing is said to be done that the device did not keep.
- The offline worker never keeps the console's page: on the live server it stands
  behind a password of its own.

## The Windows app (`nokhatha_app/`)

- Passwords: PBKDF2-SHA256, 310,000 iterations, tested against two published
  RFC 7914 vectors.
- **No network capability at all** — no network-capable package in the
  dependency tree and no socket in the code, enforced by
  `test/supply_chain_test.dart`, which fails the build if either appears.
- No `Process.run`/`Process.start`; the release build is not obfuscated.
- Records are written **atomically** (temp file + rename); a corrupt file is
  kept aside as `.corrupt` rather than destroyed.
- Every release carries a SHA-256 checksum and a **GitHub-signed build
  provenance attestation** (`gh attestation verify`).
- **The records file is not encrypted.** Password hashes are, the records are
  not: anyone with the disk can read them. See `docs/WINDOWS-TRUST.md`.

---

## Limits that are real, and cannot be fixed client-side

1. **Data lives in each visitor's own browser.** Anyone with the device or its
   devtools can read and modify their own records — including their own account
   record. Client-side hashing protects a reused password from casual
   disclosure; it is not server-side authentication.
2. **The lockouts and the admin gate are advisory.** They keep a casual visitor
   out on a shared machine. They are not authorization, and the same user can
   clear them from devtools.
3. **No shared accounts and no server-enforced permissions.** Two people cannot
   see one dataset, and nothing stops a determined local user.

Fixing 1–3 needs a backend: server-side auth (argon2/bcrypt) over TLS, a real
database, and server-enforced permissions. The client-side measures above stay
regardless — defence in depth — but they are not a substitute.
