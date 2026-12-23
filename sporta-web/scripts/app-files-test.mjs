#!/usr/bin/env node
// APP FILES - the files the two phone apps (../sporta-app, ../sporta-ai-app) are built from, checked without a phone, a Mac or a rig.
//   npm run test:app-files      (node only: no rig, no browser, no network)
//
// 1. What the app shares with the website is current: its icons and facts (generate-app-facts.mjs --check) and its four sounds
//    (make-ai-sounds.mjs --check). A change to the website's icons, areas, sizes, materials or sounds that was not carried over fails.
// 2. The iPhone projects say what Apple and a home screen need, and the files they name are there. An Xcode project cannot be opened
//    on this machine, so a file that is on disk but not in project.pbxproj (or named there and missing) would only be found on the Mac.
// 3. The launcher icons: square, the size their name says, no transparency (the App Store refuses an icon with an alpha channel).
// 4. What goes to the App Store (sporta-app/store): no text longer than Apple allows, six pictures a language at the size Apple
//    asks for, and privacy answers that say what the app's own privacy file says.
// Every rule is then broken once, on a copy, and its check must fail.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..', '..')
const APPS = {
  'sporta-app': { en: 'Sporta', ar: 'سبورتا', ios: 'kw.com.sporta.app', android: 'kw.com.sporta.app' },
  'sporta-ai-app': { en: 'Sporta AI', ar: 'سبورتا AI', ios: 'kw.com.sporta.sportaAi', android: 'kw.com.sporta.sporta_ai' },
}
let ok = 0, bad = 0
const check = (name, pass, got = '') => { pass ? ok++ : bad++; console.log(`${pass ? '  ok  ' : '  FAIL'} ${name}${pass ? '' : '  ' + got}`) }
const run = (script, args, env = {}) => { const r = spawnSync(process.execPath, [join(HERE, script), ...args], { encoding: 'utf8', env: { ...process.env, ...env } }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') } }
const text = (f) => readFileSync(f, 'utf8')

// ------------------------------------------------------------------ reading an Info.plist and a project.pbxproj as text
/** The value after a key: a string, true / false, or the strings of an array. */
function plist(source, key) {
  const m = new RegExp(`<key>${key}</key>\\s*(?:<string>([^<]*)</string>|<(true|false)/>|<array>([\\s\\S]*?)</array>|<array/>)`).exec(source)
  if (!m) return undefined
  if (m[1] !== undefined) return m[1]
  if (m[2]) return m[2] === 'true'
  return [...(m[3] || '').matchAll(/<string>([^<]*)<\/string>/g)].map((x) => x[1])
}
/** What the Runner target copies into the app: for each entry its name and the paths it stands for (a .strings entry is one per language). */
function resources(pbx) {
  const phase = [...pbx.matchAll(/isa = PBXResourcesBuildPhase;[\s\S]*?files = \(([\s\S]*?)\);/g)].map((m) => m[1]).find((f) => f.includes('Assets.xcassets'))
  const out = []
  for (const [, id] of (phase || '').matchAll(/(\w{24}) \/\*/g)) {
    const ref = new RegExp(`${id} /\\* [^*]* \\*/ = \\{isa = PBXBuildFile; fileRef = (\\w{24})`).exec(pbx)?.[1]
    const file = ref && new RegExp(`${ref} /\\* ([^*]*) \\*/ = \\{isa = PBXFileReference;[^\\n]*?path = "?([^;"]+)"?;`).exec(pbx)
    if (file) { out.push({ name: file[1], paths: [file[2]] }); continue }
    const group = ref && new RegExp(`${ref} /\\* ([^*]*) \\*/ = \\{\\s*isa = PBXVariantGroup;\\s*children = \\(([\\s\\S]*?)\\);`).exec(pbx)
    if (group) out.push({ name: group[1], paths: [...group[2].matchAll(/(\w{24}) \/\*/g)].map(([, c]) => new RegExp(`${c} /\\* [^*]* \\*/ = \\{isa = PBXFileReference;[^\\n]*?path = "?([^;"]+)"?;`).exec(pbx)?.[1] ?? '(no file for ' + c + ')') })
    else out.push({ name: '(unknown ' + id + ')', paths: ['(unknown)'] })
  }
  return out
}
/** Width, height and colour type of a PNG (2 = RGB with no alpha, 6 = RGBA). */
const png = (f) => { const b = readFileSync(f); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), type: b[25] } }

