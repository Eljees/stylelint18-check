'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { changes, direction, append } = require('../index/events');
const { build, html, rss, anchor, grouped } = require('../index/site');
const report = require('../src/report');

const P = (name, verdict, version = '1.0.0', extra = {}) => ({ name, verdict, version, kind: 'plugin', weekly: 10, findings: [], peerOk: true, peer: '^18', ...extra });

test('events: first run records nothing', () => {
  assert.deepStrictEqual(changes(null, { packages: [P('a', 'breaks')] }), []);
  assert.deepStrictEqual(changes({ packages: [] }, { packages: [P('a', 'breaks')] }), []);
});

test('events: verdict changes, release vs rules, new entries only when not clean', () => {
  const old = { packages: [P('a', 'breaks'), P('b', 'peer'), P('c', 'ready')] };
  const now = { generated: '2026-12-18T07:00:00Z', packages: [P('a', 'ready', '2.0.0'), P('b', 'silent'), P('c', 'ready'), P('d', 'breaks'), P('e', 'ready')] };
  const ev = changes(old, now);
  assert.deepStrictEqual(ev.map((e) => [e.name, e.from, e.to, e.kind]), [['a', 'breaks', 'ready', 'release'], ['b', 'peer', 'silent', 'rules'], ['d', null, 'breaks', 'added']]);
  assert.strictEqual(direction('breaks', 'ready'), 'better');
  assert.strictEqual(direction('peer', 'silent'), 'worse');
  assert.strictEqual(direction(null, 'breaks'), 'added');
});

test('events: append keeps newest first and caps the list', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 's18-')), 'events.json');
  append(f, [{ n: 1 }]);
  const all = append(f, [{ n: 2 }, { n: 3 }], 2);
  assert.deepStrictEqual(all, [{ n: 2 }, { n: 3 }]);
});

test('anchor: scoped names keep the slash and cannot collide with unscoped ones', () => {
  assert.strictEqual(anchor('@wordpress/stylelint-config'), 'wordpress/stylelint-config');
  assert.notStrictEqual(anchor('@a/stylelint-config'), anchor('a-stylelint-config'));
});

test('grouped: same rule in the same file becomes one line with a count, errors first', () => {
  const g = grouped([
    { rule: 'locator-subpath', severity: 'warning', file: 'index.js', line: 9 },
    { rule: 'locator-path', severity: 'error', file: 'x.js', line: 5 },
    { rule: 'locator-path', severity: 'error', file: 'x.js', line: 7 },
  ]);
  assert.deepStrictEqual(g.map((f) => [f.rule, f.line, f.count]), [['locator-path', 5, 2], ['locator-subpath', 9, 1]]);
});

test('site: escapes names, one row and anchor per package, flags quiet breakage', () => {
  const idx = { generated: '2026-12-13T16:00:00Z', stylelint: { latest: '18.2.0' }, packages: [
    P('@x/<evil>', 'breaks', '1.0.0', { peerOk: null, peer: null, findings: [{ rule: 'locator-path', severity: 'error', file: 'a.js', line: 3 }] }),
    P('stylelint-config-standard', 'ready'),
  ] };
  const h = html(idx, [{ date: '2026-12-13T16:00:00Z', name: 'stylelint-config-standard', from: 'peer', to: 'ready', version: '1.0.0', kind: 'release' }]);
  assert.ok(!h.includes('<evil>'));
  assert.ok(h.includes('id="x/-evil-"'));
  assert.ok(h.includes('installs without warning'));
  assert.ok(h.includes('Recent changes'));
  assert.ok(h.includes('to-18.md#removed-support-for-commonjs-style'));
  const r = rss([{ date: '2026-12-13T16:00:00Z', name: 'a', from: 'peer', to: 'ready', version: '2', prevVersion: '1', kind: 'release' }], idx);
  assert.ok(r.includes('<title>a: Peer range only → Ready (1 → 2)</title>'));
  assert.ok(r.includes('#a</link>'));
});

test('site: builds from the committed index', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 's18-site-'));
  const res = build(path.join(__dirname, '..', 'data'), out);
  assert.ok(res.packages >= 100);
  for (const f of ['index.html', 'feed.xml', 'packages.json', 'events.json', '.nojekyll']) assert.ok(fs.existsSync(path.join(out, f)), f);
  const h = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  assert.strictEqual((h.match(/<tr id=/g) || []).length, res.packages);
  assert.ok(!/\/home\/|\/tmp\/|runner\/work/.test(h), 'no local paths leak into the page');
  assert.ok(h.includes('<details class="fix"><summary>Fix</summary>') && !h.includes('title="Fix:'), 'fixes do not need a mouse');
});

test('CLI report links installed packages to their index row', () => {
  const f = { rule: 'dep-peer', severity: 'error', file: 'package.json', line: 3, col: 5, detail: '@scope/stylelint-config-x@2.0.0 (peer ^16)' };
  assert.strictEqual(report.indexUrl(f), 'https://jesusborobia3.github.io/stylelint18-check/#scope/stylelint-config-x');
  assert.strictEqual(report.indexUrl({ ...f, rule: 'locator-path' }), null);
  assert.ok(report.markdown({ findings: [f], files: 1 }).includes('[index](https://jesusborobia3.github.io/stylelint18-check/#scope/stylelint-config-x)'));
});
