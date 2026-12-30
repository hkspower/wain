# What is on wain

Generated — `npm run content`. Do not edit by hand; `npm run content:check`
re-renders from `src/lib/` and fails when this file and the code disagree.

It describes **the repository**, not the live site. The deployed build
trails HEAD on purpose (CLAUDE.md, *The live build id trails HEAD*), so an
empty field here is empty in the code, which is a different claim from
empty on the server.

## At a glance

|  | count |
| --- | --- |
| places | 52 |
| categories | 8 |
| areas (distinct `areaAr`) | 20 |
| routes (files under `src/app`) | 15 |
| pages built | 66 |
| hub actions | 3 |
| voice clip lines, per persona | 128 |

Ordering is live on **0 of 52** places (**0** with a WhatsApp number, which is where an order goes while there is no database) and the queue on **0** — both need two fields set together, so read the pair, not either count in the coverage table below.

## Routes

| path | title | notes |
| --- | --- | --- |
| `/about/` | عن وين |  |
| `/add/` | سجّل مكانك مجاناً |  |
| `/admin/` | لوحة التحكّم | noindex |
| `/callcenter/` | مركز الاتصال |  |
| `/explore/` | استكشف |  |
| `/find/` | مركز الاتصال |  |
| `/map/` | الخريطة |  |
| `/orders/` | طلباتي | noindex |
| `/` | — | layout default |
| `/pick/` | اختاروا وين نروح | noindex |
| `/places/<slug>/` | — | generateMetadata, 52 pages |
| `/privacy/` | الخصوصية والكوكيز |  |
| `/queue/` | دوري | noindex |
| `/salem/` | سالم |  |
| `/search/` | بحث |  |

## Categories

| id | عربي | english | places | blurb |
| --- | --- | --- | --- | --- |
| `landmarks` | معالم الكويت | Landmarks | 5 | أيقونات المدينة |
| `restaurants` | مطاعم | Restaurants | 5 | غدا وعشا |
| `fastfood` | وجبات سريعة | Fast bites | 1 | على السريع |
| `coffee` | قهوة | Coffee | 3 | قهوة وچاي |
| `outdoors` | شواطئ وحدائق | Outdoors | 8 | بحر وخضرة |
| `shopping` | تسوّق | Shopping | 11 | أسواق ومولات |
| `culture` | ثقافة | Culture | 13 | متاحف وفنون |
| `family` | عائلة | Family | 6 | طلعة العيال |

## Areas

Counted off `areaAr` in the catalogue. There is no list of areas to read:
`src/lib/areas.ts` existed and the rollback in `f72759e` removed it, so the
places themselves are the only source today.

| منطقة | places |
| --- | --- |
| مدينة الكويت | 17 |
| السالمية | 10 |
| شارع الخليج | 4 |
| الخيران | 2 |
| الري | 2 |
| الشويخ | 2 |
| حولي | 2 |
| الجابرية | 1 |
| الخليج العربي | 1 |
| الدوحة | 1 |
| الزهراء | 1 |
| الشعب | 1 |
| الصبية | 1 |
| العمرية | 1 |
| الفحيحيل | 1 |
| القادسية | 1 |
| المسيلة | 1 |
| الوفرة | 1 |
| شرق | 1 |
| مشرف | 1 |

## The catalogue

`price` is 1–3. `setting` is whether it works at 48°C — `mixed` means a
real indoor refuge, not air-conditioned shops along a street. A blank
`rating` means none is known, not zero.

### معالم الكويت — `landmarks` (5)

| الاسم | slug | منطقة | price | rating | setting | موسم |
| --- | --- | --- | --- | --- | --- | --- |
| أبراج الكويت | `kuwait-towers` | مدينة الكويت | ·· (2) | 4.7 | mixed | طول السنة، وأحلى شي وقت الغروب |
| برج التحرير | `liberation-tower` | مدينة الكويت | · (1) | 4.4 | outdoor | طول السنة — أحلى بالليل |
| قصر السيف | `seif-palace` | مدينة الكويت | · (1) | 4.3 | outdoor | من أكتوبر لأبريل، الصبح |
| برج الحمراء | `al-hamra-tower` | مدينة الكويت | ·· (2) | 4.5 | indoor | طول السنة — مكيّف |
| جسر الشيخ جابر | `sheikh-jaber-causeway` | الصبية | · (1) |  | outdoor +صيف | طول السنة — أنت بالسيارة |

