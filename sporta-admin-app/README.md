# Sporta Admin — iPhone (and Android) app for the shop's back office

Orders, products and stock on the phone, for the shop's owner and staff. Arabic first (right to left), English too.
It talks to the shop's own admin API, `https://www.sporta.com.kw/api/admin.php`, the same one the website's `/backends`
uses. There is **no separate backend**: every rule (who may sign in, what a status change does, the stock lock) lives
once, on the server.

## What it does

| Tab | What you can do |
|---|---|
| Overview | today, last 7 days, orders to pack, cash waiting to be collected, pending / review / failed payments, 14-day revenue bars |
| Orders | filter (to pack, packed, shipped, delivered, cancelled; paid or not), search name / phone / order number, open an order: items, address, call and WhatsApp the customer, change the order status, mark cash collected |
| Products | every product with its price and sale; the switch shows or hides it in the shop; tap one to edit its names (English and Arabic), descriptions, price, sale price, category and "in the shop", and its sizes with their item codes (pieces, add sizes with their own code) |
| Stock | every size with its pieces (sold out and low first); receive, return, write off or count pieces with a reason |
| More | language, the signed-in account, sign out |

Not in this app (still on the website, `/backends`): a product's photos, brand, featured order and **shape (cut)** (the shape needs the
API release that carries `products.fit_cut`; the column is in the database, the server code is not deployed yet), discounts,
slides, payments, the CRM and the accounts reports.

An item code is fixed when its size is created (the server has no route to rename one): the app shows it, and lets you type one
for a NEW size. Saving a product sends the whole row back as the server gave it, so photos, brand, sale dates and the featured
order are never wiped by an edit.

## Sign-in

Same account as the website. The app handles the e-mail + password step and the verification code (MFA). An account that
still has a temporary password must change it on the website first; the app says so. The session cookie is kept in the
iPhone keychain (`flutter_secure_storage`), so you stay signed in as long as the server allows (the website's 30-day
session rule applies). Every request carries the `X-Sporta-Admin: 1` header the server requires.

## Build

Needs Flutter 3.24 or newer. **The iPhone build must be made on a Mac with Xcode** and an Apple developer account;
everything below the line was checked on Linux (`flutter analyze`, `flutter test`), the iOS part was not.

```bash
cd sporta-admin-app
flutter pub get
flutter test                       # 23 checks, no device needed
cd ios && pod install && cd ..     # first time
open ios/Runner.xcworkspace        # set the Team and Bundle Identifier (kw.com.sporta.sportaAdmin) in Signing
flutter run                        # a plugged-in iPhone or the simulator
flutter build ipa                  # the App Store / TestFlight file
```

Android: `flutter build apk` (or `appbundle`).

## Tests

`test/api_test.dart` — the API client: the CSRF header, the session cookie (kept, restored, wiped; a header with an
`Expires` date in it), 401 on a protected route vs a refused sign-in, server refusal tokens, dead network, the sign-in
steps, and the data models.
`test/app_flow_test.dart` — the whole app against a fake copy of the shop's admin API: sign-in (wrong then right), the
overview figures, an order opened and moved to shipped (the exact request body), cash collected only after a
confirmation, the product switch, a stock adjustment with the row version and a required reason, a session that ends
mid-use, and the Arabic right-to-left layout. Four rules were broken on purpose (header, status body, stock version, low
stock boundary) and each made the tests fail.

## Files

```
lib/main.dart                 the app root (the state is injected, so tests run it on a fake API)
lib/src/api.dart              admin API client: header, cookie jar, error tokens, sign-in steps
lib/src/state.dart            who is signed in, the language; the keychain cookie store
lib/src/models.dart           Order, OrderItem, Product, Variant, Stats (tolerant parsers)
lib/src/l10n.dart             Arabic and English text, and the server's refusal tokens as sentences
lib/src/theme.dart            the brand colours (charcoal, logo orange #FF7B17)
lib/src/screens/              login, overview, orders (+ detail), products, stock (+ adjust sheet), more
ios/                          the Xcode project; app icon = the S mark on charcoal, every size
```

The older `../sporta-app` is the customer shop app (a separate starting project); this one is the staff app.
