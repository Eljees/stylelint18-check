'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { verdict, kindOf, summarize, VERDICTS } = require('../index/verdict');
const { looksLikeStylelintPackage, previewTag, repoUrl, slim } = require('../index/build');
const s = require('../src/scan');

const F = (severity, rule = 'x') => ({ rule, severity, file: 'a.js', line: 1 });

test('verdict: order of precedence', () => {
  assert.strictEqual(verdict({ peerOk: false, findings: [F('error'), F('silent')] }), 'breaks');
  assert.strictEqual(verdict({ peerOk: false, findings: [F('silent'), F('warning')] }), 'silent');
  assert.strictEqual(verdict({ peerOk: false, findings: [F('warning')] }), 'peer');
  assert.strictEqual(verdict({ peerOk: true, findings: [F('warning')] }), 'check');
  assert.strictEqual(verdict({ peerOk: null, findings: [F('warning')] }), 'check');
  assert.strictEqual(verdict({ peerOk: true, findings: [] }), 'ready');
  assert.strictEqual(verdict({ peerOk: null, findings: [] }), 'no-peer');
});

test('kindOf: configs, plugins, tools and unrelated packages', () => {
  assert.strictEqual(kindOf('stylelint-config-standard', {}), 'config');
  assert.strictEqual(kindOf('@wordpress/stylelint-config', {}), 'config');
  assert.strictEqual(kindOf('stylelint-order', { keywords: ['stylelint-plugin'] }), 'plugin');
  assert.strictEqual(kindOf('@stylistic/stylelint-plugin', {}), 'plugin');
  assert.strictEqual(kindOf('stylelint-webpack-plugin', { peerDependencies: { stylelint: '^16' } }), 'tool');
  assert.strictEqual(kindOf('stylelint-scss', { peerDependencies: { stylelint: '^16' } }), 'plugin');
  assert.strictEqual(kindOf('stylelint-something', {}), null);
});

test('search filter and helpers', () => {
  assert.ok(looksLikeStylelintPackage({ name: 'stylelint-scss' }));
  assert.ok(looksLikeStylelintPackage({ name: '@scope/stylelint-config-x' }));
  assert.ok(looksLikeStylelintPackage({ name: 'my-rules', keywords: ['stylelint-plugin'] }));
  assert.ok(!looksLikeStylelintPackage({ name: 'stylelint' }));
  assert.ok(!looksLikeStylelintPackage({ name: 'eslint-plugin-x', keywords: ['stylelint'] }));
  assert.deepStrictEqual(previewTag({ latest: '6.0.2', next: '6.1.0-next.3', old: '5.0.0' }), { tag: 'next', version: '6.1.0-next.3' });
  assert.strictEqual(previewTag({ latest: '6.0.2', beta: '6.0.0-beta.1' }), null);
  assert.strictEqual(repoUrl({ url: 'git+ssh://git@github.com/a/b.git' }), 'https://github.com/a/b');
  assert.strictEqual(repoUrl('a/b'), 'https://github.com/a/b');
  assert.strictEqual(repoUrl('git+https://user@host/x'), null);
  assert.strictEqual(slim(Array.from({ length: 30 }, () => F('error'))).length, 20);
});

test('defineStylistic() short names are not the removed core rule', () => {
  const res = s.scan(path.join(__dirname, 'fixtures', 'stylistic-short'));
  assert.deepStrictEqual(res.findings, []);
  // without defineStylistic the same text is still reported
  const c = new s.Collector();
  s.scanConfigText(c, 'f', '{ "rules": { "declaration-block-single-line-max-declarations": 1 } }', { isConfigFile: true });
  assert.deepStrictEqual(c.findings.map((f) => f.rule), ['removed-rule']);
});

test('summarize counts every verdict', () => {
  const sum = summarize([{ verdict: 'peer', kind: 'plugin', weekly: 5 }, { verdict: 'ready', kind: 'config', weekly: 2 }]);
  assert.deepStrictEqual(Object.keys(sum.byVerdict), VERDICTS);
  assert.strictEqual(sum.byVerdict.peer.weekly, 5);
  assert.strictEqual(sum.weekly, 7);
  assert.deepStrictEqual(sum.byKind, { plugin: 1, config: 1 });
});

// Shape of the committed index (the weekly workflow runs the tests on the new one).
const DATA = path.join(__dirname, '..', 'data', 'packages.json');
test('data/packages.json has the expected shape', { skip: !fs.existsSync(DATA) }, () => {
  const d = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  assert.ok(d.packages.length >= 100, 'at least 100 packages');
  assert.strictEqual(d.summary.packages, d.packages.length);
  const names = new Set();
  for (const p of d.packages) {
    assert.ok(VERDICTS.includes(p.verdict), p.name);
    assert.ok(['config', 'plugin', 'tool'].includes(p.kind), p.name);
    assert.strictEqual(verdict(p), p.verdict, p.name);
    assert.ok(!names.has(p.name), 'duplicate ' + p.name);
    names.add(p.name);
    for (const f of p.findings) assert.ok(!('text' in f) && !('message' in f), 'findings are slim');
  }
  // No e-mail addresses anywhere in the data.
  assert.ok(!/[\w.+-]+@[\w-]+\.[\w.]+/.test(JSON.stringify(d)), 'no e-mails in the index');
});

test('removed rule: namespaced names and comments are not findings', () => {
  const s = require('../src/scan');
  const c = new s.Collector();
  const text = [
    "module.exports = {",
    "  // still not compatible: declaration-block-single-line-max-declarations",
    "  /* declaration-block-single-line-max-declarations */",
    "  rules: { '@stylistic/scss/declaration-block-single-line-max-declarations': 1,",
    "           'declaration-block-single-line-max-declarations': 1 },",
    "};",
  ].join('\n');
  s.scanConfigText(c, 'index.js', text, { isConfigFile: true });
  const hits = c.findings.filter((f) => f.rule === 'removed-rule');
  assert.deepStrictEqual(hits.map((f) => f.line), [5]);
  assert.ok(s.inComment('a # declaration-block', 4));
  assert.ok(!s.inComment("x: 'declaration-block'", 4));
});

test('removed rule: a glob like "**/*" is not the start of a comment', () => {
  const s = require('../src/scan');
  const c = new s.Collector();
  const text = '{\n  "ignoreFiles": ["**/*.css"],\n  "rules": {\n    "declaration-block-single-line-max-declarations": 1\n  },\n  "overrides": [{ "files": ["**/*.scss"] }]\n}\n';
  s.scanConfigText(c, '.stylelintrc.json', text, { isConfigFile: true });
  assert.deepStrictEqual(c.findings.filter((f) => f.rule === 'removed-rule').map((f) => f.line), [4]);
});