### مطاعم — `restaurants` (5)

| الاسم | slug | منطقة | price | rating | setting | موسم |
| --- | --- | --- | --- | --- | --- | --- |
| ميس الغانم | `mais-alghanim` | شارع الخليج | ·· (2) | 4.6 | indoor | طول السنة |
| فريج صويلح | `freej-swaileh` | السالمية | ·· (2) | 4.5 | indoor | طول السنة |
| مارينا كريسنت | `marina-crescent` | السالمية | ·· (2) | 4.4 | mixed | طول السنة، والجلسات الخارجية من أكتوبر لأبريل |
| سوق السمك | `fish-market` | مدينة الكويت | ·· (2) | 4.3 | mixed | طول السنة |
| شارع تونس | `tunis-street` | حولي | · (1) | 4.1 | mixed | طول السنة — أحلى بالليل |

### وجبات سريعة — `fastfood` (1)

| الاسم | slug | منطقة | price | rating | setting | موسم |
| --- | --- | --- | --- | --- | --- | --- |
| شارع سالم المبارك | `salem-al-mubarak-street` | السالمية | · (1) | 4.3 | mixed | من أكتوبر لأبريل، وبالليل صيفاً |

### قهوة — `coffee` (3)

| الاسم | slug | منطقة | price | rating | setting | موسم |
| --- | --- | --- | --- | --- | --- | --- |
| مقاهي المباركية | `mubarakiya-tea-houses` | مدينة الكويت | · (1) | 4.7 | outdoor | من أكتوبر لأبريل، وبالليل صيفاً |
| كافيهات شارع الخليج | `gulf-road-cafes` | شارع الخليج | ·· (2) | 4.4 | outdoor | من أكتوبر لأبريل، وبالليل صيفاً |
| شارع حمد المبارك | `hamad-al-mubarak-street` | السالمية | ·· (2) | 4.2 | mixed | طول السنة |

### شواطئ وحدائق — `outdoors` (8)

| الاسم | slug | منطقة | price | rating | setting | موسم |
| --- | --- | --- | --- | --- | --- | --- |
| حديقة الشهيد | `al-shaheed-park` | مدينة الكويت | · (1) | 4.6 | outdoor | من أكتوبر لأبريل |
| شاطئ المارينا | `marina-beach` | السالمية | · (1) | 4.5 | outdoor | من أكتوبر لأبريل |
| جزيرة فيلكا | `failaka-island` | الخليج العربي | ·· (2) | 4.4 | outdoor | الربيع والشتاء |
| شاطئ المسيلة | `messilah-beach` | المسيلة | · (1) | 4.2 | outdoor | من أكتوبر لأبريل |
| الخيران | `khiran` | الخيران | ·· (2) | 4.5 | outdoor | الربيع والشتاء |
| مدينة صباح الأحمد البحرية | `sabah-al-ahmad-sea-city` | الخيران | ··· (3) |  | outdoor | شتاء وربيع — الصيف حار جداً |
| مزارع الوفرة | `wafra-farms` | الوفرة | · (1) |  | outdoor | الشتاء للطلعة، والصيف للرطب |
| شاطئ الشعب | `al-shaab-beach` | الشعب | · (1) |  | outdoor | من أكتوبر لأبريل |

### تسوّق — `shopping` (11)

| الاسم | slug | منطقة | price | rating | setting | موسم |
| --- | --- | --- | --- | --- | --- | --- |
| سوق المباركية | `souq-al-mubarakiya` | مدينة الكويت | · (1) | 4.8 | mixed | من أكتوبر لأبريل، وبالليل صيفاً |
| الأفنيوز | `the-avenues` | الري | ··· (3) | 4.7 | indoor | طول السنة — مكيّف بالكامل |
| سوق شرق | `souq-sharq` | مدينة الكويت | ·· (2) | 4.4 | mixed | يتجدّد الحين |
| مارينا مول | `marina-mall` | السالمية | ·· (2) | 4.3 | mixed | طول السنة، والشاطئ أحلى بالشتاء |
| مجمع ٣٦٠ | `mall-360` | الزهراء | ··· (3) | 4.4 | indoor | طول السنة — مكيّف |
| سوق الجمعة | `friday-market` | الري | · (1) | 4 | outdoor | من أكتوبر لأبريل، الصبح |
| الكوت مول | `al-kout-mall` | الفحيحيل | ·· (2) |  | mixed | أحلى من أكتوبر لأبريل |
| سوق الوطية | `souq-al-watiya` | مدينة الكويت | · (1) |  | mixed | طول السنة |
| الصالحية | `salhia-complex` | مدينة الكويت | ··· (3) |  | indoor | طول السنة — مكيّف |
| سوق الصفافير | `souq-al-safafeer` | مدينة الكويت | · (1) |  | mixed | من أكتوبر لأبريل |
| مجمع الفنار | `al-fanar-mall` | السالمية | ·· (2) |  | indoor | طول السنة — مكيّف |

