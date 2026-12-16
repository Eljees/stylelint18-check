#!/usr/bin/env node
'use strict';
const fs = require('fs');
const { scan } = require('../src/scan');
const report = require('../src/report');
const { RULES } = require('../src/rules');

const HELP = `Usage: stylelint18-check [path] [options]

Finds what breaks, or silently changes, when you upgrade to Stylelint 18:
config files, package.json scripts, CI workflows, plugin code and the
plugins/configs installed in node_modules.

Options:
  --format text|github|json|markdown|sarif   (default: text)
  --fail-on error|silent|warning|none        exit 1 at this level or worse (default: none)
  --rule <id>      run only this check (repeatable); use --rule=-<id> to skip it
  --no-silent      hide behaviour changes that give no error
  --no-package     skip package.json peer range and installed dependencies
  --no-deps        skip installed dependencies only
  -h, --help

Rule IDs: ${Object.keys(RULES).join(', ')}

Ignore one line with a comment containing "stylelint18-check-ignore",
or the next line with "stylelint18-check-ignore-next-line".`;

function main(argv) {
  const o = { path: '.', format: 'text', failOn: 'none', silent: true, package: true, deps: true };
  const only = new Set();
  const skip = new Set();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => { const v = a.includes('=') ? a.split('=').slice(1).join('=') : argv[++i]; if (v === undefined) throw new Error(`${a} needs a value`); return v; };
    if (a === '-h' || a === '--help') { process.stdout.write(HELP + '\n'); return 0; }
    else if (a.startsWith('--format')) o.format = val();
    else if (a.startsWith('--fail-on')) o.failOn = val();
    else if (a === '--rule' || a.startsWith('--rule=')) {
      const value = val();
      const exclude = value.startsWith('-');
      const id = exclude ? value.slice(1) : value;
      if (!Object.hasOwn(RULES, id)) throw new Error('unknown rule ' + value + ' (see --help for rule IDs)');
      (exclude ? skip : only).add(id);
    } else if (a === '--no-silent') o.silent = false;
    else if (a === '--no-package') o.package = false;
    else if (a === '--no-deps') o.deps = false;
    else if (a.startsWith('-')) throw new Error(`unknown option ${a}`);
    else o.path = a;
  }
  if (!fs.existsSync(o.path)) throw new Error(`not found: ${o.path}`);
  const rules = only.size ? only : new Set(Object.keys(RULES));
  for (const id of skip) rules.delete(id);
  const res = scan(o.path, { silent: o.silent, package: o.package, deps: o.deps, rules });
  const fmt = { text: report.text, github: report.github, markdown: report.markdown, sarif: report.sarif,
    json: (r) => JSON.stringify(r.findings, null, 2) + '\n' }[o.format];
  if (!fmt) throw new Error(`unknown format ${o.format}`);
  process.stdout.write(fmt(res));
  return report.failed(res.findings, o.failOn) ? 1 : 0;
}

try { process.exitCode = main(process.argv.slice(2)); }
catch (e) { process.stderr.write(`stylelint18-check: ${e.message}\n`); process.exitCode = 2; }
