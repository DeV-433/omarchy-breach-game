// The game and benchmark use the same disposable file layout. Never load the
// player's copy or profile directly, including when benchmarking an older file.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function stage(name, run) {
  const start = performance.now();
  try {
    await run();
    console.log('PASS', name, Math.round(performance.now() - start) + 'ms');
  } catch (error) {
    throw new Error(name + ' failed', { cause: error });
  }
}

function inject(html, marker, replacement) {
  assert.ok(html.includes(marker), 'Missing game test hook: ' + marker);
  return html.replace(marker, () => replacement);
}

async function withGame({ file, script, beforeWarmup, args, angle = 'swiftshader' }, run) {
  const root = path.resolve(__dirname, '..');
  let html = fs.readFileSync(file || path.join(root, 'index.html'), 'utf8');
  html = inject(html, 'renderer.setAnimationLoop(frame);', script);
  if (beforeWarmup) html = inject(html, 'await warmup();', beforeWarmup + '\nawait warmup();');
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'breach-'));
  let browser;
  try {
    fs.mkdirSync(path.join(tmp, 'game'));
    fs.copyFileSync(process.env.THREE_JS || path.join(root, '../three.min.js'), path.join(tmp, 'three.min.js'));
    const target = path.join(tmp, 'game/index.html');
    fs.writeFileSync(target, html);
    browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium',
      args: ['--enable-unsafe-swiftshader', '--use-angle=' + (process.env.ANGLE || angle), ...args] });
    // Startup failures can prevent the ready hook from ever being installed.
    // Report the browser error immediately instead of a later locator timeout.
    let fail;
    const failure = new Promise((_, reject) => { fail = reject; });
    const newPage = async viewport => {
      const page = await browser.newPage({ viewport });
      page.on('crash', () => fail(new Error('Chromium renderer crashed')));
      page.on('pageerror', fail);
      page.on('console', msg => { if (msg.type() === 'error') fail(new Error(msg.text())); });
      return page;
    };
    await Promise.race([run(newPage, pathToFileURL(target).href), failure]);
  } finally {
    await browser?.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

module.exports = { withGame, stage };