### ثقافة — `culture` (13)

| الاسم | slug | منطقة | price | rating | setting | موسم |
| --- | --- | --- | --- | --- | --- | --- |
| المسجد الكبير | `grand-mosque` | مدينة الكويت | · (1) | 4.9 | indoor | طول السنة |
| مركز الشيخ جابر الثقافي | `jacc` | الشويخ | ·· (2) | 4.8 | indoor | طول السنة — مواسم العروض بالشتاء |
| بيت المرايا | `mirror-house` | القادسية | · (1) | 4.6 | indoor | طول السنة — بموعد مسبق |
| متحف طارق رجب | `tareq-rajab-museum` | الجابرية | · (1) | 4.7 | indoor | طول السنة |
| المتحف الوطني الكويتي | `kuwait-national-museum` | مدينة الكويت | · (1) | 4.1 | indoor | طول السنة |
| بيت السدو | `sadu-house` | مدينة الكويت | · (1) | 4.3 | indoor | طول السنة |
| مركز الشيخ عبدالله السالم الثقافي | `abdullah-al-salem-cultural-centre` | السالمية | ·· (2) | 4.6 | indoor | طول السنة — مكيّف بالكامل |
| بيت العثمان | `bait-al-othman` | حولي | · (1) | 4.4 | indoor | طول السنة |
| قصر السلام | `al-salam-palace` | الشويخ | ·· (2) |  | indoor | طول السنة |
| المركز الأمريكاني الثقافي | `amricani-cultural-centre` | مدينة الكويت | · (1) |  | indoor | طول السنة |
| بيت لوذان | `bait-lothan` | السالمية | · (1) |  | mixed | ما عاد فيه شي تزوره |
| بيت ديكسون | `dickson-house` | شرق | · (1) |  | indoor | موقّف للترميم |
| متحف الفن الحديث | `modern-art-museum` | مدينة الكويت | · (1) |  | indoor | طول السنة |

### عائلة — `family` (6)

| الاسم | slug | منطقة | price | rating | setting | موسم |
| --- | --- | --- | --- | --- | --- | --- |
| أكوا بارك | `aqua-park` | شارع الخليج | ·· (2) | 4.3 | outdoor | ما عاد فيه شي تزوره |
| الجزيرة الخضراء | `green-island` | شارع الخليج | · (1) | 4.2 | outdoor | الأشهر الباردة |
| المدينة الترفيهية | `entertainment-city` | الدوحة | ·· (2) | 3.9 | outdoor | ما عاد فيها شي تزوره |
| حديقة حيوان الكويت | `kuwait-zoo` | العمرية | · (1) | 3.8 | outdoor | موقّفة الحين |
| المركز العلمي | `kuwait-science-centre` | السالمية | ·· (2) |  | indoor | طول السنة — مكيّف بالكامل |
| معرض الكويت الدولي | `kuwait-fairground` | مشرف | ·· (2) |  | indoor | طول السنة — مكيّف |

## Field coverage

Optional fields, and how many of the 52 carry one.
The meaning of an empty cell is in the last column and is not always «no».

| field | set | what absent means |
| --- | --- | --- |
| `rating` | 36 | absent = no rating known, not zero |
| `coordsUnverified` | 5 | the pin is the right area and not a door |
| `closed` | 6 | nobody can go there; never offered, still found by name |
| `summerOk` | 1 | outdoors that summer does not ruin |
| `shisha` | 3 | absent = unknown, never «no» |
| `featured` | 6 | shown on the home page rail |
| `logoUrl` | 0 | business profile — set when an owner registers |
| `bioAr` | 0 | the business in its own words |
| `imageUrls` | 0 | admin-approved photos |
| `phone` | 0 | the place's public number |
| `instagram` | 0 | bare handle |
| `website` | 0 | scheme-checked at the database |
| `productsAr` | 0 | what it sells, one line each |
| `menuAr` | 0 | priced items |
| `acceptsOrders` | 0 | the business's own switch |
| `orderWhatsApp` | 0 | the number orders go to without a database |
| `salonKind` | 0 | men's or women's, never both |
| `takesQueue` | 0 | the salon's own switch |

