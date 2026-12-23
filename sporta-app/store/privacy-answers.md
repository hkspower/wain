# Apple's privacy questions, answered for the Sporta app

App Store Connect asks these under **App Privacy**, and shows the answers on the app's page as its "privacy label". They must say
what the app really does. The same answers are built into the app as the file `ios/Runner/PrivacyInfo.xcprivacy`; if checkout or
the chat ever sends something else to the shop, change both, in the same commit. `npm run test:app-files` (in `sporta-web`) reads
that file and fails when it no longer says what is written here.

## The short version

- The app has no accounts, no advertising, no analytics and no tracking.
- It sends the shop a person's details only when they place an order: name, phone number, address, and what they ordered.
- A question typed to Sporta AI goes to the shop to be answered. It carries no name and no number of the phone.
- Everything else stays on the phone.

## Do you or your third-party partners collect data from this app?

**Yes.**

## Which data, and how it is used

Tick only these five. For each one Apple asks the same three things.

| Data (Apple's name) | Why it is collected | Linked to the person's identity? | Used to track them? |
|---|---|---|---|
| Contact Info → **Name** | App Functionality (to deliver the order) | Yes | No |
| Contact Info → **Phone Number** | App Functionality (the driver calls it) | Yes | No |
| Contact Info → **Physical Address** | App Functionality (where the order goes) | Yes | No |
| Purchases → **Purchase History** | App Functionality (the order itself, and following it) | Yes | No |
| User Content → **Customer Support** | App Functionality (a question to Sporta AI, answered by the shop) | No | No |

For every one of them the purpose is **App Functionality** only: not Analytics, not Product Personalization, not Developer's
Advertising or Marketing, not Third-Party Advertising, not Other Purposes.

## What is NOT collected (leave unticked)

- **Email Address**: the app never asks for one.
- **Payment Info**: an order is paid in cash to the driver. If the shop offers KNET, the card is typed on the bank's own page,
  which opens over the app; the app and the shop never see the card.
- **Location**: the app does not use the phone's location. The area is chosen from a list, as part of the address.
- **Identifiers** (User ID, Device ID): none. There is no account and the app reads no device identifier.
- **Search History, Browsing History, Product Interaction, Advertising Data, Other Usage Data**: none. Searching and filtering
  the shop happens on the phone; nothing about what a person looked at is sent anywhere.
- **Diagnostics** (crash data, performance data): none. The app has no crash or analytics service in it.
- **Contacts, Photos, Audio, Health, Financial Info, Sensitive Info**: none. The app asks for no permission at all (no camera,
  no microphone, no contacts, no notifications, no location).

## Tracking

**No.** The app does not track anyone: it shares nothing with data brokers or advertisers, and it does not use the advertising
identifier. (In the app's file: `NSPrivacyTracking` is false and the list of tracking domains is empty.)

## Privacy Policy URL

`https://www.sporta.com.kw/privacy` (the same page opens inside the app under More, Privacy).

## What stays on the phone only

Apple does not count these as collected, because they never leave the phone. They are listed so the answers above can be checked.

- the language, and whether Sporta AI's sounds are on
- the bag
- the numbers of the orders placed from this phone, with the key the shop gave for each (it shows the full invoice)
- saved items and the last pieces looked at
- the delivery details, only while "Remember these details on this phone" is on; the note for the driver is never kept
- the last answer of the shop (so the app opens without a connection) and the product photographs already seen

Deleting the app deletes all of it.

## What the shop keeps (for the owner, to answer truthfully)

- **An order** is kept by the shop like an order from the website: it is the same order.
- **A question to Sporta AI** is answered and not stored. Two exceptions: when the shopper taps "Not helpful", the question and
  the answer are kept among the last fifty, with card numbers, phone numbers, e-mail addresses and order numbers masked, so the
  owner can see what the assistant missed; and when the assistant passes a question on to a person at the shop.

## Why the app's file names two more things

`PrivacyInfo.xcprivacy` also has to name the "required reason" parts of iOS the app's own code touches:

- **User defaults**, reason `CA92.1`: the app reads back what it wrote itself (the list under "What stays on the phone only").
- **File timestamps**, reason `C617.1`: the app looks at the dates of the product photographs it keeps in its own folder, to let
  go of the old ones.
