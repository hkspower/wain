// The phone app's sound files, from the website's own recipe (src/lib/aiSounds.js): four short mono WAVs, 16 bit, 44.1 kHz.
//
//   node scripts/make-ai-sounds.mjs            writes ../sporta-app/assets/sounds/{sent,tick,answer,failed}.wav
//   node scripts/make-ai-sounds.mjs --check    says whether the files are the recipe's (test:app-files runs it)
//
// The files are the Sporta app's (sporta-app). The small Sporta AI app plays the same ones, out of that package.
// SPORTA_SOUNDS_DIR names another folder (the test checks a copy).
//
// The website calculates its sounds in the browser and ships no file; a phone app plays files. One recipe, so both sound alike.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderSound, SOUND_NAMES } from '../src/lib/aiSounds.js'

const RATE = 44100
const DIR = process.env.SPORTA_SOUNDS_DIR || new URL('../../sporta-app/assets/sounds/', import.meta.url).pathname

export function wav(samples, rate = RATE) {
  const b = Buffer.alloc(44 + samples.length * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((s, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), 44 + i * 2))
  return b
}

if (process.argv[1]?.endsWith('make-ai-sounds.mjs')) {
  const check = process.argv.includes('--check')
  if (!check) mkdirSync(DIR, { recursive: true })
  let same = true
  for (const name of SOUND_NAMES) {
    const file = join(DIR, `${name}.wav`)
    const want = wav(renderSound(name, RATE))
    if (check) {
      let have = null
      try { have = readFileSync(file) } catch { /* not there */ }
      const ok = !!have && have.equals(want)
      same &&= ok
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}.wav ${ok ? 'is the recipe\'s' : 'is not the recipe\'s: run node scripts/make-ai-sounds.mjs'}`)
    } else {
      writeFileSync(file, want)
      console.log(`${name}.wav ${want.length} bytes`)
    }
  }
  process.exit(same ? 0 : 1)
}