## Before you set out

Hours, prices and numbers, from `data/place-facts.json`. A place without one
has none we could prove.

| fact | places |
| --- | --- |
| `hoursAr` | 36 |
| `entryAr` | 19 |
| `phone` | 19 |
| `hotline` | 8 |
| `instagram` | 10 |
| `website` | 24 |
| `noteAr` | 19 |
| status `booking` | 3 |
| status `closed` | 6 |
| status `doubtful` | 2 |
| status `open` | 37 |
| status `outside` | 2 |
| status `partly` | 2 |

## Cafés by name

**66** from `data/cafes.json`. They have no page, no rating and no pin.

| منطقة | count | cafés |
| --- | --- | --- |
| شرق | 7 | مقهى الشميمري الشعبي، PISCES، Kaffa Specialty Coffee، VOL.1، 20 Grams، Huna، SAND |
| مدينة الكويت | 9 | لقى كافية، هوفي، Neighbors Matcha، ليزي كات، Third Steep، ياردك، Nap Cafe، Secret Brunch، تاب بيكري |
| المرقاب | 1 | Boost Coffee |
| المباركية | 2 | عشق كافيه، قهوة الدلالوة |
| بنيد القار | 4 | Forest Botanical Coffee House، هيز ماجستي كوفي، Tribe، كلاي |
| الشويخ | 2 | أوبت كوفي، After Chocolate |
| الشويخ الصناعية | 5 | ORU The Roastery، Richards Coffee Co.، كافين، White Roastery، Nouga |
| المنصورية | 2 | The Neighbourhood، مستر هولمز |
| العديلية | 1 | ارابيكا |
| الشعب البحري | 1 | Studio Roast |
| السالمية | 9 | 48 East، سدو كافيه، مقهى السالمية الشعبي، سبيك كوفي روستر، Sluggish، Art Cafe، ذا سباين، بنت المختار، OKAN |
| البدع | 1 | Earth Roastery |
| حولي | 1 | كرو |
| الجابرية | 1 | توبيز استيت |
| الضجيج | 1 | جاز |
| العارضية | 1 | مقهى الفروانية الشعبي |
| الصليبيخات | 1 | مقهى المزروعي الشعبي |
| صباح السالم | 2 | ONE BAR، كاف |
| أبو الحصانية | 2 | كلو كوفي هاوس، KB Specialty Coffee |
| العقيلة | 2 | بوڤ، كافيه تشو |
| أبو حليفة | 2 | ماتشا ماتشا، كافيه اوليفر |
| المنقف | 1 | مووخا |
| الرقة | 1 | أناناس |
| الفحيحيل | 2 | قرافتي، ڤايبز كوفي |
| الأحمدي | 1 | قهوة لارك |
| الجهراء | 4 | مق كوفي روستيري، ركن كافية، براون كافيه، بور كافية |

## What is on

From `data/trends.json`. A thing past its last day is not offered; one with
none goes quiet three months after it was looked at.

