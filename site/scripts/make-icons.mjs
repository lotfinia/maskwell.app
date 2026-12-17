// Writes the site's icon set from a square logo mark (PNG or SVG), using headless Chrome's canvas, so it adds
// no image library:
//   public/favicon.ico (16, 32, 48), favicon-32.png, favicon-192.png: the mark on a clear ground;
//   public/apple-touch-icon.png (180): the mark on a solid ground, as iOS wants an opaque icon;
//   public/icon-512.png: the link-preview image, the mark on the solid ground with room around it.
// Base.astro links each file once it exists; until then public/favicon.svg is the placeholder.
//
//   npm run icons -- <mark.png|mark.svg> [--ground #ffffff]
//
// Needs Google Chrome or Chromium; set CHROME_PATH if it isn't found.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const groundAt = args.indexOf('--ground');
const ground = groundAt >= 0 ? args[groundAt + 1] : '#ffffff';
const src = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--ground');
if (!src || !existsSync(src)) {
  console.error('Give a square logo mark: npm run icons -- path/to/mark.png [--ground #ffffff]');
  process.exit(1);
}
const mark = readFileSync(resolve(src));
const type = extname(src).toLowerCase() === '.svg' ? 'image/svg+xml' : 'image/png';
const out = join(site, 'public');
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chromePath = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
if (!chromePath) {
  console.error('Google Chrome or Chromium not found. Install one, or set CHROME_PATH.');
  process.exit(1);
}
const server = createServer((req, res) => {
  const isMark = req.url.startsWith('/mark');
  res.writeHead(200, { 'content-type': isMark ? type : 'text/html' });
  res.end(isMark ? mark : '<!doctype html><body></body>');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const profile = mkdtempSync(join(tmpdir(), 'icons-'));
const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--disable-gpu', 'about:blank'], { stdio: 'ignore' });
try {
  let port;
  for (let i = 0; i < 200 && !port; i++) { try { port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {} if (!port) await sleep(150); }
  let target;
  for (let i = 0; i < 75 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} if (!target) await sleep(200); }
  if (!target) throw new Error('Chrome opened no page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, (d) => (d.error ? rej(new Error(d.error.message)) : res(d.result))); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.navigate', { url: `${base}/page.html` });
  await sleep(600);

  const js = `(async () => {
    const img = new Image(); img.src = '/mark'; await img.decode();
    const W = img.naturalWidth || 1024, H = img.naturalHeight || 1024;
    // Draw at a size, the mark fitted to a share of the square, on a ground or clear. Large marks are halved in
    // steps first, for a clean downscale.
    function render(size, fill, bg) {
      let src = img, sw = W, sh = H;
      const target = size * fill;
      while (Math.max(sw, sh) * 0.5 > target) {
        const t = document.createElement('canvas'); t.width = Math.round(sw / 2); t.height = Math.round(sh / 2);
        const tg = t.getContext('2d'); tg.imageSmoothingQuality = 'high'; tg.drawImage(src, 0, 0, t.width, t.height);
        src = t; sw = t.width; sh = t.height;
      }
      const c = document.createElement('canvas'); c.width = size; c.height = size;
      const g = c.getContext('2d');
      if (bg) { g.fillStyle = bg; g.fillRect(0, 0, size, size); }
      g.imageSmoothingQuality = 'high';
      const scale = target / Math.max(W, H), dw = W * scale, dh = H * scale;
      g.drawImage(src, (size - dw) / 2, (size - dh) / 2, dw, dh);
      return c.toDataURL('image/png');
    }
    return JSON.stringify({
      f16: render(16, 1, null), f32: render(32, 0.96, null), f48: render(48, 0.94, null), f192: render(192, 0.9, null),
      apple: render(180, 0.74, ${JSON.stringify(ground)}), og: render(512, 0.62, ${JSON.stringify(ground)}),
    });
  })()`;
  const r = await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
  const res = JSON.parse(r.result.value);
  const buf = (u) => Buffer.from(u.split(',')[1], 'base64');
  writeFileSync(join(out, 'favicon-32.png'), buf(res.f32));
  writeFileSync(join(out, 'favicon-192.png'), buf(res.f192));
  writeFileSync(join(out, 'apple-touch-icon.png'), buf(res.apple));
  writeFileSync(join(out, 'icon-512.png'), buf(res.og));
  // favicon.ico: PNG entries at 16, 32 and 48.
  const pngs = [[16, buf(res.f16)], [32, buf(res.f32)], [48, buf(res.f48)]];
  const head = Buffer.alloc(6); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let offset = 6 + 16 * pngs.length;
  const dir = [];
  for (const [s, p] of pngs) {
    const e = Buffer.alloc(16);
    e.writeUInt8(s, 0); e.writeUInt8(s, 1); e.writeUInt8(0, 2); e.writeUInt8(0, 3); e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(p.length, 8); e.writeUInt32LE(offset, 12);
    dir.push(e);
    offset += p.length;
  }
  writeFileSync(join(out, 'favicon.ico'), Buffer.concat([head, ...dir, ...pngs.map((x) => x[1])]));
  console.log('Wrote public/favicon.ico, favicon-32.png, favicon-192.png, apple-touch-icon.png and icon-512.png. Replace public/favicon.svg with the mark too, or delete it.');
  ws.close();
} finally {
  chrome.kill();
  server.close();
  await sleep(200);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
