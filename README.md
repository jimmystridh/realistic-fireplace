# Realistic Fireplace

**[Open the live fireplace](https://jimmystridh.github.io/realistic-fireplace/)** · Press **M** for sound and **F** for fullscreen.

A wood fire that runs offline in a browser, on Android TV or on Samsung Tizen TV. Your device simulates the flames, burning logs and sound in real time. Once built, the whole player fits in a single HTML file with no video stream, audio samples or server.

![Oak Hearth running in Chrome, with flames curling around split logs above a glowing coal bed](assets/oak-hearth.jpg)

## Build an offline copy

Use Node.js 20 or newer with npm, and a browser with hardware acceleration, WebGL 2 and Web Audio.

```sh
git clone https://github.com/jimmystridh/realistic-fireplace.git
cd realistic-fireplace
npm ci
npm run build
```

Open `dist/index.html` directly in your browser. You can copy that one file to another computer and play it offline. GitHub Pages publishes the same file on each push to `main`.

## Glödbädd

[Open Glödbädd](https://jimmystridh.github.io/realistic-fireplace/#glodbadd) for a view of glowing charcoal inside a soot-darkened firebox. The bed stays warm indefinitely.

On a phone, tap the fireplace to reveal the controls. Tap **Add log** to lay a split log on the embers. Once the tongs clear, tap again to build a stack. Open **Firewood** to check the burn stage and remaining fuel across all logs. Glödbädd always refills manually.

On desktop, use **Firewood → Add log** or press **A**. Tap **Fan coals**, use the wind button or press **L** for each gust. The coals brighten immediately. Repeated fanning helps fresh wood catch a little sooner, but it still needs time to dry. Adjust **Draft** for steady airflow and **Flames** for fire intensity.

Tap the speaker to hear the coals crackle even before you add wood. Fanning raises the sound of air moving through the bed. Use **Low roar** and **Crackle** to balance the two sounds.

The tongs place the first log toward the back so the glowing coals stay in view. Burning logs heat nearby wood. Once a section catches, it uses the same combustion and flame simulation as Oak Hearth.

## Try a fast burn

For a quick look at how the wood burns, open **Firewood**, turn off **Auto refill** and select **30×**. Watch the logs char, split and settle as the fire dies down. Press **L** to add a log and rekindle the coals. The faster setting speeds up the burn while gravity and airflow keep their usual pace.

## Settle in

- **Oak Hearth** and **Silver Birch** each start a fresh stack. The player remembers your settings between sessions.
- **Firewood** shows how much wood remains. Add logs yourself or let the tongs replenish the fire automatically.
- **Adjust fire and sound** controls flame intensity, brightness and sparks. Mix the low roar, crackle and wood pops independently.
- **Sleep timer** fades to black and pauses the fire after 15, 30, 60 or 120 minutes.

| Action | Keyboard or remote |
| --- | --- |
| Navigate and select | Arrow keys and Enter |
| Adjust a slider | Left and right |
| Close a panel | Back, Escape or Backspace |
| Pause or resume | Space or Play/Pause |
| Toggle sound | M |
| Fan coals in Glödbädd or add a log in the other scenes | L |
| Add a log in Glödbädd | A |
| Toggle fullscreen | F, where supported |

## v3 — Living Fire

Ash collects on the exposed faces of the coals. Fan the bed to sweep loose ash away and reveal hot seams. As the charcoal weakens, individual pieces settle and scatter flecks of ash and sparks.

Watch a fresh log at **1×**. Wisps rise from the warmer, damp sections and follow the airflow around the wood. The underside darkens and short flames can appear and die back before the wood catches. Open **Firewood** to see when the log starts smoking. Sustained fanning brings the first flickers forward.

Each log has its own grain, moisture, fuel and heat history. Cracks widen as the surface chars. When a weak section breaks, the pieces keep their grain and glowing seams. Moving wood redirects the air, and small flames curl around fresh cuts.

Three.js renders the hearth and a GPU fluid simulation drives the plume. Cannon handles collisions and settling. A snap in hot wood triggers a burst of sparks, a flash and a stereo pop at the same spot. Web Audio generates the sound as the fire changes.

The wood and hearth can render at up to 4K. The player adjusts flame resolution separately to suit the GPU. See [how the simulation works](docs/simulation.md) for the physics, shaders and visual approximations.

## Build for TV

Both commands rebuild and bundle the same offline player. Run them from the project root after `npm ci`.

| Target | Command | Output |
| --- | --- | --- |
| Android TV | `npm run android` | `dist/fireplaces-debug.apk` |
| Samsung Tizen TV | `npm run tizen` | `dist/tizen/` and `dist/fireplaces-unsigned.wgt` |

**Android TV** requires JDK 21, the Android 35 SDK platform and Build Tools 36.0.0. Set `ANDROID_HOME` to your SDK directory and optionally override `BUILD_TOOLS`. The build creates a local debug signing key under `dist/`. The app uses a WebGL 2 capable WebView and requests no internet permission.

**Samsung Tizen TV** targets the Samsung TV profile 7.0 or later. The build uses `zip` and `unzip`. To install on a TV, package the staged `dist/tizen/` directory with a Samsung TV certificate profile. The unsigned archive cannot be installed directly.

## Test and compare

Run `npm test` with Chrome installed. The suite builds the player, exercises the wood and charcoal lifecycle, and checks GPU behavior, offline playback, controls, saved settings, audio and the sleep timer.

To measure flame motion and brightness against a local recording, see [comparison setup and measurements](docs/comparison.md). The recording is optional and excluded from Git.
