# profile.kcrt.net

Source of <https://profile.kcrt.net/>, a static single page served by GitHub Pages.

## Files

| Path | Description |
|---|---|
| `index.html` | The page |
| `nano.css` / `nano.js` | Handmade, mostly classless stylesheet and its optional helpers (navbar menu) |
| `profile.css` | Site-specific styles |
| `icons.svg` | SVG sprite of the Font Awesome Free icons used in the page |
| `scripts/build_icons.py` | Regenerates `icons.svg` from the `icons.svg#<name>` references in `index.html` |
| `secret.js` / `secret/` | Hidden mode (click the profile photo 10 times, or press any gamepad button 10 times; the photo glows once a gamepad is detected): a 3D breakout that teaches children the three pillars of atopic dermatitis care (Japanese, kana-based text). The ball is a clear glass sphere holding the tool of the stage. Stage 1 くすり (ointment ball): put out every itchy fire; a fire that looks gone may smoulder and flare up again unless you go over it once more (keep applying after it looks clear). Stage 2 スキンケア (soap ball): wash off every ぶどうきゅうきん (germ) and drop of sweat; germs left alone multiply and sometimes set off inflammation, and creases take two hits. Stage 3 あっかよういん (vacuum ball): a boss fight against the mite king (ダニ大王), who scatters little mites; the vacuum sucks up the ones that come near, and mites reaching the bar make it shorter. Items are good habits (thick ointment, moisturize, lather, dry the futon, air the room, early bed). Losing all lives is a "break" that continues from the same stage. Stages are laid out in `secret/stages.js`, pictures are drawn in `secret/drawings.js`. Content follows the ERCA handbook 「Q&Aでわかる！ ぜん息悪化予防のための小児アトピー性皮膚炎ハンドブック」 (<https://www.erca.go.jp/yobou/>; Q numbers are cited in `secret/stages.js`), limited to what a child can do: no foods, no pets themselves, nothing scary, and scratching is never scolded. Playable with mouse, touch, keyboard or a gamepad. Starting and clearing the game are counted by requesting `https://link.kcrt.net/profile-kcrt-net-enter-game` / `-clear-game` (skipped on localhost) |

## Development

```sh
npx live-server            # preview with auto reload
./scripts/build_icons.py   # after adding/removing icons in index.html (requires uv)
```

The page must be served over HTTP (not `file://`) for the icon sprite and the hidden mode to work.

## Dependencies

| Name | Version | Where | License |
|---|---|---|---|
| [Font Awesome Free](https://fontawesome.com/) (icons only) | 5.15.4 | `icons.svg` | CC BY 4.0 |
| [three.js](https://threejs.org/) (`WebGPURenderer`, `BloomNode`, `RoomEnvironment`) | 0.187.0 | `secret/three/` (vendored, loaded only when the hidden mode starts) | MIT (`secret/three/LICENSE`) |
| ORCID iD icon | — | `orcid-id.svg` | ORCID trademark, used unmodified |
