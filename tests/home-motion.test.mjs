import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../docs/motion.js', import.meta.url), 'utf8');
const viewport = 1000;
const storyTop = 1800;
const storyDistance = 6800;
const animatedDownloadTop = storyTop + storyDistance + viewport;
const flow = {
  '#hero': [0, 1000],
  '.hero-stage': [0, 1000],
  '#journey': [1000, 5000],
  '#structure': [1000, 1000],
  '#scenes': [2000, 1000],
  '#production': [3000, 1000],
  '#playback': [4000, 2000],
  '.export-copy': [5350, 300],
  '#download': [6000, 1200],
  '#linux': [6500, 180],
  footer: [7200, 300],
};

function homepage({ reduced = false, compact = false } = {}) {
  const elements = new Map();
  const listeners = new Map();
  const frames = [];
  const classes = new Set();
  const history = [];

  function layout(selector) {
    if (!classes.has('motion')) return flow[selector] ?? [0, 0];
    if (selector === '#hero') return [0, storyTop];
    if (selector === '.hero-stage') {
      return [Math.max(0, Math.min(page.scrollY, storyTop - viewport)), viewport];
    }
    if (selector === '#journey') return [storyTop, storyDistance + viewport];
    if (['#structure', '#scenes', '#production', '#playback', '.export-copy'].includes(selector)) {
      const stickyTop = Math.max(storyTop, Math.min(page.scrollY, storyTop + storyDistance));
      return selector === '.export-copy' ? [stickyTop + 230, 300] : [stickyTop, viewport];
    }
    if (selector === '#download') return [animatedDownloadTop, 1200];
    if (selector === '#linux') return [animatedDownloadTop + 500, 180];
    if (selector === 'footer') return [animatedDownloadTop + 1200, 300];
    return [0, 0];
  }

  function get(selector) {
    if (!elements.has(selector)) {
      elements.set(selector, {
        id: selector.startsWith('#') ? selector.slice(1) : selector,
        style: {},
        dataset: {},
        get offsetTop() {
          return layout(selector)[0];
        },
        get offsetHeight() {
          return layout(selector)[1];
        },
        getBoundingClientRect() {
          const top = this.offsetTop - page.scrollY;
          return { top, bottom: top + this.offsetHeight };
        },
        removeAttribute(name) {
          if (name === 'style') Object.keys(this.style).forEach((key) => delete this.style[key]);
        },
      });
    }
    return elements.get(selector);
  }

  const page = {
    document: {
      documentElement: {
        classList: {
          add: (name) => classes.add(name),
          remove: (name) => classes.delete(name),
          contains: (name) => classes.has(name),
          toggle: (name, enabled) => (enabled ? classes.add(name) : classes.delete(name)),
        },
      },
      querySelector: get,
      querySelectorAll: (selector) =>
        selector === 'a[href^="#"]'
          ? []
          : [
              '#hero',
              '#structure',
              '#scenes',
              '#production',
              '#playback',
              '#download',
              '#linux',
              'footer',
            ].map(get),
      fonts: { ready: Promise.resolve() },
    },
    location: { search: '', hash: '' },
    URLSearchParams,
    scrollY: 0,
    innerHeight: viewport,
    scrollTo({ top, behavior }) {
      history.push({ top, behavior });
      this.scrollY = Math.max(0, top);
    },
    matchMedia: (query) => ({
      matches: query === '(prefers-reduced-motion: reduce)' ? reduced : compact,
      addEventListener() {},
    }),
    addEventListener: (event, callback) => listeners.set(event, callback),
    requestAnimationFrame: (callback) => frames.push(callback),
  };
  // The browser global scrollTo accepts an unbound call.
  page.scrollTo = page.scrollTo.bind(page);
  get('#compact-layout').media = '(max-width: 900px), (max-width: 1100px) and (pointer: coarse)';
  runInNewContext(source, page);
  return {
    get,
    classes,
    history,
    scroll(y) {
      page.scrollY = y;
      listeners.get('scroll')();
      while (frames.length) frames.shift()();
    },
    story(progress) {
      this.scroll(storyTop + storyDistance * progress);
    },
  };
}

test('the first downward pass animates and the first return restores the hero in normal flow', () => {
  const page = homepage();
  const plane = page.get('.hero-plane').style;
  page.scroll(0);
  const initial = plane.transform;
  page.scroll(400);
  assert.notEqual(plane.transform, initial);
  page.scroll(600);
  assert.equal(page.classes.has('motion'), true);

  page.scroll(500);
  assert.equal(page.classes.has('motion'), false);
  assert.deepEqual(plane, {});
  assert.deepEqual(page.history, [{ top: 0, behavior: 'instant' }]);

  page.scroll(200);
  assert.equal(page.get('.hero-stage').getBoundingClientRect().top, -200);
  page.scroll(100);
  assert.equal(page.get('.hero-stage').getBoundingClientRect().top, -100);
  assert.deepEqual(plane, {});
});

test('finishing the sequence preserves the download position and chapters scroll in both directions', () => {
  const page = homepage();
  page.story(0.98);
  assert.equal(page.classes.has('motion'), true);
  page.scroll(animatedDownloadTop + 150);

  assert.equal(page.classes.has('motion'), false);
  assert.equal(page.get('#download').getBoundingClientRect().top, -150);
  assert.deepEqual(page.get('.release-curtain').style, {});

  const boundary = page.get('#production').offsetTop;
  page.scroll(boundary - 420);
  const before = page.get('#production').getBoundingClientRect().top;
  page.scroll(boundary - 500);
  assert.equal(page.get('#production').getBoundingClientRect().top - before, 80);
  assert.equal(page.get('#scenes').getBoundingClientRect().bottom, 500);
  page.scroll(boundary - 460);
  assert.equal(page.get('#production').getBoundingClientRect().top - before, 40);
  assert.equal(page.history.length, 1);
});

test('reversing mid-sequence preserves the current chapter and stops altering its styles', () => {
  const page = homepage();
  page.story(0.54);
  assert.ok(page.get('.flow-plane').style.transform);
  page.story(0.53);
  assert.deepEqual(page.get('.flow-plane').style, {});
  assert.equal(page.get('#production').getBoundingClientRect().top, 0);
  page.scroll(page.get('#production').offsetTop - 100);
  assert.equal(page.get('#production').getBoundingClientRect().top, 100);
  assert.deepEqual(page.get('.flow-plane').style, {});
});

test('reduced motion leaves the normal-flow chapter layout untouched', () => {
  const page = homepage({ reduced: true });
  page.scroll(3200);
  page.scroll(3000);
  assert.deepEqual(page.get('.hero-plane').style, {});
  assert.deepEqual(page.get('.flow-plane').style, {});
  assert.equal(page.history.length, 0);
});

test('compact layouts keep normal document flow from the first scroll', () => {
  const page = homepage({ compact: true });
  page.scroll(350);
  assert.equal(page.classes.has('motion'), false);
  assert.equal(page.get('.hero-stage').getBoundingClientRect().top, -350);
  page.scroll(1900);
  assert.equal(page.get('#scenes').getBoundingClientRect().top, 100);
  assert.deepEqual(page.get('.flow-plane').style, {});
  assert.equal(page.history.length, 0);
});
