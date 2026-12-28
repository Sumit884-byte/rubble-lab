# Rubble Lab

**Turn a video of a collapsed building into a 3D site, then find out which rescue robots can cross it before you send them in.**

![Four robots deployed on a collapsed building, warning each other about slippery and loose rubble](docs/live.jpg)

Rubble Lab is a Mac app for training and planning. It compares 17 kinds of robot on the same site, explains which one to send, and plays the deployment live.

[Watch the demo video (2:26)](https://youtu.be/DH3gT184YQA)

> **It is a simulator, not a safety tool.** The built-in robot limits and the way rubble behaves are example values, not measurements. The practice sites and the ruins around them are computer-made. No real robot is connected. Never use it to decide whether a real structure is safe.

## What it does

- **Video to 3D.** Film a site, choose the video, click two points you have measured, and the app builds a textured 3D site. The video never leaves your Mac.
- **17 robots.** Wheels, tracks, legs, wheel-legs, track-legs, six legs, humanoid, snake, rolling ball, throwable, heavy tracked with an arm, and several drones.
- **Your own robots.** Import CSV, JSON or URDF (the standard robot description format). Missing limits are filled in from a similar robot and marked as guesses.
- **Advice with reasons.** Each robot does 300 trial runs with map errors. The advice depends on the weather, the ground, the job and how many people need help.
- **Live deployment.** Hidden patches of rubble slide, give way or shift. Robots that find one warn the others by radio, and you can shift the rubble while they move.
- **Weather.** Clear, strong wind, heavy rain, smoke or dust, snow and ice.

| | |
|---|---|
| ![Robots on cracked concrete](docs/robots.jpg) | ![Snow on the collapsed building](docs/snow.jpg) |

## Run the app

You need an Apple silicon Mac.

1. Download `Rubble-Lab-mac.zip` from [Releases](../../releases) and unzip it.
2. The app is not signed by Apple, so macOS blocks it the first time. Try to open it, then go to **System Settings > Privacy & Security** and choose **Open Anyway**.

Scanning your own video also needs Python 3 with two packages:

    pip install numpy opencv-python

Drag to turn, right-drag to move, scroll to zoom. Click a robot to follow it.

## Build it yourself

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
| Video to 3D (Python, plus Apple's Object Capture through Swift) | `rubble-demo/scan/`, `rubble-desktop/RubbleLab/Assets/StreamingAssets/scan/` |
| 3D world, robot motion, weather, interface (Unity, C#) | `rubble-desktop/RubbleLab/Assets/Scripts/` |
| Concrete, bricks and robot models (Blender, Python) | `rubble-desktop/blender/` |

The app runs the same JavaScript engine as the web demo, so both give advice from the same tested code. The site is stored as a height map in 20 cm squares. A route is allowed only where a robot's step, gap, slope, width and height limits are met.

The web demo in `rubble-demo/` runs in a browser with seven robots and simpler graphics: `python3 rubble-demo/scan/serve.py`.

## Tests

    node rubble-demo/engine.test.js
    node rubble-desktop/bridge.test.js
    python3 rubble-demo/scan/test_scan.py

## Limits

- Only the highest surface is kept from a scan, so passages under slabs are missed.
- Shiny, wet, glass or plain white surfaces scan badly.
- Scanning has been tested on a small computer-made video, not on a real destroyed site.
- Rubble does not move under a robot's weight, except for the hidden patches.

## Credits

- Textures, sky and props: [Poly Haven](https://polyhaven.com), CC0.
- [Unity](https://unity.com) with the High Definition Render Pipeline, and Newtonsoft.Json.

## License

[MIT](LICENSE)
