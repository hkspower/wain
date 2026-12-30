const sharp = require('sharp');
const base = '/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/ik4k';
const src = { new: base + '/drift.png', newjpg: base + '/drift.jpg', old: '/home/user/wain/press/ik/4k/drift.jpg' };
const regions = {
  whole: [0, 0, 3840, 2160],
  'road foreground (y 1700-2100)': [600, 1700, 2600, 400],
  'road left mid (x 200-800,y 1000-1300)': [200, 1000, 600, 300],
  'sky top-left': [0, 0, 800, 200],
  'right rail glare (x 2800-3800,y 760-1040)': [2800, 760, 1000, 280],
};
(async () => {
  for (const [rn, [l, t, w, h]] of Object.entries(regions)) {
    for (const k of ['new', 'old']) {
      const { data, info } = await sharp(src[k]).extract({ left: l, top: t, width: w, height: h }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      let s = [0, 0, 0], hot = 0, black = 0, n = info.width * info.height, lum = 0;
      for (let i = 0; i < data.length; i += 3) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        s[0] += r; s[1] += g; s[2] += b;
        const y = 0.2126 * r + 0.7152 * g + 0.0722 * b; lum += y;
        if (r >= 250 && g >= 250 && b >= 250) hot++;
        if (y < 4) black++;
      }
      console.log(rn.padEnd(44), k.padEnd(4), 'meanRGB', s.map((v) => (v / n).toFixed(1)).join(','), 'lum', (lum / n).toFixed(1), 'pinned>=250', (100 * hot / n).toFixed(2) + '%', 'black<4', (100 * black / n).toFixed(2) + '%');
    }
  }
  const m = await sharp(src.new).metadata(); const mo = await sharp(src.old).metadata();
  console.log('new png', m.width, m.height, m.channels, 'old jpg', mo.width, mo.height);
})();
