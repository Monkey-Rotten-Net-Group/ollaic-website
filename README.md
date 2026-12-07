# Ollaic website

The Ollaic website is served from `docs/` by GitHub Pages. The landing hero
loads the live editor in its angled window as soon as the homepage opens.
Double-click expands that frame into a dialog and closing it retains the editor
session. The download section also links to the standalone editor.

The scroll sequence plays on the first downward pass. Reaching the download
section or reversing direction returns the chapters to normal document flow
while keeping the visible content anchored. Compact layouts use normal flow from
the start and keep the live editor available inline and in a touch-sized dialog.

## Preview

```sh
python3 -m http.server --bind 127.0.0.1 --directory docs 8791
```

Open [the homepage](http://127.0.0.1:8791/) or [the example project](http://127.0.0.1:8791/demo/#/editor/ollaic-example).

The example is stored in IndexedDB. The browser hosts the same scene parser and
serializer compiled to WebAssembly, and the WebGAL engine uses the same preview
messages as the desktop editor. The desktop front-end build retains its routes,
components, and controls. Hosted AI calls and OS-specific capabilities still
require desktop services. The static site does not request or retain API keys.

## Refresh the demo

Install the desktop checkout's locked JS dependencies and its WebGAL runtime
using the Maker repository instructions. Then run from this repository:

```sh
rustup target add wasm32-unknown-unknown
python3 browser-demo/build.py /path/to/Ollaic_GaLaGame-Maker
```

The build takes the frontend and Rust source directly from the supplied checkout,
including local changes. It replaces the generated `docs/demo/` directory and
records the checkout revision, working-tree status, and WebGAL version in
`docs/demo/build.json`. The generated directory is part of the Pages publication
because the site is served directly from `docs/`.

Use the same build and the example project when refreshing the current application
screenshots. Capture the dialogue editor, workflow view, project memory page, and
expanded WebGAL preview. Review changes against [the asset sources](ASSET-SOURCES.md).
