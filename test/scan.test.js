'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const s = require('../src/scan');
const { satisfies } = require('../src/semver');
const report = require('../src/report');
const { RULES } = require('../src/rules');

const FX = path.join(__dirname, 'fixtures');
const BIN = path.join(__dirname, '..', 'bin', 'stylelint18-check.js');
const rules = (res) => res.findings.map((f) => f.rule);
const collect = (fn, ...args) => { const c = new s.Collector(); fn(c, 'f', ...args); return c.findings; };

test('old project: every documented break is found', () => {
  const res = s.scan(path.join(FX, 'old-project'));
  const r = new Set(rules(res));
  for (const id of ['removed-rule', 'removed-syntax-options', 'removed-ignore-selectors', 'locator-path', 'locator-subpath',
    'globby-options', 'ts-config', 'value-no-invalid', 'cli-fix-space', 'cli-alias', 'cli-camelcase', 'cli-bool-value',
    'cli-short-equals', 'node-version', 'dep-peer', 'dep-code', 'global-resolution']) {
    assert.ok(r.has(id), `missing ${id}`);
  }
  // @stylistic/ variant of the removed rule is fine
  assert.strictEqual(res.findings.filter((f) => f.rule === 'removed-rule').length, 1);
  // "stylelint-config-standard" in a script is not a stylelint command
  assert.ok(!res.findings.some((f) => f.file === 'package.json' && f.line === 6));
});

test('clean project: nothing, and the ignore comment works', () => {
  const res = s.scan(path.join(FX, 'clean-project'));
  assert.deepStrictEqual(res.findings, []);
});

test('plugin repo: peer range, context.fix, postcss import, jest preset path', () => {
  const res = s.scan(path.join(FX, 'old-plugin'));
  assert.deepStrictEqual([...new Set(rules(res))].sort(), ['context-fix', 'locator-path', 'peer-range', 'postcss-import']);
  assert.strictEqual(res.findings.filter((f) => f.rule === 'context-fix').length, 2);
  // import type from postcss is not reported
  assert.strictEqual(res.findings.filter((f) => f.rule === 'postcss-import').length, 1);
});

test('installed dependency findings carry name, version and kinds', () => {
  const res = s.scan(path.join(FX, 'old-project'));
  const dep = res.findings.find((f) => f.rule === 'dep-code');
  assert.match(dep.detail, /stylelint-old-plugin@1\.0\.0: .*context-fix/);
  assert.ok(!res.findings.some((f) => /stylelint-config-good/.test(f.detail)));
});

test('locator classification', () => {
  assert.strictEqual(s.classifyLocator('./'), 'locator-path');
  assert.strictEqual(s.classifyLocator('.'), 'locator-path');
  assert.strictEqual(s.classifyLocator('../plugin'), 'locator-path');
  assert.strictEqual(s.classifyLocator('./plugin.js'), null);
  assert.strictEqual(s.classifyLocator('./config.json'), null);
  assert.strictEqual(s.classifyLocator('stylelint-order'), null);
  assert.strictEqual(s.classifyLocator('@stylistic/stylelint-plugin'), null);
  assert.strictEqual(s.classifyLocator('@scope/cfg/sub'), 'locator-subpath');
  assert.strictEqual(s.classifyLocator('stylelint-config-foo/bar.js'), null);
});

test('locators in YAML lists and scalars', () => {
  const y = 'extends:\n  - ./base\n  - stylelint-config-standard\nplugins: ./my-plugin\n';
  assert.deepStrictEqual(s.locatorValues(y).map((v) => v[0]), ['./base', 'stylelint-config-standard', './my-plugin']);
  const f = collect(s.scanConfigText, y, { isConfigFile: true });
  assert.deepStrictEqual(f.map((x) => [x.rule, x.line]), [['locator-path', 2], ['locator-path', 4]]);
});

test('locator inside path.join is still extension-less', () => {
  const f = collect(s.scanConfigText, "module.exports = { plugins: ['stylelint-order', path.join(__dirname, '../plugin')] };", { isConfigFile: false });
  assert.deepStrictEqual(f.map((x) => x.detail), ['../plugin']);
});

test('CLI flags', () => {
  const t = 'npx stylelint "**/*.css" --fix strict --rd --reportNeedlessDisables --quiet=true -f=json\n';
  const f = collect(s.scanCommands, t);
  assert.deepStrictEqual(f.map((x) => x.rule), ['cli-fix-space', 'cli-alias', 'cli-camelcase', 'cli-bool-value', 'cli-short-equals']);
  assert.deepStrictEqual(collect(s.scanCommands, 'stylelint "**/*.css" --fix=lax --max-warnings=0 --no-cache\n'), []);
  // flags after another command are not stylelint's
  assert.deepStrictEqual(collect(s.scanCommands, 'stylelint a.css && eslint --maxWarnings 0 .\n'), []);
  assert.deepStrictEqual(collect(s.scanCommands, '"lint": "eslint --cache=false ."\n'), []);
});

