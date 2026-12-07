"""Stage a website demo from the given Ollaic checkout and its WebGAL runtime."""

import argparse
import json
import os
import re
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

SOURCE = Path(__file__).resolve().parent
SITE = SOURCE.parent
GENERATED = SITE / 'docs' / 'demo'


def copy_runtime(source, destination):
    destination.mkdir()
    for directory in ('assets', 'icons'):
        shutil.copytree(source / directory, destination / directory, ignore=shutil.ignore_patterns('*.gz'))
    for name in ('manifest.json', 'webgal-engine.json'):
        shutil.copy2(source / name, destination / name)
    original = (source / 'index.html').read_text()
    start = original.index('    <!-- 注册 Service Worker -->')
    end = original.index('    <!-- 首屏加载 -->', start)
    # This host provides project files through its own worker.
    html = original[:start] + original[end:]
    # Begin the runtime bundle only after its browser transport is installed.
    html = html.replace('<head>', '<head>\n    <script src="runtime-boot.js"></script>', 1)
    html, count = re.subn(
        r'<script type="module" crossorigin src="([^"]+)"></script>',
        r'<script type="module">await window.ollaicRuntimeReady; await import("\1");</script>',
        html,
        count=1,
    )
    if count != 1:
        raise RuntimeError('Could not identify the WebGAL module entry point')
    (destination / 'index.html').write_text(html)
    game = destination / 'game'
    game.mkdir()
    for directory in ('tex', 'template', 'animation'):
        shutil.copytree(source / 'game' / directory, game / directory)
    shutil.copy2(source / 'game' / 'userStyleSheet.css', game / 'userStyleSheet.css')
    (game / 'background').mkdir()
    for name in ('WebGAL_New_Enter_Image.webp', 'WebGalEnter.webp'):
        image = source / 'game' / 'background' / name
        if image.is_file():
            shutil.copy2(image, game / 'background' / name)


def stage(maker, scratch, destination):
    desktop = maker / 'apps' / 'desktop'
    engine = desktop / 'src-tauri' / 'runtime' / 'WebGAL_Template'
    core = maker / 'crates' / 'ollaic-core' / 'src'
    subprocess.run(
        ['pnpm', 'exec', 'vite', 'build', '--base', './', '--outDir', str(destination)],
        cwd=desktop,
        check=True,
    )
    # Keep the desktop font families and weights without blocking on Google Fonts.
    shutil.copytree(SOURCE / 'fonts', destination / 'fonts')
    local_fonts = ''.join(
        f"@font-face{{font-family:'{family}';src:url('../fonts/{name}.ttf') format('truetype');"
        f"font-weight:{weights};font-display:swap;}}"
        for family, name, weights in (
            ('Fredoka', 'fredoka', '500 700'),
            ('Geist Mono', 'geist-mono', '400 700'),
            ('Quicksand', 'quicksand', '500 700'),
        )
    )
    for css in (destination / 'assets').glob('*.css'):
        text = css.read_text()
        updated = re.sub(r'@import"https://fonts\.googleapis\.com/[^"]+";',
                         lambda _: local_fonts, text, count=1)
        if text != updated:
            css.write_text(updated)
    crate = scratch / 'core'
    shutil.copytree(SOURCE / 'core', crate)
    shutil.copy2(core / 'document.rs', crate / 'src' / 'document.rs')
    sources = crate / 'src' / 'webgal'
    sources.mkdir()
    for name in ('parser', 'serializer', 'types', 'resource_paths'):
        shutil.copy2(core / 'webgal' / (name + '.rs'), sources)
    shutil.copy2(desktop / 'src-tauri' / 'src' / 'ai' / 'registry.rs', crate / 'src' / 'registry.rs')
    subprocess.run(
        ['cargo', 'build', '--locked', '--release', '--target', 'wasm32-unknown-unknown'],
        cwd=crate,
        env={**os.environ, 'CARGO_TARGET_DIR': str(SITE / '_local' / 'demo-cargo')},
        check=True,
    )
    wasm = SITE / '_local' / 'demo-cargo' / 'wasm32-unknown-unknown' / 'release' / 'ollaic_browser_core.wasm'
    shutil.copy2(wasm, destination / 'core.wasm')
    copy_runtime(engine, destination / 'runtime')
    shutil.copy2(SOURCE / 'WEBGAL-LICENSE.txt', destination / 'runtime' / 'LICENSE.txt')
    for path in SOURCE.glob('*.js'):
        shutil.copy2(path, destination)
    (destination / 'runtime-boot.js').rename(destination / 'runtime' / 'runtime-boot.js')

    sample = destination / 'sample'
    shutil.copytree(SOURCE / 'sample', sample)
    shutil.copy2(SITE / 'docs' / 'assets' / 'scene-plate.png', sample / 'station.png')
    html = destination / 'index.html'
    original = html.read_text()
    updated, count = re.subn(
        r'<script type="module" crossorigin src="([^"]+)"></script>',
        r'<script type="module">import { start } from "./boot.js?layout=compact"; start("\1");</script>',
        original,
        count=1,
    )
    if count != 1:
        raise RuntimeError('Could not identify the desktop module entry point')
    html.write_text(updated)
    revision = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=maker, text=True).strip()
    dirty = bool(subprocess.check_output(['git', 'status', '--porcelain', '--untracked-files=no'], cwd=maker))
    version = json.loads((engine / 'webgal-engine.json').read_text())['version']
    (destination / 'build.json').write_text(json.dumps({'commit': revision, 'dirty': dirty, 'webgal': version}, indent=2) + '\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('maker', type=Path, help='Path to the Ollaic GaLaGame Maker checkout')
    args = parser.parse_args()
    local = SITE / '_local'
    local.mkdir(exist_ok=True)
    with TemporaryDirectory(prefix='ollaic-demo-', dir=local) as temp:
        scratch = Path(temp)
        destination = scratch / 'demo'
        stage(args.maker.resolve(), scratch, destination)
        if GENERATED.exists():
            if not (GENERATED / 'build.json').is_file():
                raise SystemExit(f'{GENERATED} is not a generated demo directory')
            GENERATED.rename(scratch / 'previous')
        destination.rename(GENERATED)
