# Asset provenance

This document records the provenance, licensing, and usage terms of runtime assets and bundled web fonts included in the Ollaic desktop website prototype under `docs/`.

## Artwork and application screenshots

The four current application screenshots show the live browser build of Ollaic desktop
frontend revision `60bec9ef8c8ccb594cf4b247a04a9fed01f9cc38` with local changes,
working against the included example project and WebGAL 4.6.0.

| Runtime file | Source |
| --- | --- |
| `docs/assets/stage-study.png` | Archived landing hero artwork from an earlier internal design exploration. |
| `docs/assets/editor-study.png` | Dialogue instruction editor. The website crops the visible panel. |
| `docs/assets/scene-plate.png` | Station illustration from the authorized website design exploration, also used in the example project. |
| `docs/assets/production-flow.png` | The workflow setup view, filled with the example premise. |
| `docs/assets/app-agent.png` | Expanded WebGAL preview with the Agent panel. |
| `docs/assets/app-memory.png` | The project memory page. The website crops the top of the memory list. |
| `docs/assets/ollaic-icon.png` | Ollaic application icon from `apps/desktop/src-tauri/icons/icon.png`. |

The runtime is distributed under the [WebGAL 4.6.0 source license](https://github.com/OpenWebGAL/WebGAL/tree/4.6.0).
A copy of the license is included with the staged runtime.

## Fonts

All web fonts are bundled locally under `docs/assets/fonts/`. No external Google Fonts network requests are made at runtime. Font binaries were sourced from the official Google Fonts endpoints and are distributed under the SIL Open Font License 1.1. Upstream license texts are retained in the directory.

| Family | Delivered file | License |
| --- | --- | --- |
| Fredoka 600 | `docs/assets/fonts/fredoka-600.ttf` | SIL OFL 1.1 (`docs/assets/fonts/fredoka-OFL.txt`) |
| Noto Sans SC 400 | `docs/assets/fonts/noto-400.ttf` | SIL OFL 1.1 (`docs/assets/fonts/notosanssc-OFL.txt`) |
| Noto Sans SC 700 | `docs/assets/fonts/noto-700.ttf` | SIL OFL 1.1 (`docs/assets/fonts/notosanssc-OFL.txt`) |
| Geist Mono 400 | `docs/assets/fonts/geist-400.ttf` | SIL OFL 1.1 (`docs/assets/fonts/geistmono-OFL.txt`) |

The demo also packages the variable Fredoka, Geist Mono, and Quicksand fonts
from [Google Fonts](https://github.com/google/fonts) under their SIL Open Font
Licenses in `browser-demo/fonts/`.

## Terms of use

The product owner authorized public, noncommercial presentation of this desktop design prototype. This does not grant a public software license or commercial copyright waiver for third-party assets.