test('globbyOptions in config and on the CLI', () => {
  const f = collect(s.scanConfigText, '{ "globbyOptions": { "gitignore": true, "dot": true, "deep": 2 } }', { isConfigFile: false });
  assert.deepStrictEqual(f.map((x) => x.detail), ['gitignore', 'deep']);
  const g = collect(s.scanCommands, `stylelint "**/*.css" --globby-options '{"ignore":["x"]}'\n`);
  assert.deepStrictEqual(g, []);
});

test('TypeScript config', () => {
  assert.strictEqual(collect(s.scanTsConfig, 'import type { Config } from "stylelint";\nexport default {} satisfies Config;').length, 0);
  assert.strictEqual(collect(s.scanTsConfig, 'import { type Config } from "stylelint";').length, 0);
  assert.strictEqual(collect(s.scanTsConfig, 'import { Config } from "stylelint";').length, 1);
  assert.strictEqual(collect(s.scanTsConfig, 'namespace X {}\nconst enum Y { A }').length, 2);
});

test('context.fix: destructuring, optional chaining, and fallback-only use', () => {
  const head = 'import stylelint from "stylelint";\nconst ruleName = "a/b";\n';
  assert.strictEqual(collect(s.scanPluginCode, head + 'const { fix, newline } = context;').length, 1);
  assert.strictEqual(collect(s.scanPluginCode, head + 'if (context?.fix) x();').length, 1);
  assert.strictEqual(collect(s.scanPluginCode, head + '// context.fix was removed\n').length, 0);
  const fallback = head + 'const meta = { fixable: true };\nif (!supports && context.fix) fix();\nreport({ result, ruleName, node, fix });';
  assert.strictEqual(collect(s.scanPluginCode, fallback).length, 0);
  // files that are not Stylelint code are ignored
  assert.strictEqual(collect(s.scanPluginCode, 'const x = context.fix;').length, 0);
});

test('postcss in JSDoc types is not an import', () => {
  const t = 'import stylelint from "stylelint";\nconst ruleName = "a";\n/** @type {import(\'postcss\').Rule} */\nconst x = 1;';
  assert.deepStrictEqual(collect(s.scanPluginCode, t), []);
});

test('blankComments keeps offsets and strings', () => {
  const t = 'a // x\nb /* y\nz */ c "//not" \'/*no*/\'';
  const b = s.blankComments(t);
  assert.strictEqual(b.length, t.length);
  assert.strictEqual(b.split('\n').length, t.split('\n').length);
  assert.ok(b.includes('"//not"') && b.includes("'/*no*/'"));
  assert.ok(!b.includes('x') && !b.includes('y'));
});

test('Node versions', () => {
  for (const v of ['20', '18.19.0', '22.12.0', '22.22.1', '23', '24.10', '25.1.0', 'v20.11.1']) assert.ok(s.nodeVersionBad(v), v);
  for (const v of ['22', '22.x', '22.22.2', '24', '24.15.0', '26', 'lts/*', 'latest', 'node']) assert.ok(!s.nodeVersionBad(v), v);
});

test('Node version only reported when the project uses Stylelint', () => {
  const res = s.scan(path.join(FX, 'no-stylelint'));
  assert.deepStrictEqual(res.findings, []);
});

test('peer ranges agree with node-semver (values recorded from semver 7)', () => {
  const cases = {
    '^18.0.0': true, '^16.8.2 || ^17.0.0 || ^18.0.0': true, '>=16 <=18': true, '>=16.0.0': true, '>=14.0.0 <19.0.0': true,
    '> 18': false, '>=16.0.0 <18.0.0': false, '^17.0.0': false, '^16.11.0': false, '^14 || ^15 || ^16 || ^17': false,
    '>=11': true, '>= 17': true, '18.x': true, '16 - 18': true, '~17.5.0': false, '*': true, '^18.1.0': true,
  };
  for (const [r, want] of Object.entries(cases)) assert.strictEqual(['18.0.0', '18.2.0'].some((v) => satisfies(r, v)), want, r);
  assert.strictEqual(satisfies('^18.1.0', '18.0.0'), false);
});

test('every rule has title, fix, anchor and a known severity', () => {
  for (const [id, r] of Object.entries(RULES)) {
    assert.ok(r.title && r.fix && r.anchor, id);
    assert.ok(['error', 'silent', 'warning'].includes(r.severity), id);
  }
});

