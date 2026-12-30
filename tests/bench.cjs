// Reproducible scene workload, including GPU completion. Use the same machine,
// browser and viewport for comparisons. Wall times are diagnostic, not CI gates.
const { withGame } = require('./browser.cjs');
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
  sync();
  if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw Error('WebGL benchmark failed');
  return results;
}

withGame({
  file: process.argv[2],
  script: 'window.bench = ' + benchmark + ';',
  args: ['--mute-audio'],
  angle: 'gl-egl'
}, async (newPage, url) => {
  const page = await newPage({ width: 800, height: 450 });
  await page.goto(url + '#seed=17');
  await page.waitForFunction(() => !!window.bench);
  const result = await page.evaluate(() => window.bench());
  console.log(JSON.stringify(result));
  assert.ok(result.crowd.calls && result.boss.calls, 'missing combat draws');
  if (!process.argv[2]) assert.equal(result.paused.calls, 0, 'settled pause submitted GPU work');
  assert.ok(result.stableResources, 'GPU resources grew across identical sector cycles');
}).catch(error => { console.error(error); process.exitCode = 1; });
