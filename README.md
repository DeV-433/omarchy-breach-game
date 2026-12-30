# Breach v1.2.8

A neon arena first-person shooter for [Omarchy](https://omarchy.org)'s Game Vibes. Fight sector after sector of a hostile grid, pick an upgrade after each one, and topple a boss every fifth sector: a Warden and the Thumper by turns. It runs endlessly: your score and the furthest sector you reach are saved, along with your best runs, and a run in progress is saved at the start of every sector so you can pick it up later.

It's one HTML file built on three.js. It takes on your desktop's Omarchy theme, with glowing bloom in dark themes.

## What's new in 1.2.8

- Bloom now keeps the arena and weapon edges smooth with up to 4× multisampling at the selected resolution.
- The skyline has layers of distant buildings in the sunset haze. Floor panels catch the light from the sky and walls, and cover casts soft contact shadows.
- The rifle has rounded enamel panels and a recessed rear dial. Cover has inset lights and vents.

## 1.2.7

- The Warden waits for both laser walls to pass you before signaling its next attack. Turret beams switch off when a wall is about 1.1 seconds away, then show their usual 1.4-second warning before firing again.

## 1.2.6

- Enemies route around cover. Drones can cross low vaults and approach from the sides. Crawlers weave less in tight turns, and Brutes wait for an opening before releasing a ring.
- Gunners and Lancers move to regain sight of you. Breaking sight makes Gunners and Bulwarks charge up again. Bulwarks back away and strafe when their shields break. Chargers check for a clear dash and commit to their line when the warning starts.
- Turrets set their sweep at deployment. Mini-Thumpers spread out, and the Thumper anticipates your route. Its charge warning and two-second opening stay intact even if it drops below half health mid-charge.
- Easy enemies aim at your current position. On Normal and Hard they react faster and lead steady movement by increasing amounts. Change direction to throw off their aim. A Lancer stops tracking for the final 0.45 seconds before firing.
- The Warden follows a fixed pattern on Easy. On Normal and Hard it can bring a wall or reinforcements forward when you hide and deploy turrets earlier if you keep your distance. Every full rotation still includes all eight attacks.

## 1.2.5

- Enemies of the same type share draw calls for their bodies, optics and shadows. Each enemy still flashes and charges independently.
- The rifle has a shoulder stock visible in tall windows and at wide fields of view. Larger radar contacts and a clearer direction marker help distinguish nearby threats.
- Results and past runs fit the available space based on the actual scores and dates. The current run is highlighted, and settings controls have clearer selection states.

## 1.2.4

- Pause, settings and upgrade screens reuse the last rendered arena until it changes. Empty arenas reuse their shadow map. Resizing a tiled window batches changes to the 3D buffers.
- Shader preparation skips duplicate pool entries. Combat updates visit active enemies and occupied blocks of sparks. Radar rings and cover paths are cached.
- Frame timing follows the display clock. Slow frames count fully in the FPS readout while physics keeps its 120 Hz step. Mouse aim uses early movement events when available. Switching workspaces clears pending inputs.
- Weapons pull back near cover. Enemy outlines adjust to theme brightness. Damage, low ammo and recharged abilities briefly highlight the existing readouts. Reduced motion disables the highlights.
- On superwide displays, the HUD stays closer to the center and Auto FOV reduces edge stretching.
- WebGL interruptions pause the run until graphics return. A second local copy protects sector checkpoints against damaged data. Finished audio sources disconnect from the mixer.

## 1.2.3

- The HUD extends from the screen edges and takes up less space in short and narrow windows. Boss health replaces the wave display during boss fights.
- Pause shows your sector, wave and exact Nova charge above one row of shortcuts. Combat prompts disappear until you resume. Personal records are on the title screen.
- Dark themes have a deeper twilight gradient, shaded tower faces, stronger panel lighting and a floor grid aligned with the tiles.

## 1.2.2

- Light themes use more of the Omarchy palette for the sunset, skyline, arena and weapon details. Shaded floor panels and stronger shadows reduce glare, and jump, reload and boss cues have higher contrast.
- Both modes now feature stepped rooftops and illuminated antennas in place of the overhead rings and the arcs around the sun.

## 1.2.1

- A themed loading screen appears before WebGL starts and stays up until the first arena frame is ready. It respects reduced motion and OLED settings.
- Shader preparation uses parallel compilation where the browser supports it. Both the standard and bloom rendering paths warm up before deployment.

## 1.2.0

- Startup prepares shaders using one example from each pool of identical objects.
- Crowded fights batch repeated enemy details, check nearby enemies for collisions and upload only live sparks and projectiles. Physics still runs at 120 Hz.
- Paused screens reuse shadows, and charging enemies now freeze when you pause. Resizing avoids redundant changes to the bloom buffers.
- Spatial audio reuses panners and the arena impulse response across sectors while clearing old reflections.

## Install

On Omarchy, open the menu and go to **Install > Gaming > Game Vibes**, then paste this repository's URL. Or run:

```bash
omarchy games vibes install https://github.com/DeV-433/omarchy-breach-game
```

Breach then appears in Game Vibes in the app launcher (Super + Space).

## Controls

| Key | Action |
|---|---|
| W A S D | Move and strafe |
| Mouse | Aim (click the game to capture the mouse) |
| ← → / ↑ ↓ | Turn / move, for keyboard-only play |
| Left click / F | Fire (hold) |
| Right click | Aim down sights (hold): zoom in, steadier aim |
| Space | Jump: onto low cover, over rings and crawlers; land on enemies to stomp them |
| R | Reload; press R again while the cursor is in the bright zone for a perfect, overcharged reload |
| Shift | Dash, untouchable while dashing |
| E | Nova blast, charged by kills |
| 1 2 3 | Pick an upgrade after a sector (or ← → and Space, or click) |
| N (title screen) | Discard a saved run and start a new one |
| [ ] | Mouse sensitivity |
| ? | Settings and controls |
| Esc / P | Pause and resume |
| Q (while paused) | Back to Game Vibes |
| M | Sound on or off |

## What's in it

- **Outer lanes.** The arena spans 56 × 56 units. Pink chevrons mark jump pads in the four corners. Press Space on one to jump high enough to clear tall cover. Distant enemies appear as triangles at the edge of the radar.
- **Cyan relays.** Run through a floating diamond for six seconds of +35% weapon damage, or shoot it for an eight-unit blast that stuns ordinary enemies. Solid cover blocks the blast. Each relay recharges independently in 24 seconds. The ring on the floor shows its progress.
- **Precision shots.** Aim at the glowing eye on a gunner, sniper, Bulwark, Thumper or Warden for double damage. A Lucky Strike deals triple damage instead. A Bulwark’s shield still blocks frontal shots unless you use the railgun.
- **Upgrade cards.** The striped segment shows the level you’ll gain. The numbers show how a stat changes if you pick that card.
- **Sectors and bosses.** Waves of enemies teleport in, with a warning before each one arrives. Clear a sector to pick one of three upgrades. Every fifth sector holds a boss: a Warden at sectors 5, 15, 25…, the Thumper at 10, 20, 30….
- **Enemies.** Drones, gunners, chargers, brutes that split when killed, crawlers that slither along the ground and rear up to bite, lancers that aim a laser before firing, bulwarks that hide behind shields, and, once the first Warden falls, mini-thumpers that rush to your side and blast a short-range shockwave along the floor.
- **Wardens.** Bosses that fire fans and spirals of shots, summon minions, sweep a towering laser wall across the arena (too tall to jump: run for its gap or dash through it), and drop turrets that sweep beams along the floor.
- **The Thumper.** A boss that rushes to your side in an instant, charges, and blasts a shockwave across the whole arena, then stands spent for two seconds, taking double damage, before it comes again, leaving lesser enemies behind wherever it set off from.
- **Jumping.** Rings and beams that travel along the floor can only be jumped, or dashed through. A JUMP warning closes in under the crosshair as one approaches, and turns red at the moment to jump.
- **Weapon mods.** Enemies sometimes drop Scatter (a shotgun that loads shell by shell), a Railgun, or Storm (a rapid-fire minigun). A mod lasts until the sector ends, and each has its own crosshair and recoil.
- **Ammo.** Ammo is limited, and enemies drop more when you run low. When you're completely out, a last-chance reload appears. Miss it, and you have to reach an ammo cache somewhere in the arena while enemies hunt you.
- **Saved runs.** The run is saved at the start of each sector you reach: sector, score, health, upgrades, ammo and difficulty. Leave or reload mid-run and the title screen offers to resume it (Space) at the start of that sector, or to start fresh (N). Dying ends the run and clears the save.
- **Sound effects.** Breach layers 43 clips generated with OpenAI Sound, from boot strikes and magazine catches to railgun blasts and the Warden’s electrical wall. The clips are embedded in the game as one Opus recording and decoded once at startup. No downloads or sound service are needed to play.
- **Audio settings.** Press `?` on the title or pause screen and select Audio. Lower Weapon volume to soften your gunfire and reloads while keeping enemies and warnings audible. Adjust Effects volume for all effects, including weapons and menus. Master volume controls the entire mix. Press `M` to mute or unmute without losing those settings.
- **Afterglow.** Web Audio plays the adaptive score live. The score builds as the arena fills, with a high arpeggio for the Warden and a low, syncopated pulse for the Thumper. Jump warnings and sniper locks briefly lower both music and combat sounds. Set Music volume to zero to hear effects alone.
- **Spatial audio.** Headphones (default) uses binaural HRTF positioning for ordinary stereo headphones. Speakers uses stereo panning. Both follow your view, soften sounds behind cover and add distance, Doppler shifts and short arena reflections. Off disables world positioning and reflections. Music, menu sounds and urgent jump cues stay independent of your view. The game outputs stereo and needs no surround driver.
- **Settings.** Press `?` and click a tab or use Tab and Shift+Tab to switch between Gameplay, Display, Audio and Controls. Use ↑ ↓ to select a setting and ← → to change it. Changes save automatically.
- **FOV scaling.** Auto (default) uses your Field of view setting as the vertical angle at 16:9. Wider windows reveal more on the sides. Beyond 21:9, Auto slightly narrows the vertical view to soften peripheral stretching. Taller windows expand the vertical view to preserve horizontal coverage. Above 120° of vertical view, the correction tapers toward 135° to limit edge distortion, so very narrow windows may still show less on the sides. Aiming and dashing keep their zoom ratios. Choose Fixed vertical under Display to use the original camera behavior.
- **Motion blur.** Under Display, choose Off, Low (default), Medium or High. Mouse and keyboard turns blur the arena in the direction of motion. The weapon and HUD stay sharp, and aiming down sights reduces the effect. Reduced motion disables it. With bloom on, the game applies blur in the existing output shader. With bloom off, turns require an extra framebuffer copy and draw. Choose Off to avoid that cost.
- **OLED mode.** Open Display in `?` to switch it on or off. It starts on for dark themes and off for light themes. Dark themes get a black backdrop, deeper floor shadows and softer bloom. In either theme, OLED mode reduces full-screen flashes, lowers HUD brightness and moves the readouts by up to three pixels while keeping the borders and your aim fixed. Reduced motion disables the shift. Menus dim after a minute of inactivity and wake on input.
- **3D resolution.** Native is the default and stays at 100% render scale (up to 2× device pixel ratio). Existing saved choices are preserved. Dynamic adjusts between 65% and 100% based on sustained frame times. Choose 75% for a fixed lower GPU load. Menus and the HUD stay at full resolution.
- **Anti-aliasing.** With bloom on, the arena and weapon use 4× multisampling where supported, falling back to 2× or no multisampling. This smooths edges at the selected resolution and increases GPU load. With bloom off, the browser handles canvas anti-aliasing.
- **Difficulty.** Easy, Normal or Hard, set in the settings and locked in when a run starts. Higher difficulties bring more enemies with stronger attacks, faster reactions, more flanking and better aim against moving targets. They also reduce supplies and narrow the reload windows. Easy scores ×0.6 and Hard scores ×1.6. Past runs show which mode they were played on.

## Regression tests

Run these commands from the game folder on Omarchy with Chromium, npm and
Node.js installed. The test uses the shared `../three.min.js` and an isolated
browser profile. It never reads or changes your saved scores.

```bash
deps=$(mktemp -d)
npm install --prefix "$deps" --ignore-scripts --no-save --no-audit --no-fund playwright-core@1.56.1
NODE_PATH="$deps/node_modules" node tests/game.cjs
NODE_PATH="$deps/node_modules" node tests/bench.cjs
```

Set `CHROME` and `THREE_JS` to override the executable and renderer paths.
The game tests default to SwiftShader. For a faster local run on Linux with
hardware acceleration, set `ANGLE=gl-egl`. Run one or more profiles by name
to focus on a change. The optional `fullhd` profile runs the dark arena at
1920×1080.

```bash
NODE_PATH="$deps/node_modules" node tests/game.cjs systems
NODE_PATH="$deps/node_modules" ANGLE=gl-egl node tests/game.cjs fullhd
```

CI verifies the renderer checksum and runs four jobs in parallel. The default
game profiles are `ultrawide`, `portrait` (light theme and reduced motion) and
`systems` (audio, difficulty and enemy tactics). The fourth job runs the full
benchmark. Markdown-only changes skip CI, and newer runs supersede older
ones for the same event and ref.

The game tests exercise keyboard controls, long frames, pause, restart and
saved scores. Audio checks decode every clip, render stereo output and exercise
volume controls, warning cancellation, crowded fights and pause cleanup.
Startup checks cover input during loading, reduced motion and the fallback for
browsers without parallel shader compilation. Performance checks cover collision
order, particle wraparound, instance culling, paused shadows, buffer resizing
and spatial audio reuse. Combat tests exercise all enemy types on all three
difficulties, including routes around cover and the timing of attack warnings.
The suite also simulates a damaged save and WebGL
context loss and restoration where supported.

The benchmark runs seeded crowd, boss and pause scenarios at 800×450. It
measures frame times including GPU readback, counts draw calls and checks for
resource growth across repeated sector changes. Use the same machine and
browser to compare builds. Pass an older HTML file as the first argument to
benchmark that version. Timings are diagnostic. The checks require stable GPU
resource counts and no further arena draws once pause settles.

Game versions use major.minor.patch in the page metadata.