// ------------------------------------------------------------------ the rules of one app, as [name, pass, what was found]
function rules(dir, app) {
  const want = APPS[app], out = [], add = (name, pass, got = '') => out.push([`${app}: ${name}`, !!pass, String(got)])
  const ios = join(dir, 'ios'), runner = join(ios, 'Runner')
  const info = text(join(runner, 'Info.plist')), pbx = text(join(ios, 'Runner.xcodeproj/project.pbxproj'))

  add('the name under the icon', plist(info, 'CFBundleDisplayName') === want.en && plist(info, 'CFBundleName') === want.en, plist(info, 'CFBundleDisplayName'))
  for (const [lang, name] of [['en', want.en], ['ar', want.ar]]) {
    const f = join(runner, `${lang}.lproj/InfoPlist.strings`), s = existsSync(f) ? text(f) : ''
    add(`its name in ${lang === 'ar' ? 'Arabic' : 'English'} (${lang}.lproj/InfoPlist.strings)`, s.includes(`"CFBundleDisplayName" = "${name}";`) && s.includes(`"CFBundleName" = "${name}";`), s.trim() || 'no file')
  }
  add('Arabic and English are the languages it says it has', JSON.stringify(plist(info, 'CFBundleLocalizations')) === '["ar","en"]' && /knownRegions = \([^)]*\bar,/.test(pbx), JSON.stringify(plist(info, 'CFBundleLocalizations')))
  add('no export paperwork: it says it uses no encryption of its own', plist(info, 'ITSAppUsesNonExemptEncryption') === false, plist(info, 'ITSAppUsesNonExemptEncryption'))
  add('dark only', plist(info, 'UIUserInterfaceStyle') === 'Dark', plist(info, 'UIUserInterfaceStyle'))
  add('portrait only', JSON.stringify(plist(info, 'UISupportedInterfaceOrientations')) === '["UIInterfaceOrientationPortrait"]' && !/Landscape|UpsideDown/.test(info), JSON.stringify(plist(info, 'UISupportedInterfaceOrientations')))
  const family = [...pbx.matchAll(/TARGETED_DEVICE_FAMILY = ([^;]+);/g)].map((m) => m[1])
  add('iPhone only, in every build configuration', family.length === 3 && family.every((f) => f === '1'), family.join(' | '))
  add('its id', new RegExp(`PRODUCT_BUNDLE_IDENTIFIER = ${want.ios.replace(/\./g, '\\.')};`).test(pbx) && text(join(dir, 'android/app/build.gradle.kts')).includes(`applicationId = "${want.android}"`))
  add('the version comes from pubspec.yaml', plist(info, 'CFBundleShortVersionString') === '$(FLUTTER_BUILD_NAME)' && plist(info, 'CFBundleVersion') === '$(FLUTTER_BUILD_NUMBER)' && /^version: \d+\.\d+\.\d+\+\d+$/m.test(text(join(dir, 'pubspec.yaml'))))

  // what the app is built with: named in the project AND on the disk
  const res = resources(pbx), names = res.map((r) => r.name)
  for (const needed of ['PrivacyInfo.xcprivacy', 'InfoPlist.strings', 'Assets.xcassets', 'LaunchScreen.storyboard']) add(`${needed} is copied into the app (the Runner target's resources)`, names.includes(needed), names.join(', '))
  const missing = res.flatMap((r) => r.paths).filter((p) => !existsSync(join(p.startsWith('Flutter/') ? ios : runner, p)))
  add('every file the project copies into the app is on the disk', res.length >= 6 && !missing.length, missing.join(', '))
  const strings = res.find((r) => r.name === 'InfoPlist.strings')?.paths ?? []
  add('the name file has its two languages in the project', JSON.stringify([...strings].sort()) === '["ar.lproj/InfoPlist.strings","en.lproj/InfoPlist.strings"]', strings.join(', '))

  // what the app tells Apple about a person's details
  const f = join(runner, 'PrivacyInfo.xcprivacy'), privacy = existsSync(f) ? text(f) : ''
  add('the privacy file says: no tracking', plist(privacy, 'NSPrivacyTracking') === false && JSON.stringify(plist(privacy, 'NSPrivacyTrackingDomains')) === '[]' && !/DataTypeTracking<\/key>\s*<true\/>/.test(privacy) && !/Advertising|Analytics/.test(privacy))
  const types = [...privacy.matchAll(/<string>NSPrivacyCollectedDataType([A-Z]\w*)<\/string>\s*<key>NSPrivacyCollectedDataTypeLinked<\/key>\s*<(true|false)\/>/g)].map((m) => m[1] + ':' + m[2]).filter((t) => !t.startsWith('Purpose'))
  add('the privacy file names what an order and a question send to the shop', JSON.stringify(types) === JSON.stringify(['Name:true', 'PhoneNumber:true', 'PhysicalAddress:true', 'PurchaseHistory:true', 'CustomerSupport:false']), types.join(' '))
  add('each of them for the app to work, and for nothing else', [...privacy.matchAll(/<string>NSPrivacyCollectedDataTypePurpose(\w+)<\/string>/g)].map((m) => m[1]).join() === Array(5).fill('AppFunctionality').join())
  const apis = [...privacy.matchAll(/<string>NSPrivacyAccessedAPICategory(\w+)<\/string>\s*<key>NSPrivacyAccessedAPITypeReasons<\/key>\s*<array>\s*<string>([\w.]+)<\/string>\s*<\/array>/g)].map((m) => m[1] + ' ' + m[2])
  add('the privacy file gives the reason for what the app keeps on the phone', apis.join() === 'UserDefaults CA92.1,FileTimestamp C617.1', apis.join())

  // the launch screen and the icons
  const board = text(join(runner, 'Base.lproj/LaunchScreen.storyboard'))
  const c = /backgroundColor" red="([\d.]+)" green="([\d.]+)" blue="([\d.]+)"/.exec(board), rgb = c ? c.slice(1).map((v) => Math.round(v * 255)) : []
  add('the launch screen is charcoal #171A1E', rgb.join() === '23,26,30' && plist(info, 'UILaunchStoryboardName') === 'LaunchScreen', rgb.join())
  const launch = ['', '@2x', '@3x'].map((k) => join(runner, `Assets.xcassets/LaunchImage.imageset/LaunchImage${k}.png`))
  add('its picture is the S on a clear ground, at three sizes', launch.every(existsSync) && launch.map(png).every((p, i) => p.w === 128 * (i + 1) && p.h === p.w && p.type === 6), launch.filter(existsSync).map((p) => Object.values(png(p)).join('x')).join(' '))
  const set = join(runner, 'Assets.xcassets/AppIcon.appiconset'), files = readdirSync(set).filter((x) => x.endsWith('.png'))
  const wrong = files.filter((x) => { const m = /^Icon-App-([\d.]+)x[\d.]+@(\d)x\.png$/.exec(x), p = png(join(set, x)); return !m || p.w !== p.h || p.w !== Math.round(m[1] * m[2]) || p.type !== 2 })
  add(`${files.length} launcher icons: square, the size the name says, no transparency`, files.length >= 15 && files.includes('Icon-App-1024x1024@1x.png') && !wrong.length, wrong.join(', '))
  const listed = JSON.parse(text(join(set, 'Contents.json'))).images.map((i) => i.filename)
  add('the icon list and the icon files are the same set', listed.every((x) => files.includes(x)) && files.every((x) => listed.includes(x)), listed.filter((x) => !files.includes(x)).concat(files.filter((x) => !listed.includes(x))).join(', '))

  // Android, kept buildable
  const manifest = text(join(dir, 'android/app/src/main/AndroidManifest.xml'))
  add('Android: the name, the network permission and the links it opens', manifest.includes(`android:label="${want.en}"`) && manifest.includes('android.permission.INTERNET') && ['https', 'tel', 'mailto', 'whatsapp'].every((s) => manifest.includes(`android:scheme="${s}"`)))
  const res2 = join(dir, 'android/app/src/main/res'), mips = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'].map((d) => join(res2, `mipmap-${d}/ic_launcher.png`))
  add('Android: launcher icons at five sizes and a charcoal start', mips.every(existsSync) && mips.map(png).map((p) => p.w).join() === '48,72,96,144,192' && /#171A1E/i.test(text(join(res2, 'values/colors.xml'))) && ['drawable', 'drawable-v21'].every((d) => text(join(res2, d, 'launch_background.xml')).includes('@color/sporta_charcoal')))
  return out
}

// ------------------------------------------------------------------ the rules of the App Store material, as [name, pass, what was found]
const LIMITS = { Name: 30, Subtitle: 30, 'Promotional text': 170, Keywords: 100, Description: 4000 }
const SHOTS = ['01-home.png', '02-shop.png', '03-product.png', '04-bag.png', '05-order.png', '06-sporta-ai.png']
/** The fields of a listing file: each "## Name (limit)" heading with the text block under it. */
const fields = (source) => Object.fromEntries(source.split(/^## /m).slice(1).map((sec) => {
  const m = /^(.+?)(?: \((\d+)\))?$/.exec(sec.split('\n', 1)[0]), block = /```text\n([\s\S]*?)\n```/.exec(sec)
  return [m[1], { limit: m[2] ? Number(m[2]) : null, text: block ? block[1] : '' }]
}))
function storeRules(store, privacyFile) {
  const out = [], add = (name, pass, got = '') => out.push([name, !!pass, String(got)])
  const arabic = /[\u0600-\u06ff]/
  for (const [lang, file] of [['English', 'listing-en.md'], ['Arabic', 'listing-ar.md']]) {
    const f = fields(text(join(store, file))), len = (k) => [...(f[k]?.text ?? '')].length
    const missing = [...Object.keys(LIMITS), 'Support URL', 'Marketing URL', 'Privacy Policy URL'].filter((k) => !f[k]?.text)
    add(`${lang} listing: every field is there`, !missing.length, missing.join(', '))
    const over = Object.entries(LIMITS).filter(([k, max]) => f[k]?.limit !== max || len(k) > max).map(([k, max]) => `${k} ${len(k)}/${max}`)
    add(`${lang} listing: nothing is longer than Apple allows (name 30, subtitle 30, promotional text 170, keywords 100, description 4000)`, !over.length, over.join(', '))
    const words = (f.Keywords?.text ?? '').split(','), title = `${f.Name?.text} ${f.Subtitle?.text}`.toLowerCase().split(/[\s,]+/)
    add(`${lang} listing: the keywords are single words between commas, none twice, none already in the name or subtitle`, words.length >= 8 && words.every((w) => w && !/\s/.test(w)) && new Set(words).size === words.length && !words.some((w) => title.includes(w.toLowerCase())), words.filter((w, i) => !w || /\s/.test(w) || words.indexOf(w) !== i || title.includes(w.toLowerCase())).join(' | '))
    const written = ['Subtitle', 'Promotional text', 'Description'].map((k) => f[k]?.text ?? '')
    add(`${lang} listing: it is written in ${lang}`, lang === 'Arabic' ? written.every((t) => arabic.test(t)) : written.every((t) => !arabic.test(t)))
    add(`${lang} listing: the three addresses are pages of www.sporta.com.kw`, ['Support URL', 'Marketing URL', 'Privacy Policy URL'].every((k) => /^https:\/\/www\.sporta\.com\.kw\/[\w/?=-]*$/.test(f[k]?.text ?? '')) && /\/privacy/.test(f['Privacy Policy URL']?.text ?? ''))
    const dir = join(store, 'screenshots', lang === 'Arabic' ? 'ar' : 'en'), have = existsSync(dir) ? readdirSync(dir).sort() : []
    const sizes = have.filter((x) => x.endsWith('.png')).map((x) => { const p = png(join(dir, x)); return `${p.w}x${p.h}/${p.type}` })
    add(`${lang} pictures: six, 1320 x 2868, with no transparency`, JSON.stringify(have) === JSON.stringify(SHOTS) && sizes.every((z) => z === '1320x2868/2'), `${have.join(' ')} ${[...new Set(sizes)].join(' ')}`)
  }
  // the answers given to Apple by hand say what the app's own file says
  const answers = text(join(store, 'privacy-answers.md')), privacy = text(privacyFile)
  const rows = [...answers.matchAll(/^\| [^|]*\*\*([^*]+)\*\* \| ([^|]+) \| (Yes|No) \| (Yes|No) \|$/gm)].map((m) => `${m[1].replace(/ /g, '')}:${m[3] === 'Yes'}:${m[4]}:${/^App Functionality/.test(m[2])}`)
  const file = [...privacy.matchAll(/<string>NSPrivacyCollectedDataType([A-Z]\w*)<\/string>\s*<key>NSPrivacyCollectedDataTypeLinked<\/key>\s*<(true|false)\/>\s*<key>NSPrivacyCollectedDataTypeTracking<\/key>\s*<(true|false)\/>/g)].map((m) => `${m[1]}:${m[2]}:${m[3] === 'true' ? 'Yes' : 'No'}:true`)
  add('the privacy answers for Apple name the same data, linked the same way, as the app\'s privacy file', rows.length === 5 && JSON.stringify(rows) === JSON.stringify(file), `${rows.join(' ')} / ${file.join(' ')}`)
  add('the privacy answers give the reasons the file gives (CA92.1, C617.1) and the policy\'s address', ['CA92.1', 'C617.1', 'https://www.sporta.com.kw/privacy'].every((x) => answers.includes(x)))
  // the note for the reviewer
  const note = /```text\n([\s\S]*?)\n```/.exec(text(join(store, 'review-notes.md')))?.[1] ?? ''
  add('the reviewer\'s note says an order is real, how a test order is marked, and that there is no sign-in', /REAL cash-on-delivery order/.test(note) && /APPLE REVIEW TEST/.test(note) && /no accounts/.test(note) && [...note].length <= 4000, `${[...note].length} characters`)
  const blanks = [...note.matchAll(/\[[^\]]+\]/g)].map((m) => m[0])
  add('what the owner must fill in is marked, and nothing else is left open', blanks.length === 4 && blanks.every((b) => b === b.toUpperCase()), blanks.join(' '))
  return out
}

