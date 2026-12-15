<img src="assets/fire.svg" width="64" height="64" alt="">

# Fireplaces

An offline fireplace for the web, Android TV and Samsung Tizen TV. The self-contained HTML player needs WebGL 2 and Web Audio. No media files, services or network connection are required during playback.

## Play

Run `npm ci` and `npm run build`, then open `dist/index.html` in a browser with hardware acceleration. Playback starts muted. Click the speaker or press **M** for sound. The controls fade away when idle.

- Select **Oak Hearth** or **Silver Birch** to start a new stack. Changing scenes resets the fire.
- Open **Firewood** to add a log, toggle automatic refilling or change burn speed. At 30×, the initial logs should start breaking up within seconds. Gravity and airflow stay at normal speed. When auto refill is off, the fire dies back to coals and goes dark. Adding a log rekindles it.
- Open the sliders for flame intensity, brightness, sparks, volume, low roar, crackle and wood pops. The sleep timer pauses playback and fades to black.
- Use the arrow keys or a remote to navigate. Enter selects, left and right change a slider, and Back closes a panel. **L** adds a log, **Space** pauses or resumes, and **F** toggles fullscreen on supported browsers.
- The player saves preferences locally. It starts a fresh fire at launch.

## Simulation

Three.js renders procedural geometry for the wood, grate, coal bed and firebox. A GPU fluid solver steps an 80 × 64 × 36 grid at 32 Hz. Moving wood blocks the flow and provides heat. Semi-Lagrangian transport, a temperature correction pass, buoyancy, cooling and iterative pressure projection drive the plume. A depth-limited volume ray march adds small turbulent details and integrates light through the gas. Output resolution and ray samples adapt to frame time.

Cannon handles the stack at 90 Hz with gravity, contact forces and friction. The fuel model reduces mass and collision radii, darkens fresh wood and splits weakened pieces into independently moving bodies. Heat transfer, burn rates and fracture thresholds are approximations for visual use. The solver does not predict chemical combustion or material stress.

Web Audio synthesizes overlapping noise beds, clusters of short resonances, wood impacts and stereo reflections. The same pop events trigger sparks and light pulses. The reference excerpts are excluded from all builds.

## Build and test

| Command | Result |
| --- | --- |
| `npm test` | Runs stack lifecycle tests and offline Chrome checks for rendering, controls, persistence, the timer and audio. Requires Chrome. |
| `npm run android` | Produces a locally signed `dist/fireplaces-debug.apk` for the TV launcher. Requires JDK 21, the Android 35 platform and Android build tools 36.0.0. Set `ANDROID_HOME` and optionally `BUILD_TOOLS` for a different installation. |
| `npm run tizen` | Stages a Samsung TV web project in `dist/tizen/` and checks the unsigned archive `dist/fireplaces-unsigned.wgt`. Requires zip and unzip. |

The Android wrapper reads the bundled HTML through a local WebView request handler and requests no internet permission. The debug signing key stays under `dist/`. Use an up-to-date WebView with WebGL 2 support.

The Tizen project targets Samsung TV profile 7.0 or later. Package the staged directory with a Samsung TV certificate profile for installation. The unsigned archive cannot be installed directly. Actual performance depends on the TV GPU and browser.

## References

The local study clips cover 02:10–02:40 of [the original hearth](https://www.youtube.com/watch?v=eyU3bRy2x44) and [the wider brick fireplace](https://www.youtube.com/watch?v=eXtaM4QM4hk). They are stored under the ignored `references/` directory.