|  | from | last day | looked at |
| --- | --- | --- | --- |
| جلسة علي عبدالله | 2026-12-25 | 2026-12-25 | 2026-12-23 |
| فيلا أونو | 2026-12-22 | 2026-12-26 | 2026-12-23 |
| سوق قوت | 2026-12-26 | 2026-12-26 | 2026-12-23 |
| آخر أيام الروبيان الكويتي | 2026-08-01 | 2026-12-31 | 2026-12-23 |
| المربعانية | 2026-12-20 | 2027-01-01 | 2026-12-23 |
| كشتة المارينا | 2026-11-26 | 2027-01-02 | 2026-12-23 |
| فضل شاكر وولده محمد | 2027-01-02 | 2027-01-02 | 2026-12-23 |
| ويكند راس السنة | 2027-01-01 | 2027-01-03 | 2026-12-23 |
| نوال الزغبي | 2027-01-08 | 2027-01-08 | 2026-12-23 |
| ويكند الإسراء والمعراج | 2027-01-07 | 2027-01-09 | 2026-12-23 |
| جلف رن ٢٠٢٧ | 2027-01-14 | 2027-01-16 | 2026-12-23 |
| بطولة أطياب المرشود لقفز الحواجز | 2027-01-14 | 2027-01-16 | 2026-12-23 |
| سباق ألفا إكس | 2027-01-16 | 2027-01-16 | 2026-12-23 |
| راشد الماجد | 2027-01-21 | 2027-01-21 | 2026-12-23 |
| موسيقى الألعاب مع الأوركسترا | 2027-01-22 | 2027-01-22 | 2026-12-23 |
| ماراثون الكويت | 2027-01-23 | 2027-01-23 | 2026-12-23 |
| لودوفيكو إيناودي | 2027-01-26 | 2027-01-26 | 2026-12-23 |
| عبدالعزيز المعنّى وسلطان المرشد | 2027-01-28 | 2027-01-28 | 2026-12-23 |
| سوق قوت، آخر مرة هالموسم | 2027-01-30 | 2027-01-30 | 2026-12-23 |
| هاري بوتر مع الأوركسترا | 2027-01-29 | 2027-01-30 | 2026-12-23 |
| مرزاميات رمضان | 2027-01-28 | 2027-01-30 | 2026-12-23 |
| جون، الموسم الثالث | 2026-11-05 | 2027-02-04 | 2026-12-23 |
| فروسية على شاطئ المارينا | 2027-01-21 | 2027-02-04 | 2026-12-23 |
| عطلة نص السنة | 2027-01-24 | 2027-02-04 | 2026-12-23 |
| العيد الوطني وعيد التحرير | 2027-02-25 | 2027-02-26 | 2026-12-23 |
| رمضان | 2027-02-08 | 2027-03-09 | 2026-12-23 |
| موسم التخييم | 2026-12-10 | 2027-03-15 | 2026-12-23 |
| الماتشا |  |  | 2026-12-23 |
| المرحلة الثالثة من حديقة الشهيد | 2026-10-01 |  | 2026-12-23 |
| ألوها، شاطئ المسيلة | 2026-11-01 |  | 2026-12-23 |
| أفنتورا مول | 2026-11-15 |  | 2026-12-23 |
| سفن برو | 2026-12-07 |  | 2026-12-23 |
| وندر زون ٣٦٠ |  |  | 2026-12-23 |
| ضاحية حصة المبارك |  |  | 2026-12-23 |
| المقاهي الشعبية | 2026-06-10 |  | 2026-12-23 |
| سباق الهجن |  |  | 2026-12-23 |
| ركض مع الربع |  |  | 2026-12-23 |
| سوق الشويخ للأنتيك |  |  | 2026-12-23 |
| الوفرة والعبدلي بالشتا |  |  | 2026-12-23 |
| ألعاب نفخ ترامبو، مروج | 2026-09-25 |  | 2026-12-23 |

## What the catalogue cannot answer yet

Nothing in the catalogue sets `logoUrl`, `bioAr`, `imageUrls`, `phone`, `instagram`, `website`, `productsAr`, `menuAr`, `acceptsOrders`, `orderWhatsApp`, `salonKind`, `takesQueue`.

That is why the business profile, ordering and the queue render nothing
anywhere on the site today — the panels return `null` rather than being
hidden, so there is no empty state to find. Registering a business is
what fills them, and registration needs the back end (CLAUDE.md, *The
back end is not configured*).

## What wain can do

`src/lib/wain-hub.ts` — one list, drawn by `SearchHub` and served by the
MCP server as `list_actions`, so both surfaces name the same moves.

| id | عربي | english | kind | href |
| --- | --- | --- | --- | --- |
| `call_shouq` | شوق | Call Shouq, the guide, and ask out loud | call | `/find/` |
| `explore` | تصفّح كل الأماكن | Browse the whole catalogue | route | `/explore/` |
| `add_place` | سجّل مكانك مجاناً | Register a Kuwait business on wain, free | route | `/add/` |

## Voice

Two personas, one recorded line set each — a greeting, the generic lines,
and three lines per place (suggestion, short name, best time).

| persona | الاسم | وصف | lines | characters |
| --- | --- | --- | --- | --- |
| `shouq` | شوق | صوت كويتي شبابي — بنت | 128 | 3865 |
| `salem` | سالم | صوت كويتي شبابي — ولد | 128 | 3867 |

**7732 characters** for the whole library, which is the number that argues for caching it in CI rather than re-rendering it — see
CLAUDE.md, *صوت وين cannot be generated from a session*.