// ------------------------------------------------------------------ 1. shared with the website
console.log('\nWhat the app shares with the website')
let r = run('generate-app-facts.mjs', ['--check'])
check('the icons and the facts (areas, sizes, materials, AHED details) are what the website says today', r.code === 0 && /app facts current: \d+ icons/.test(r.out), r.out.trim())
r = run('make-ai-sounds.mjs', ['--check'])
check('the four sounds are the website\'s recipe', r.code === 0 && (r.out.match(/^ok {3}\w+\.wav/gm) || []).length === 4, r.out.trim())
const pub = text(join(ROOT, 'sporta-app/pubspec.yaml'))
check('the app ships them: pubspec.yaml lists assets/ and assets/sounds/', /^\s+- assets\/$/m.test(pub) && /^\s+- assets\/sounds\/$/m.test(pub))
const version = /^version: (\d+\.\d+\.\d+)\+\d+$/m.exec(pub)?.[1], shown = /const appVersion = '([^']+)'/.exec(text(join(ROOT, 'sporta-app/lib/src/more.dart')))?.[1]
check('the version the More screen shows is the one in pubspec.yaml', !!version && version === shown, `${shown} / ${version}`)
const ai = text(join(ROOT, 'sporta-ai-app/pubspec.yaml'))
check('the small Sporta AI app has no files of its own: it takes them from the Sporta app, at the same version', /^\s+sporta:\n\s+path: \.\.\/sporta-app$/m.test(ai) && !/^\s+assets:/m.test(ai) && new RegExp(`^version: ${version?.replace(/\./g, '\\.')}\\+\\d+$`, 'm').test(ai))

