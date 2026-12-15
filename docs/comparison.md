# Comparing the simulation with footage

The local study clips cover 02:10–02:40 of [the original hearth](https://www.youtube.com/watch?v=eyU3bRy2x44) and [the wider brick fireplace](https://www.youtube.com/watch?v=eXtaM4QM4hk). The repository and the player omit both recordings. To repeat the comparison, put a 30-second clip in `references/eyU3bRy2x44.mp4` under the project root. Both the sofa test and the default comparison use that file. The second clip is optional.

## Blind sofa test

For a blind visual check, build the player and open [the sofa test](../scripts/sofa.html) in Chrome. It randomly shows either the live player or 12 seconds of the local original hearth clip, both silent and fullscreen. Choose **Recording**, **Unsure** or **Simulation** to reveal the source. The test and recordings stay out of the web and TV packages.

## Frame comparison

Run `npm run compare` with Chrome and FFmpeg installed. By default the script compares 12 seconds of the local clip and a seeded run of the simulation at 10 fps. It writes measurements to `dist/review/comparison.json` and stills to `dist/review/`.

To compare other clips or player builds, pass their paths after `npm run compare --`. Videos start five seconds in. Each player gets a one-second warm-up. Set `DISPLAY_FPS=60` to simulate a 60 Hz display, which also lets the player increase flame quality. The default is 30 Hz. `FPS` controls how often a sample is taken. For example, `DISPLAY_FPS=60 FPS=30 npm run compare` samples every second rendered frame and every frame of the original recording.

## Reading the results

The comparison counts bright pixels (red above 190 and green above 90) in the upper half of a 320 × 180 frame. The separate `stackArea` value measures the same brightness threshold between 50% and 75% of frame height, where the flames cross the wood.

The `acrossWood` reading follows a 23-pixel band just below the sloping top edge of the upper log in the original footage. It reports the percentage of pixels above 180 in green and the root mean square of the pixels’ temporal standard deviations in green. This separates moving light from bright, stationary cracks. The region is fixed, so the reading is most useful for the opening stack.

The `bedFlicker` and `grateFlicker` values measure how much the mean green level (0–255) varies over time in the bottom 18 rows. They report the standard deviation for the central 68 pixels and for the adjacent 36 pixels on each side taken together. These windows approximate the regions in the original view.

Within the upper flame area, `bright` measures the percentage with green above 200, `saturatedGreen` the percentage with green at least 250, and `white` the percentage with blue above 190. These separate bright yellow folds from areas that have lost highlight detail.

Variation is the standard deviation of upper flame area divided by its mean. `gapPixelsPerFrame` estimates separation between flame folds by counting dark pixels in the upper half (green below 85) with bright pixels (green above 145) ten pixels to the left and right. `detached` measures the percentage of that area without a bright path to the bottom row of the upper half, including diagonal paths. `heightToWidth` divides the average vertical run length by the average horizontal run length.

Overlap is the intersection over union of masks 100 milliseconds apart. Use `FPS=30 npm run compare` to also sample changes over 33 and 67 milliseconds. At 30 fps, the motion check subtracts the average image, then searches for the upward shift that best matches successive green-channel samples in the middle half of the frame. It reports the shift in pixels and the correlation after shifting in three bands aligned with the original hearth. High correlation can reveal shapes that rise without changing. Top frames count contact with the first four rows. These measurements help spot clipping and synchronized pulsing. They do not measure perceived realism.
