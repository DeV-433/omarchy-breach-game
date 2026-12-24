// Reproducible scene workload, including GPU completion. Use the same machine,
// browser and viewport for comparisons. Wall times are diagnostic, not CI gates.
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

function benchmark() {
  const gl = renderer.getContext(), pixel = new Uint8Array(4);
  const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  const results = { startupMs: Math.round(performance.now()) };
  renderer.info.autoReset = false;
  const step = typeof advanceFrame === 'function' ? () => advanceFrame(1/60) : frame;
  if (step === frame) _clock.getDelta = () => 1/60; // Compare with 1.2.3.
  startRound(); finishDeployment();
  function setup(boss) {
    startSector(boss ? 10 : 14);
    phase = 'fight'; queue = []; bannerT = 0; invuln = 60;
    if (boss) activate('thumperBoss', 0, -7);
    for (let i = 0; i < (boss ? 8 : 36); i++) {
      activate(['gunner','charger','drone'][i%3], (i%9-4)*3, 8-Math.floor(i/9)*5);
    }
  }
  function sample(label) {
    for (let i = 0; i < 10; i++) step();
    sync();
    const times = [];
    renderer.info.reset();
    for (let i = 0; i < 60; i++) {
      const start = performance.now();
      step(); sync();
      times.push(performance.now() - start);
    }
    times.sort((a,b) => a-b);
    results[label] = { medianMs: +times[29].toFixed(2), p95Ms: +times[56].toFixed(2),
      calls: renderer.info.render.calls, programs: renderer.info.programs.length, ...renderer.info.memory };
  }
  setup(false); sample('crowd');
  setup(true); sample('boss');
  show('paused'); sample('paused');
  show('playing');
  // Repeat the same transitions after both scenes have been resident.
  const cycle = () => {
    for (let i = 0; i < 8; i++) { setup(i%2); step(); }
    return [renderer.info.memory.geometries, renderer.info.memory.textures, renderer.info.programs.length];
  };
  cycle();
  const before = cycle(), after = cycle();
  results.stableResources = before.every((n, i) => n >= after[i]);
  return results;
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'breach-bench-'));
  let browser;
  try {
    fs.mkdirSync(path.join(tmp,'game'));
    fs.copyFileSync(process.env.THREE_JS || path.join(__dirname,'../../three.min.js'), path.join(tmp,'three.min.js'));
    const file = path.join(tmp,'game/index.html');
    const game = fs.readFileSync(process.argv[2] || path.join(__dirname,'../index.html'),'utf8');
    fs.writeFileSync(file, game.replace('renderer.setAnimationLoop(frame);', () => 'window.bench = ' + benchmark + ';'));
    browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium',
      args: ['--enable-unsafe-swiftshader', '--use-angle=' + (process.env.ANGLE || 'gl-egl'), '--mute-audio'] });
    const page = await browser.newPage({viewport:{width:800,height:450}});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(pathToFileURL(file).href + '#seed=17');
    await page.waitForFunction(() => !!window.bench);
    const result = await page.evaluate(() => window.bench());
    console.log(JSON.stringify(result));
    assert.deepEqual(errors, []);
    if (!process.argv[2]) assert.equal(result.paused.calls, 0, 'settled pause submitted GPU work');
    assert.ok(result.stableResources, 'GPU resources grew across identical sector cycles');
  } finally {
    await browser?.close();
    fs.rmSync(tmp, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
