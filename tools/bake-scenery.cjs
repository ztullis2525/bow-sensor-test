// Paints the far mountains of every course, the trees and the plants once, and saves them in range/scenery.
// Run this again after changing LOOK, farView, TREES or PLANTS in range/mountain.js: serve the repository on a port, then
//   node tools/bake-scenery.cjs http://localhost:8123 [trees,plants,texas,...]
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage(), out = path.join(__dirname, '../range/scenery');
  await p.route('**/scenery/*', r => r.abort());   // paint afresh, not from the saved ones
  await p.goto(`${process.argv[2]}/range/?debug`); await p.waitForFunction(() => window.__fd, null, { timeout: 8000 }); const names = await p.evaluate(async () => (await import('./mountain.js')).LOOKS), only = process.argv[3]?.split(',');
  for (const n of ['trees', 'plants', ...names]) { if (only && !only.includes(n)) continue;
    const url = await p.evaluate(async n => {
      const m = await import('./mountain.js'); if (n === 'trees' || n === 'plants') return (n === 'trees' ? m.TREES() : m.PLANTS()).image.toDataURL('image/webp', n === 'trees' ? 0.7 : 0.8);
      const rt = m.farView(n).renderTarget, w = rt.width, h = rt.height, px = new Uint8Array(w * h * 4); __fd.gl.readRenderTargetPixels(rt, 0, 0, w, h, px);
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h); for (let y = 0; y < h; y++) im.data.set(px.subarray(y * w * 4, (y + 1) * w * 4), (h - 1 - y) * w * 4); g.putImageData(im, 0, 0); return c.toDataURL('image/webp', 0.86);
    }, n);
    const buf = Buffer.from(url.split(',')[1], 'base64'); fs.writeFileSync(path.join(out, `${n}.webp`), buf); console.log(n, Math.round(buf.length / 1024), 'KB');
  }
  await b.close();
})();
