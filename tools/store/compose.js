// Puts the logo over the scene shots (made with scene.js) and saves each store image size into store/.
// Usage: node tools/store/compose.js <folder with scene-1920x1080.png, scene-800x1200.png, scene-1000.png>
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const R = path.resolve(__dirname, '..', '..') + '/';
const dir = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd(); // where the scene-*.png shots are
const jobs = [
  // name, w, h, scene, logo position css, logo scale, tagline?
  ['cover-landscape-1920x1080', 1920, 1080, 'scene-1920x1080.png', 'left:70px; bottom:70px; align-items:flex-start;', 1.6, true, 'radial-gradient(ellipse at 0% 100%, rgba(40,100,180,.45), transparent 60%)'],
  ['cover-portrait-800x1200', 800, 1200, 'scene-800x1200.png', 'left:0; right:0; bottom:60px; align-items:center;', 1.15, true, 'linear-gradient(0deg, rgba(40,100,180,.5), transparent 40%)'],
  ['cover-square-800x800', 800, 800, 'scene-1000.png', 'left:40px; bottom:40px; align-items:flex-start;', 1.0, false, 'radial-gradient(ellipse at 0% 100%, rgba(40,100,180,.5), transparent 65%)'],
  ['thumb-512x384', 512, 384, 'scene-1920x1080.png', 'left:20px; bottom:16px; align-items:flex-start;', 0.62, false, 'radial-gradient(ellipse at 0% 100%, rgba(40,100,180,.5), transparent 70%)'],
  ['thumb-512x512', 512, 512, 'scene-1000.png', 'left:20px; bottom:20px; align-items:flex-start;', 0.66, false, 'radial-gradient(ellipse at 0% 100%, rgba(40,100,180,.5), transparent 70%)']
];
(async () => {
  const b = await chromium.launch();
  const OUTD = path.join(R, 'store'); fs.mkdirSync(OUTD, { recursive: true });
  for (const [name, w, h, scene, pos, sc, tag, shade] of jobs) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    const html = `<!doctype html><html><head><style>
      @font-face { font-family: F; font-weight: 700; src: url("file://${R}vendor/fredoka/fredoka-latin-700-normal.woff2"); }
      @font-face { font-family: F; font-weight: 500; src: url("file://${R}vendor/fredoka/fredoka-latin-500-normal.woff2"); }
      html, body { margin: 0; width: ${w}px; height: ${h}px; overflow: hidden; font-family: F; }
      .bg { position: absolute; inset: 0; background: url("file://${dir}/${scene}") center / cover; }
      .shade { position: absolute; inset: 0; background: ${shade}; }
      .logo { position: absolute; ${pos} display: flex; flex-direction: column; line-height: .9; font-weight: 700; }
      .logo span { display: block; color: #fff; -webkit-text-stroke: ${5 * sc}px #1f7ad6; paint-order: stroke fill;
        text-shadow: 0 ${8 * sc}px 0 #1f7ad6, 0 ${16 * sc}px ${30 * sc}px rgba(0,30,80,.4); }
      .l1 { font-size: ${80 * sc}px; }
      .l2 { font-size: ${104 * sc}px; color: #ffc93c !important; -webkit-text-stroke-color: #e59a12 !important;
        text-shadow: 0 ${9 * sc}px 0 #e59a12, 0 ${18 * sc}px ${30 * sc}px rgba(80,40,0,.4) !important; }
      .tag { margin-top: ${16 * sc}px; font-size: ${26 * sc}px; font-weight: 500; color: #fff; -webkit-text-stroke: 0 !important;
        text-shadow: 0 2px 8px rgba(0,40,90,.7) !important; }
    </style></head><body><div class="bg"></div><div class="shade"></div>
      <div class="logo"><span class="l1">SNOW DAY</span><span class="l2">TYCOON</span>${tag ? '<span class="tag">Clear 4 million tiles of snow. Build a snow empire.</span>' : ''}</div>
    </body></html>`;
    const f = path.join(dir, 'tmp-' + name + '.html'); fs.writeFileSync(f, html);
    await p.goto('file://' + f, { waitUntil: 'load' });
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(OUTD, name + '.png') });
    fs.unlinkSync(f);
    await p.close();
  }
  await b.close();
  console.log(fs.readdirSync(OUTD));
})();