test('reports: github, markdown, sarif, json', () => {
  const res = s.scan(path.join(FX, 'old-plugin'));
  const gh = report.github(res);
  assert.match(gh, /^::error file=package\.json,line=1,/m);
  assert.match(gh, /^::warning file=src\/rule\.js,line=7,/m);
  const md = report.markdown(res);
  assert.match(md, /\| `src\/rule\.js:7` \| changes silently/);
  const sa = JSON.parse(report.sarif(res));
  assert.strictEqual(sa.runs[0].results.length, res.findings.length);
  assert.ok(sa.runs[0].tool.driver.rules.every((r) => r.helpUri.includes('to-18.md#')));
});

test('fail-on levels', () => {
  const f = [{ severity: 'silent' }];
  assert.strictEqual(report.failed(f, 'none'), false);
  assert.strictEqual(report.failed(f, 'error'), false);
  assert.strictEqual(report.failed(f, 'silent'), true);
  assert.strictEqual(report.failed(f, 'warning'), true);
});

test('CLI exit codes and --no-silent', () => {
  const ok = spawnSync('node', [BIN, path.join(FX, 'clean-project'), '--fail-on', 'warning']);
  assert.strictEqual(ok.status, 0);
  const bad = spawnSync('node', [BIN, path.join(FX, 'old-plugin'), '--fail-on=error']);
  assert.strictEqual(bad.status, 1);
  const json = JSON.parse(execFileSync('node', [BIN, path.join(FX, 'old-plugin'), '--format', 'json', '--no-silent']));
  assert.ok(!json.some((f) => f.severity === 'silent'));
  const unk = spawnSync('node', [BIN, '--nope']);
  assert.strictEqual(unk.status, 2);
});

test('CLI --rule selects checks, skips by ID and respects existing switches', () => {
  const target = path.join(FX, 'old-project');
  const run = (...args) => JSON.parse(execFileSync(process.execPath, [BIN, target, '--format=json', ...args]));
  const all = run();
  const selected = all.filter((f) => ['cli-fix-space', 'cli-alias'].includes(f.rule));
  assert.deepStrictEqual(run('--rule', 'cli-alias', '--rule=cli-fix-space', '--rule', 'cli-alias'), selected);
  assert.deepStrictEqual(run('--rule=-node-version'), all.filter((f) => f.rule !== 'node-version'));
  assert.deepStrictEqual(run('--rule=-cli-alias', '--rule', 'cli-alias', '--fail-on=error'), []);
  assert.deepStrictEqual(run('--rule', 'dep-code', '--no-deps'), []);
  assert.deepStrictEqual(run('--rule', 'value-no-invalid', '--no-silent'), []);
});

test('CLI --rule limits reports and --fail-on to the selected findings', () => {
  const args = [BIN, path.join(FX, 'old-plugin'), '--rule', 'postcss-import', '--format=sarif'];
  const result = spawnSync(process.execPath, [...args, '--fail-on=error']);
  assert.strictEqual(result.status, 0);
  const [run] = JSON.parse(result.stdout).runs;
  assert.deepStrictEqual(run.results.map((r) => r.ruleId), ['postcss-import']);
  assert.deepStrictEqual(run.tool.driver.rules.map((r) => r.id), ['postcss-import']);
  assert.strictEqual(spawnSync(process.execPath, [...args, '--fail-on=warning']).status, 1);
});

test('CLI --rule lists known IDs and rejects unknown or missing values', () => {
  const help = execFileSync(process.execPath, [BIN, '--help'], { encoding: 'utf8' });
  for (const id of Object.keys(RULES)) assert.ok(help.includes(id), id);
  for (const arg of ['--rule', '--rule=', '--rule=cli-typo', '--rule=-cli-typo', '--rule=toString']) {
    const result = spawnSync(process.execPath, [BIN, arg], { encoding: 'utf8' });
    assert.strictEqual(result.status, 2);
    assert.match(result.stderr, /needs a value|unknown rule/);
  }
});

test('selected checks skip other detectors before they submit findings', (t) => {
  const add = t.mock.method(s.Collector.prototype, 'add');
  const found = s.scan(path.join(FX, 'old-project'), {
    rules: new Set(['cli-fix-space', 'cli-alias']),
  });
  assert.ok(found.findings.length > 0);
  const calledRules = new Set(add.mock.calls.map(({ arguments: args }) => args[0]));
  assert.deepStrictEqual([...calledRules].sort(), ['cli-alias', 'cli-fix-space']);
});
