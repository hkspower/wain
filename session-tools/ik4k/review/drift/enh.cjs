const sharp = require('sharp');
const base = '/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/ik4k';
const out = base + '/review/drift/';
const src = { new: base + '/drift.png', old: '/home/user/wain/press/ik/4k/drift.jpg' };
const jobs = JSON.parse(process.argv[2]);
(async () => {
  for (const [name, which, l, t, w, h, scale, gain, bias] of jobs) {
    let p = sharp(src[which]).extract({ left: l, top: t, width: w, height: h });
    if (scale && scale !== 1) p = p.resize({ width: Math.round(w * scale) });
    p = p.linear(gain ?? 1, bias ?? 0);
    await p.jpeg({ quality: 92 }).toFile(out + name + '.jpg');
    console.log('ok', name);
  }
})();
