# Width 160 listening test

Open the [A/B test](https://panmx-phys.github.io/blind-testing/width160/) or the [ABX test](https://panmx-phys.github.io/blind-testing/width160/?mode=abx). Your answers stay in the browser. For offline use, keep the audio directory next to the player and open `index.html` from disk.

## Listen

1. Start with **Compressed input** to compare the new checkpoint with the decoded MP3. Choose **Performance 01** to compare the two restorations of that input.
2. Press **Space** to play. Use **A** and **B** to switch at the current position. **R** plays the recording before the test encode. Some sources already use lossy compression.
3. Drag over the waveform to loop a short passage. Press **0** to restore the whole clip.
4. In **A/B preference**, pick A, B or No preference. Opening **Show labels** before voting excludes that vote from blind totals. In **ABX identification**, decide which letter matches X. A preference is optional.
5. Finish all six clips. In ABX choose **See results**. Use **Save answers** before leaving the tab, refreshing or switching modes. Use **Open saved results** to view either type of saved JSON.

Each bitrate and comparison has separate randomized assignments and answers in the current tab. The default is 48 kbps MP3. **Per clip** uses the Performance 01 selection, including AAC on clip 4. The [recording credits](CREDITS.md) list all six performances in order.

## What this test measures

The candidate is the provisional Width 160 selection at step 12,000 from a run paused after 16,000 updates. The test uses the stereo250 gain setting. The compressed inputs, Performance 01 outputs and references are the original 16-second examples from [Performance 01](https://github.com/panmx-phys/blind-testing-performance-01/tree/90564a2a70937c1828b320e29005ed17c5b53259). The new checkpoint processes the same encodes with one second of context at both ends. Each output uses matching edge fades and one linked stereo gain to match the reference's K-weighted RMS.

The [render manifest](audio/manifest.json) records checkpoint and audio digests, levels and alignment. The audio directory contains 48 fixed-rate cases, one additional AAC case and six shared references. No weights are included. These six excerpts support a personal listening comparison. They cannot establish general superiority.

## Local checks

From the blind-testing directory run `node tests/width160.cjs` with Playwright and Chrome installed to verify the audio digests, controls, playback routing and answer files. These checks use the included renders and require no model weights or GPU.
