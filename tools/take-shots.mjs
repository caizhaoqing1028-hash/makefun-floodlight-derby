// Takes the entry's screenshots of the real game: serves game/, opens each ?shot= scene from
// shots.json in headless Chrome at 1280x720 through the DevTools protocol, waits for the scene to
// say it is ready, and saves a JPEG under 256 KiB in screenshots/ (or --out <dir>).
//   node tools/take-shots.mjs [--only name] [--out dir] [--query "?shot=..."]
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const outDir = opt('--out') || join(root, 'screenshots');
const only = opt('--only');
const single = opt('--query');
const PORT = 8040;
const DEBUG_PORT = 9440;
const WIDTH = 1280, HEIGHT = 720;
const MAX_BYTES = 250 * 1024;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
].find((p) => existsSync(p));

async function cdpConnect() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('Chrome did not open its debugging port');
}

function client(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const waiting = new Map();
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); }
    if (msg.method === 'Runtime.exceptionThrown') console.log('  page error:', msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') console.log('  console.error:', msg.params.args.map((a) => a.value ?? a.description).join(' '));
  };
  const open = new Promise((r) => { ws.onopen = r; });
  const send = async (method, params = {}) => {
    await open;
    const my = ++id;
    return new Promise((resolve) => { waiting.set(my, resolve); ws.send(JSON.stringify({ id: my, method, params })); });
  };
  return { send, close: () => ws.close() };
}

async function capture(cdp, query, file) {
  await cdp.send('Page.navigate', { url: `http://localhost:${PORT}/index.html${query}` });
  const t0 = Date.now();
  for (;;) {
    await sleep(300);
    const r = await cdp.send('Runtime.evaluate', { expression: 'window.__shotReady === true', returnByValue: true });
    if (r.result?.result?.value === true) break;
    if (Date.now() - t0 > 90000) throw new Error(`timed out waiting for ${query}`);
  }
  await sleep(400);
  let quality = 92;
  for (;;) {
    const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality, captureBeyondViewport: false });
    const bytes = Buffer.from(shot.result.data, 'base64');
    if (bytes.length <= MAX_BYTES || quality <= 50) {
      writeFileSync(file, bytes);
      console.log(`${file}: ${bytes.length} bytes, quality ${quality}, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
      if (args.includes('--preview')) await preview(cdp, bytes, file.replace(/\.jpg$/, '-768.png'));
      return;
    }
    quality -= 4;
  }
}

/** What the judge's sheet shows of a cover: the shot shrunk to 768 wide. */
async function preview(cdp, bytes, file) {
  const html = `<body style="margin:0;background:#000"><img style="width:768px;height:432px;display:block" src="data:image/jpeg;base64,${bytes.toString('base64')}"></body>`;
  await cdp.send('Page.navigate', { url: `data:text/html;base64,${Buffer.from(html).toString('base64')}` });
  await sleep(500);
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 768, height: 432, scale: 1 } });
  writeFileSync(file, Buffer.from(shot.result.data, 'base64'));
  console.log(`${file}: preview at 768x432`);
}

const server = spawn(process.execPath, [join(root, 'serve.ts'), '--port', String(PORT)], { stdio: 'ignore' });
const profile = mkdtempSync(join(tmpdir(), 'fd-shots-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`,
  `--window-size=${WIDTH},${HEIGHT}`, '--hide-scrollbars', '--force-device-scale-factor=1',
  '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--mute-audio', 'about:blank',
], { stdio: 'ignore' });

try {
  await sleep(600);
  const cdp = client(await cdpConnect());
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
  mkdirSync(outDir, { recursive: true });
  if (args.includes('--sheet')) {
    // The judge's contact sheet: the cover 768 wide on top, the other shots in a row beneath.
    const names = JSON.parse(readFileSync(join(root, 'shots.json'), 'utf8')).map((s) => s.name);
    const src = (n) => `data:image/jpeg;base64,${readFileSync(join(root, 'screenshots', n)).toString('base64')}`;
    const cell = Math.floor((768 - 8) / 3);
    const html = `<body style="margin:0;background:#fff;width:768px"><img style="width:768px;display:block" src="${src(names[0])}"><div style="display:flex;gap:4px;margin-top:4px">${names.slice(1).map((n) => `<img style="width:${cell}px" src="${src(n)}">`).join('')}</div></body>`;
    await cdp.send('Page.navigate', { url: `data:text/html;base64,${Buffer.from(html).toString('base64')}` });
    await sleep(800);
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 768, height: 432 + 4 + Math.round(cell * 9 / 16), scale: 1 } });
    writeFileSync(join(outDir, 'sheet.png'), Buffer.from(shot.result.data, 'base64'));
    console.log(`${join(outDir, 'sheet.png')}: the judge's contact sheet`);
  } else if (single) {
    await capture(cdp, single, join(outDir, opt('--name') || 'probe.jpg'));
  } else {
    const shots = JSON.parse(readFileSync(join(root, 'shots.json'), 'utf8'));
    for (const s of shots) {
      if (only && s.name !== only) continue;
      await capture(cdp, s.query, join(outDir, s.name));
    }
  }
  cdp.close();
} finally {
  chrome.kill();
  server.kill();
}
