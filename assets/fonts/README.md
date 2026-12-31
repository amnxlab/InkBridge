# Handwriting fonts

Used to redraw recognised handwriting as neat, human-looking text. All four are under the
SIL Open Font License 1.1 (licence text next to each font); none declares a Reserved Font Name.

| File | Font | Source |
|---|---|---|
| `kalam.ttf` | Kalam, Indian Type Foundry | google/fonts `ofl/kalam` |
| `caveat.ttf` | Caveat, The Caveat Project Authors | google/fonts `ofl/caveat` (variable font, instanced at weight 400) |
| `patrick-hand.ttf` | Patrick Hand, Patrick Wagesreiter | google/fonts `ofl/patrickhand` |
| `indie-flower.ttf` | Indie Flower, The Indie Flower Authors | google/fonts `ofl/indieflower` |

Each file is subset to Latin (U+0020-007E, U+00A0-00FF and common punctuation) with
`fontTools.subset --layout-features=kern,liga,calt --no-hinting` to keep the plugin small.
