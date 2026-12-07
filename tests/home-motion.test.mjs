import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../docs/motion.js', import.meta.url), 'utf8');
const storyTop = 1800;
const storyDistance = 6800;

function homepage({ reduced = false, search = '' } = {}) {
  const elements = new Map();
  const listeners = new Map();
  const frames = [];
  const classes = new Set();
  const get = (selector) => {
    if (!elements.has(selector)) {
      const box = { top: 10, bottom: 11, style: {}, dataset: {} };
      box.getBoundingClientRect = () => box;
      elements.set(selector, box);
    }
    return elements.get(selector);
  };
  const page = {
    document: {
      documentElement: {
        classList: {
          contains: (name) => classes.has(name),
          toggle: (name, enabled) => (enabled ? classes.add(name) : classes.delete(name)),
        },
      },
      querySelector: get,
      querySelectorAll: () => [],
      fonts: { ready: Promise.resolve() },
    },
    location: { search, hash: '' },
    URLSearchParams,
    scrollY: 0,
    innerHeight: 1000,
    matchMedia: () => ({ matches: reduced, addEventListener() {} }),
    addEventListener: (event, callback) => listeners.set(event, callback),
    requestAnimationFrame: (callback) => frames.push(callback),
  };
  Object.assign(get('#hero'), { offsetTop: 0, offsetHeight: storyTop });
  Object.assign(get('#journey'), { offsetTop: storyTop, offsetHeight: storyDistance + 1000 });
  runInNewContext(source, page);
  return {
    get,
    scroll(y) {
      page.scrollY = y;
      listeners.get('scroll')();
      frames.splice(0).forEach((callback) => callback());
    },
    story(progress) {
      this.scroll(storyTop + storyDistance * progress);
    },
  };
}

test('the hero returns to its original pose without reversing or replaying its motion', () => {
  const page = homepage();
  const plane = page.get('.hero-plane').style;
  page.scroll(0);
  const initial = plane.transform;
  page.scroll(400);
  assert.notEqual(plane.transform, initial);
  page.scroll(800);
  assert.notEqual(plane.transform, initial);
  page.scroll(600);
  assert.equal(plane.transform, initial);
  page.scroll(300);
  assert.equal(plane.transform, initial);
  page.scroll(450);
  assert.equal(plane.transform, initial);
  assert.equal(page.get('.hero-copy').style.visibility, 'visible');
});

test('finished chapters show fixed and distinct poses when revisited', () => {
  const page = homepage();
  const header = page.get('.site-header').dataset;
  page.story(1);
  const curtain = page.get('.release-curtain').style.clipPath;

  page.story(0.98);
  assert.equal(header.mode, 'export');
  assert.notEqual(page.get('.release-curtain').style.clipPath, curtain);
  assert.equal(page.get('.export-type').style.clipPath, 'inset(0% 0 0 0)');
  page.story(0.78);
  assert.equal(header.mode, 'preview');
  const preview = page.get('.preview-crop img').style.transform;
  page.story(0.73);
  assert.equal(page.get('.preview-crop img').style.transform, preview);
  page.story(0.58);
  assert.equal(header.mode, 'production');
  page.story(0.34);
  assert.equal(header.mode, 'scene');
  page.story(0.12);
  assert.equal(header.mode, 'grid');
  assert.equal(String(page.get('.path-chosen').style.strokeDashoffset), '0');
});

test('a chapter still in progress holds its current pose until new ground is reached', () => {
  const page = homepage();
  const flow = page.get('.flow-plane').style;
  page.story(0.54);
  const held = flow.transform;
  page.story(0.5);
  assert.equal(flow.transform, held);
  page.story(0.53);
  assert.equal(flow.transform, held);
  page.story(0.56);
  assert.notEqual(flow.transform, held);
});

test('reduced motion leaves the normal-flow chapter layout untouched', () => {
  const page = homepage({ reduced: true });
  page.story(0.72);
  page.story(0.47);
  assert.deepEqual(page.get('.hero-plane').style, {});
  assert.deepEqual(page.get('.flow-plane').style, {});
});
