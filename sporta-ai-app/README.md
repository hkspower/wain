# Sporta AI app (سبورتا AI)

The chat of the Sporta app as a small app of its own, for iPhone and Android.

Everything it does is the Sporta app's: the code, the pictures, the fonts and the sounds are in `../sporta-app` (package
`sporta`). This folder holds the start (`lib/main.dart`: `startSporta(chatOnly: true, package: 'sporta')`), the two phone
projects and one test file. A change to the chat is made in `../sporta-app` and reaches both apps.

It is not meant for the App Store beside the Sporta app. That app has the same chat as a tab, and Apple may refuse a second
app that does what another one already does. Build this one for a phone of your own when you want the assistant alone.

    flutter pub get
    flutter test          # 2 checks: the real start opens the chat alone, in Arabic; a question in Arabic gets its answer
    flutter run --release # on a connected phone

On a Mac, `../sporta-app/README.md` says what an iPhone needs (Xcode, the Apple ID, the one-time signing step); the same
steps apply in this folder.

Ids: `kw.com.sporta.sportaAi` (iPhone), `kw.com.sporta.sporta_ai` (Android). The icon is the S with a spark, so it is not
taken for the shop's app; it and the launch picture are drawn by `sporta-web/scripts/make-app-icons.mjs`.

Not built for iPhone or Android on the machine it was written on, and not run on a phone.
