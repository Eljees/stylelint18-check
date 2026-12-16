'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { scan } = require('../src/scan');

const configs = {
  '.lintstagedrc.json': (cmd) => JSON.stringify({ '*.css': cmd }, null, 2) + '\n',
  '.lintstagedrc.yaml': (cmd) => `'*.css': '${cmd}'\n`,
  'lint-staged.config.mjs': (cmd) => `export default {\n  '*.css': '${cmd}',\n};\n`,
};

for (const [file, config] of Object.entries(configs)) {
  test(`lint-staged: detects a legacy Stylelint flag in ${file}`, (t) => {
    const root = mkdtempSync(join(tmpdir(), 'stylelint18-lint-staged-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const path = join(root, file);
    writeFileSync(path, config('stylelint --fix lax'));

    const { findings } = scan(root);
    assert.deepEqual(
      findings.map(({ rule, file, detail }) => ({ rule, file, detail })),
      [{ rule: 'cli-fix-space', file, detail: '--fix lax' }],
    );

    writeFileSync(path, config('stylelint --fix=lax'));
    assert.deepEqual(scan(root).findings, []);
  });
}
