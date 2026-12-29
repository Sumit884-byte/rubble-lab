# Rubble Lab

**Turn a video of a collapsed building into a 3D site, then find out which rescue robots can cross it before you send them in.**

![Four robots deployed on a collapsed building, warning each other about slippery and loose rubble](docs/live.jpg)

Rubble Lab runs in any current web browser, on any computer with a working graphics chip, with nothing to install. It is made for training and planning. It compares 17 kinds of robot on the same site, explains which one to send, and plays the deployment live.

**[Open Rubble Lab](https://rubble-lab.vercel.app)** · [Watch the demo video](https://youtu.be/Zbp9sdQBPiE)

> **It is a simulator, not a safety tool.** The built-in robot limits and the way rubble behaves are example values, not measurements. The practice sites and the ruins around them are computer-made. No real robot is connected. Never use it to decide whether a real structure is safe.

## What it does

- **Video to 3D.** Film a site, choose the video, click two points you have measured, and the app builds a textured 3D site. The scan runs in your browser and the video is never uploaded.
- **17 robots.** Wheels, tracks, legs, wheel-legs, track-legs, six legs, humanoid, snake, rolling ball, throwable, heavy tracked with an arm, and several drones.
- **Your own robots.** Import CSV, JSON or URDF (the standard robot description format). Missing limits are filled in from a similar robot and marked as guesses.
- **Advice with reasons.** Each robot does 300 trial runs with map errors. The advice depends on the weather, the ground, the job and how many people need help.
- **Live deployment.** Hidden patches of rubble slide, give way or shift. Robots that find one warn the others by radio, and you can shift the rubble while they move. Strong machines push loose rubble aside for the others, and slower robots pull over to let faster ones pass.
- **Weather.** Clear, strong wind, heavy rain, smoke or dust, snow and ice.

| | |
|---|---|
| ![Robots on cracked concrete](docs/robots.jpg) | ![Snow on the collapsed building](docs/snow.jpg) |

## Run it

**In a browser (any computer).** [Open Rubble Lab](https://rubble-lab.vercel.app). You need a current Chrome, Edge, Firefox or Safari with hardware acceleration on. The first load is about 22 MB. Picture quality adjusts itself to the computer.

To run your own copy, clone this repository and start any web server in the `web` folder:

    python3 -m http.server 8000 -d web

Then open http://localhost:8000.

**As a Mac app, with finer graphics.** Download `Rubble-Lab-mac.zip` from [Releases](../../releases) and unzip it. It needs an Apple silicon Mac. The app is not signed by Apple, so macOS blocks it the first time: try to open it, then go to **System Settings > Privacy & Security** and choose **Open Anyway**. Scanning in the Mac app also needs Python 3 with `pip install numpy opencv-python`.

Drag to turn, right-drag to move, scroll to zoom. Click a robot to follow it. **Aftershock** shakes the loose rubble near the middle of the view. **Drop debris** breaks part of a wall loose: it falls on the site, and in a live run the robots have to deal with the new pile. The **Rubble field** site is covered from wall to wall, so ground robots can't avoid the rubble there.

### How to film a site

Walk slowly all the way around it, keep some ground in view, and go round a second time from higher up if you can. 20 to 40 seconds is enough. Avoid fast turns. A drone that flies part of the way round works too, but sides it never filmed come out blank or streaked.

To see a result first, press **See a real ruin**. It was scanned in the browser from a free [drone video on Pexels](https://www.pexels.com/video/aerial-view-of-ancient-roman-ruin-in-scenic-landscape-30616219/).

## Build the Mac app yourself

You need Unity 6000.6.11f1 with Mac build support.

1. Clone this repository.
2. Download `RubbleLab-assets.zip` from [Releases](../../releases) and unzip it in the repository folder. It holds the scanned textures and props, which are too large for the code history.
3. Run `rubble-desktop/build.sh`.

`rubble-desktop/check.sh` runs the built app through its own buttons and also scans the sample video.

The 3D pieces can be rebuilt with Blender from `rubble-desktop/blender/`.

## How it works

| Part | Where |
|---|---|
| Route finding, trial runs, advice, robot limits (JavaScript) | `rubble-demo/engine.js`, `robots.js`, `site.js` |
| Live deployment and radio messages | `rubble-demo/live.js` |
| Browser version: 3D world, robots, weather, interface (JavaScript, three.js) | `web/app.js`, `world.js`, `bots.js` |
| Rubble physics in the browser: gravity, collisions, rocks that shift under a robot's weight ([Rapier](https://rapier.rs)) | `web/physics.js`, `physics-worker.js` |
| How robots move over the rocks: wheels and tracks with weight and springs, feet that look for a flat spot | `web/bots.js` |
| Drops every piece of rubble until it rests, before the site is published | `web/settle.mjs` |
| Browser scanner: camera path, then depth on the graphics chip (JavaScript, WebGL 2) | `web/sfm.js`, `scan-worker.js` |
| Mac scanner (Python, plus Apple's Object Capture through Swift) | `rubble-demo/scan/`, `rubble-desktop/RubbleLab/Assets/StreamingAssets/scan/` |
| Mac app: 3D world, robot motion, weather, interface (Unity, C#) | `rubble-desktop/RubbleLab/Assets/Scripts/` |
| Concrete, bricks and robot models (Blender, Python) | `rubble-desktop/blender/` |

The browser version and the Mac app run the same JavaScript engine, so both give advice from the same tested code. In the browser, the rubble of the practice sites first falls until it comes to rest, and the robots are tested on that ground. The Mac app still uses the ground as it was drawn, so its scores can differ a little. The site is stored as a height map in 20 cm squares. A route is allowed only where a robot's step, gap, slope, width and height limits are met.

`rubble-demo/` holds the shared engine and an earlier, simpler demo.

## Tests

    node rubble-demo/engine.test.js
    node rubble-desktop/bridge.test.js
    python3 rubble-demo/scan/test_scan.py

## Limits

- Only the highest surface is kept from a scan, so passages under slabs are missed.
- Shiny, wet, glass or plain white surfaces scan badly.
- Scanning has been checked for accuracy only on computer-made videos. It has also scanned two real drone videos of ruins, but nobody measured those places, so their accuracy is unknown. It has not been tried on a real disaster site.
  - Nine blocks on gravel: the browser scan found all nine, with heights within 6% of Apple's Object Capture on the same video, in Chrome, Firefox and Safari's engine.
  - The collapsed-building practice site, filmed inside the app: half of the heights were within 9 cm of the true ones and 90% within 26 cm, on a 24 m site.
- The browser version was tested on a Mac in Chrome, Firefox and Safari's engine (WebKit). It uses only standard web features, but has not been tried on a Windows PC yet.
- Without hardware acceleration it opens, but the 3D view is too slow to use comfortably.
- In the browser, robots push loose bricks, and shocks and weak patches make rubble fall. This is only shown: the advice uses the ground from before it moved, heavy slabs don't shift under a robot's weight, and a robot never tips over or gets stuck because of how it is shown moving.
- Some slabs still pass through a brick wall or each other, because they were placed that way before they fell.
- The Mac app has no rubble physics, so some of its stones hang slightly above the pile. A scanned site is one solid surface, so nothing on it can fall.
- Falling debris knocks a robot but doesn't damage it, and the wall it comes from doesn't get smaller. The advice doesn't count falling debris.

## Credits

- Textures, sky and props: [Poly Haven](https://polyhaven.com), CC0.
- [three.js](https://threejs.org), MIT.
- [Rapier](https://rapier.rs) physics engine, Apache 2.0.
- [Unity](https://unity.com) with the High Definition Render Pipeline, and Newtonsoft.Json.

## License

[MIT](LICENSE)
