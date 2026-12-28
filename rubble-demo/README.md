# Rubble robot test

Turn a video of a site into 3D, then compare robots on it. Your video never leaves your Mac.

## Start it
Needs an Apple silicon Mac with Xcode, and Python with `numpy` and `opencv-python`.

    python3 scan/serve.py

Open http://localhost:8791, press **Upload a video**, then set the real size. Press Ctrl+C in the terminal to stop.
`scan/sample/test-blocks.mp4` is a computer-made test video. Its tallest block is 1.2 m; its long orange block is 2 m long.

## Live deployment
Press **Deploy live** to send the advised team in at once. Hidden rubble slides, gives way or shifts, and the robots warn each other. Press **Shift rubble** and tap the ground to disturb the site while they move. The rubble behaviour is made up, and no real robot is connected.

## Filming
- Walk slowly all the way round, twice: once at chest height, once with the camera held high. 40 to 90 seconds is plenty.
- Keep flat ground in view around the rubble. Good light, no fast turns, nobody walking through.
- Measure one thing on the ground (a plank, a tape) and keep it in view. That sets the scale.
- Never enter or film from an unsafe structure.

## Limits
- It keeps the highest surface only, so passages under slabs are missed.
- Shiny, wet, glass or plain white surfaces scan badly.
- The ground is stored in 20 cm squares for the robots.

## Tests
    node engine.test.js
    python3 scan/test_scan.py
