# Width 160 listening test

Open the [A/B test](https://panmx-phys.github.io/blind-testing/width160/) or the [ABX test](https://panmx-phys.github.io/blind-testing/width160/?mode=abx). Your answers stay in the browser. For offline use, keep the audio directory next to the player and open `index.html` from disk.

## Listen

The default [**Vocal mixes**](https://panmx-phys.github.io/blind-testing/width160/?set=vocals) set features Mate’s *Morning Light*, STEEP’s *Let Me Go* and Wellington Sea Shanty Society’s *Great Open Sea*. The three 16-second passages keep the singing and accompaniment together. For these tracks **R** plays the 320 kbps MP3 before the additional test encode. Listen for the clarity of consonants and the sound of held vowels as the accompaniment changes.

Use **Music** to switch to the [studio mixes](https://panmx-phys.github.io/blind-testing/width160/?set=odaq) from the [December 2023 ODAQ release](https://zenodo.org/records/10405774) or the [original six recordings](https://panmx-phys.github.io/blind-testing/width160/?set=extended).

1. Start with **Compressed input** to compare the new checkpoint with the decoded MP3. Choose **Performance 01** to compare the two restorations of that input.
2. Press **Space** to play. Use **A** and **B** to switch at the current position. **R** plays the recording before the test encode. Some sources already use lossy compression.
3. Drag over the waveform to loop a short passage. Press **0** to restore the whole clip.
4. In **A/B preference**, pick A, B or No preference. Opening **Show labels** before voting excludes that vote from blind totals. In **ABX identification**, decide which letter matches X. A preference is optional.
5. Finish the selected set. In ABX choose **See results**. Use **Save answers** before leaving the tab, refreshing or switching modes. Use **Open saved results** to view either type of saved JSON.

Each music set, bitrate and comparison has separate randomized assignments and answers in the current tab. The default is 48 kbps MP3. **Per clip** uses MP3 48, AAC 48 and MP3 64 kbps for the vocal and studio mixes. The original set retains its previous settings. See the [recording credits and licenses](CREDITS.md).

## What this test measures

The candidate is the provisional Width 160 selection at step 12,000 from a run paused after 16,000 updates. The test uses the stereo250 gain setting. For the [vocal mixes](audio/vocals/manifest.json) and [studio mixes](audio/odaq/manifest.json), both models process the same decoded input in the same rolling windows. The render uses up to one second of available context on each side and silence outside the recording. Each output uses matching edge fades and one linked stereo gain to match the reference's K-weighted RMS.

The [original set](audio/manifest.json) retains the compressed inputs, Performance 01 outputs and references from [Performance 01](https://github.com/panmx-phys/blind-testing-performance-01/tree/90564a2a70937c1828b320e29005ed17c5b53259). All three sets support a personal listening comparison. They cannot establish general superiority. No model weights are included.

## Local checks

From the blind-testing directory run `node tests/width160.cjs` with Playwright and Chrome installed to verify the audio digests, controls, playback routing and answer files. These checks use the included renders and require no model weights or GPU.