// ------------------------------------------------------------------ 2 and 3. the phone projects
for (const app of Object.keys(APPS)) {
  console.log(`\n${app}: the iPhone project, the icons, Android`)
  for (const [name, pass, got] of rules(join(ROOT, app), app)) check(name, pass, got)
}

// ------------------------------------------------------------------ 4. what goes to the App Store
console.log('\nThe App Store material (sporta-app/store)')
const STORE = join(ROOT, 'sporta-app/store'), PRIVACY = join(ROOT, 'sporta-app/ios/Runner/PrivacyInfo.xcprivacy')
for (const [name, pass, got] of storeRules(STORE, PRIVACY)) check(name, pass, got)

// ------------------------------------------------------------------ each rule broken once, on a copy
console.log('\nBroken on purpose (a copy): each check must fail')
const T = mkdtempSync(join(tmpdir(), 'app-files-'))
const fresh = () => { rmSync(join(T, 'app'), { recursive: true, force: true }); for (const d of ['ios/Runner', 'ios/Runner.xcodeproj', 'ios/Flutter/AppFrameworkInfo.plist', 'android/app/src/main', 'android/app/build.gradle.kts', 'pubspec.yaml']) cpSync(join(ROOT, 'sporta-app', d), join(T, 'app', d), { recursive: true }); return join(T, 'app') }
const edit = (f, from, to) => { const s = text(f); if (!(from instanceof RegExp ? from.test(s) : s.includes(from))) throw new Error('nothing to break in ' + f); writeFileSync(f, s.replace(from, to)) }
const breaks = (what, rule, damage) => {
  const dir = fresh(); damage(dir)
  const failed = rules(dir, 'sporta-app').filter(([, pass]) => !pass).map(([name]) => name.replace('sporta-app: ', ''))
  check(`${what}: caught`, failed.some((n) => n.includes(rule)), failed.join(' | ') || 'every check still passed')
}
const base = rules(fresh(), 'sporta-app').filter(([, pass]) => !pass).map(([name]) => name)
check('the copy itself passes every rule (so a check that fails below fails because of the damage)', !base.length, base.join(' | '))
const P = (d) => join(d, 'ios/Runner.xcodeproj/project.pbxproj'), I = (d) => join(d, 'ios/Runner/Info.plist'), V = (d) => join(d, 'ios/Runner/PrivacyInfo.xcprivacy')
breaks('the privacy file on the disk but not in the app', 'PrivacyInfo.xcprivacy is copied', (d) => edit(P(d), /\t\t\t\t\w{24} \/\* PrivacyInfo\.xcprivacy in Resources \*\/,\n/, ''))
breaks('the Arabic name file named in the project but missing', 'on the disk', (d) => rmSync(join(d, 'ios/Runner/ar.lproj'), { recursive: true }))
breaks('the Arabic name left out of the project', 'two languages', (d) => edit(P(d), /\t\t\t\t\w{24} \/\* ar \*\/,\n/, ''))
breaks('an iPad build in one configuration', 'iPhone only', (d) => edit(P(d), 'TARGETED_DEVICE_FAMILY = 1;', 'TARGETED_DEVICE_FAMILY = "1,2";'))
breaks('a sideways screen', 'portrait only', (d) => edit(I(d), '<string>UIInterfaceOrientationPortrait</string>', '<string>UIInterfaceOrientationPortrait</string>\n\t\t<string>UIInterfaceOrientationLandscapeLeft</string>'))
breaks('a light appearance', 'dark only', (d) => edit(I(d), '<string>Dark</string>', '<string>Light</string>'))
breaks('the encryption answer removed', 'no export paperwork', (d) => edit(I(d), /\t<key>ITSAppUsesNonExemptEncryption<\/key>\n\t<false\/>\n/, ''))
breaks('the English name in the Arabic file', 'its name in Arabic', (d) => edit(join(d, 'ios/Runner/ar.lproj/InfoPlist.strings'), /"CFBundleDisplayName" = "[^"]*";/, '"CFBundleDisplayName" = "Sporta";'))
breaks('tracking switched on', 'no tracking', (d) => edit(V(d), /<key>NSPrivacyTracking<\/key>\n\t<false\/>/, '<key>NSPrivacyTracking</key>\n\t<true/>'))
breaks('the phone number left out of the privacy file', 'names what an order', (d) => edit(V(d), 'NSPrivacyCollectedDataTypePhoneNumber', 'NSPrivacyCollectedDataTypeEmailAddress'))
breaks('a purpose of advertising', 'for nothing else', (d) => edit(V(d), 'NSPrivacyCollectedDataTypePurposeAppFunctionality', 'NSPrivacyCollectedDataTypePurposeDeveloperAdvertising'))
breaks('a white launch screen', 'charcoal', (d) => edit(join(d, 'ios/Runner/Base.lproj/LaunchScreen.storyboard'), /red="[\d.]+" green="[\d.]+" blue="[\d.]+"/, 'red="1" green="1" blue="1"'))
breaks('an icon with transparency', 'no transparency', (d) => { const f = join(d, 'ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-1024x1024@1x.png'), b = readFileSync(f); b[25] = 6; writeFileSync(f, b) })
breaks('an icon file that is not in the list', 'same set', (d) => cpSync(join(d, 'ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-20x20@1x.png'), join(d, 'ios/Runner/Assets.xcassets/AppIcon.appiconset/Icon-App-21x21@1x.png')))
breaks('Android without the network permission', 'Android: the name', (d) => edit(join(d, 'android/app/src/main/AndroidManifest.xml'), /\s*<uses-permission android:name="android.permission.INTERNET"\/>/, ''))

// the App Store material, on a copy
const freshStore = () => { rmSync(join(T, 'store'), { recursive: true, force: true }); cpSync(STORE, join(T, 'store'), { recursive: true }); cpSync(PRIVACY, join(T, 'privacy')); return join(T, 'store') }
const storeBreaks = (what, rule, damage) => {
  const dir = freshStore(); damage(dir)
  const failed = storeRules(dir, join(T, 'privacy')).filter(([, pass]) => !pass).map(([name]) => name)
  check(`${what}: caught`, failed.some((n) => n.includes(rule)), failed.join(' | ') || 'every check still passed')
}
const baseStore = storeRules(freshStore(), join(T, 'privacy')).filter(([, pass]) => !pass).map(([name]) => name)
check('the copy of the store folder passes every rule', !baseStore.length, baseStore.join(' | '))
storeBreaks('a subtitle of 31 characters', 'English listing: nothing is longer', (d) => edit(join(d, 'listing-en.md'), 'Sportswear delivered in Kuwait', 'Sportswear, delivered in Kuwait'))
storeBreaks('Arabic keywords with a word twice', 'Arabic listing: the keywords', (d) => edit(join(d, 'listing-ar.md'), ',توصيل\n', ',جيم\n'))
storeBreaks('an English word of the name among the keywords', 'English listing: the keywords', (d) => edit(join(d, 'listing-en.md'), 'gym,activewear', 'sporta,activewear'))
storeBreaks('a picture at another size', 'English pictures', (d) => { const f = join(d, 'screenshots/en/03-product.png'), b = readFileSync(f); b.writeUInt32BE(1290, 16); writeFileSync(f, b) })
storeBreaks('a picture missing in Arabic', 'Arabic pictures', (d) => rmSync(join(d, 'screenshots/ar/06-sporta-ai.png')))
storeBreaks('the answers for Apple saying a question is linked to the person, the file saying it is not', 'name the same data', (d) => edit(join(d, 'privacy-answers.md'), /(\*\*Customer Support\*\* \| [^|]+ \|) No \|/, '$1 Yes |'))
storeBreaks('the app\'s file collecting an e-mail address the answers do not name', 'name the same data', () => edit(join(T, 'privacy'), 'NSPrivacyCollectedDataTypePhoneNumber', 'NSPrivacyCollectedDataTypeEmailAddress'))
storeBreaks('a reviewer\'s note without the warning about real orders', 'says an order is real', (d) => edit(join(d, 'review-notes.md'), 'REAL cash-on-delivery order', 'cash-on-delivery order'))

// the two generated sets, in a folder of their own: written, found current, then damaged
const S = join(T, 'sounds'), env = { SPORTA_SOUNDS_DIR: S + '/' }
r = run('make-ai-sounds.mjs', [], env); const made = existsSync(S) ? readdirSync(S).sort().join() : ''
check('the sounds maker writes its four files where it is told', r.code === 0 && made === 'answer.wav,failed.wav,sent.wav,tick.wav' && run('make-ai-sounds.mjs', ['--check'], env).code === 0, made + ' ' + r.out)
const tick = readFileSync(join(S, 'tick.wav')); tick[60] ^= 1; writeFileSync(join(S, 'tick.wav'), tick)
r = run('make-ai-sounds.mjs', ['--check'], env); check('one changed sample in a sound: caught', r.code === 1 && /FAIL tick\.wav/.test(r.out) && (r.out.match(/^ok {3}/gm) || []).length === 3, r.out)
rmSync(join(S, 'sent.wav')); r = run('make-ai-sounds.mjs', ['--check'], env); check('a sound that is not there: caught', r.code === 1 && /FAIL sent\.wav/.test(r.out), r.out)
const F = join(T, 'facts'), fenv = { SPORTA_APP_DIR: F }
mkdirSync(join(F, 'lib/src'), { recursive: true }); mkdirSync(join(F, 'assets'), { recursive: true })
r = run('generate-app-facts.mjs', ['--check'], fenv); check('facts that were never written: caught', r.code === 1 && /stale: .*icon_shapes\.dart.*facts\.json/.test(r.out), r.out)
r = run('generate-app-facts.mjs', [], fenv)
check('the generator writes the two files the app has, byte for byte', r.code === 0 && ['lib/src/icon_shapes.dart', 'assets/facts.json'].every((f) => readFileSync(join(F, f)).equals(readFileSync(join(ROOT, 'sporta-app', f)))) && run('generate-app-facts.mjs', ['--check'], fenv).code === 0, r.out)
edit(join(F, 'assets/facts.json'), '"capital"', '"capitol"')
r = run('generate-app-facts.mjs', ['--check'], fenv); check('one changed word in the facts: caught', r.code === 1 && /stale: .*facts\.json/.test(r.out) && !/icon_shapes/.test(r.out), r.out)

rmSync(T, { recursive: true, force: true })
console.log(`\n${ok} passed, ${bad} failed`)
process.exit(bad ? 1 : 0)
