# Sending the Sporta app to the App Store

Everything Apple asks for when an app is put on the App Store, written and ready to paste. The app's file itself is made by
`../tool/build-ios.sh store` on a Mac (see `../README.md`).

Nothing here has been sent to Apple. No Apple account was used to write it.

| File | What it is |
|---|---|
| `listing-en.md`, `listing-ar.md` | The name, subtitle, promotional text, keywords and description, and the three web addresses, in English and Arabic |
| `screenshots/en`, `screenshots/ar` | Six pictures of the app in each language, 1320 x 2868 pixels (Apple's "6.9 inch" iPhone size, which it also uses for smaller iPhones) |
| `privacy-answers.md` | The answers to Apple's privacy questions |
| `review-notes.md` | The note for the person at Apple who tries the app |

The pictures are the app itself, drawn at an iPhone's size, with the shop's own products, photographs and prices as the website
showed them on 23 December 2026. The order in picture 5 is a made-up one (no order was placed anywhere). Take new pictures when
the app's look changes: on a Mac, run the app in the Simulator (`../tool/build-ios.sh sim`), choose "iPhone 16 Pro Max" or a
newer Pro Max, and press Cmd+S on each screen.

## What you need first

1. **The Apple Developer Program**: 99 US dollars a year, at developer.apple.com/programs. Join as an **organisation** if the
   shop's name should stand on the App Store as the seller (Apple then asks for the company's D-U-N-S number, which is free and
   can take some days). As an individual, your own name is shown as the seller.
2. **The app's file**, made on the Mac with `../tool/build-ios.sh store`.

## On App Store Connect (appstoreconnect.apple.com), once

1. **Apps → + → New App.** Platform: iOS. Name: from `listing-en.md`. Primary language: Arabic. Bundle ID: `kw.com.sporta.app`
   (it appears in the list after the first build on the Mac with your paid team). SKU: any word of your own, for example
   `sporta-ios`.
2. **Pricing and Availability.** Price: Free. Availability: **Kuwait only** is the honest choice: the shop delivers nowhere else.
3. **App Information.** Category: **Shopping**. Content rights: the app shows products and brand names of goods the shop sells;
   answer that you have the right to show them only if you do (see "Before you press Submit").
4. **Age Rating.** Answer the questions as they are asked. For this app the true answers are "None" or "No" throughout: no
   violence, no gambling, no adult content, no user-to-user messaging, no content made by users, no open web browsing (the shop's
   own pages and the bank's payment page are the only web pages that open inside the app). Sporta AI is the shop's assistant: it
   answers about the shop from the shop's own facts.
5. **App Privacy.** Answer from `privacy-answers.md`. Privacy Policy URL: from the listing.
6. **The version page (1.0.0).** For Arabic and for English: paste the fields from the two listing files and upload the six
   pictures of that language, in their order, under "iPhone 6.9-inch Display". Add the language with the "+" beside the language
   name if only one is there.
7. **Build.** Send the file with the Transporter app (see `../README.md`); some minutes later it appears here: select it.
   When Apple asks about encryption: the app uses none of its own (only the https every app uses), and says so in its settings,
   so the question may not even be asked.
8. **App Review Information.** Sign-in required: off. Notes: from `review-notes.md`. Contact: your name, phone and e-mail.
9. **Add for Review**, then **Submit**.

## Before you press Submit

These are decisions and promises that are yours, not the app's:

- **The name.** If "Sporta" is taken on the App Store, use one of the other two names in the listing. The name under the icon on
  the phone stays "Sporta" / «سبورتا» either way.
- **Test orders.** The note tells the reviewer that an order with APPLE REVIEW TEST in the driver's note is cancelled. While the
  app is in review (usually a day or two), look at new orders in /backends and cancel those. The reviewer is given a phone number
  to type: put a number of the shop there, so nobody else is called.
- **Brands.** Apple may ask whether you may show other companies' names, logos and product photographs. You may if the shop is
  selling their goods and has the pictures from them; if a brand's pictures were not given to you for this, take that product
  out of the pictures or ask the brand.
- **Arabic.** The Arabic of the listing was not read by a native speaker.
- **Only this app.** The small Sporta AI app (`../../sporta-ai-app`) is the same chat as this app's Sporta AI tab. Do not send
  both: Apple refuses a second app that does what another one already does.
- **Card payments.** If KNET is switched on in the shop later, the app shows it by itself. Nothing needs to be sent to Apple again.

## After it is live

A change to the app's words, look or behaviour needs a new version: raise `version:` in `../pubspec.yaml` (and the same number
in `lib/src/more.dart`), build again with a higher build number (`BUILD=2 ../tool/build-ios.sh store`), and send it. The
promotional text and the answers on this page can be changed at any time without a new version.
