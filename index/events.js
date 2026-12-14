#!/usr/bin/env node
'use strict';
// Verdict changes between two index runs, prepended to data/events.json (feeds the RSS).
// Usage: node index/events.js <old packages.json> <new packages.json> [--out data/events.json]
// With no old file (first run) it records nothing, so the feed does not start with 300 "new" items.
const fs = require('fs');
const path = require('path');
const { VERDICTS } = require('./verdict');

// Worst to best. 'no-peer' sits next to 'ready': nothing found, but no peer range either.
const ORDER = VERDICTS;

function changes(oldIdx, newIdx, when) {
  if (!oldIdx || !Array.isArray(oldIdx.packages) || !oldIdx.packages.length) return [];
  const before = new Map(oldIdx.packages.map((p) => [p.name, p]));
  const date = when || newIdx.generated || new Date().toISOString();
  const out = [];
  for (const p of newIdx.packages || []) {
    const o = before.get(p.name);
    if (!o) {
      // Entered the top 300. Only worth a feed item if something is wrong with it.
      if (p.verdict !== 'ready' && p.verdict !== 'no-peer') out.push({ date, name: p.name, from: null, to: p.verdict, version: p.version, kind: 'added' });
    } else if (o.verdict !== p.verdict) {
      const kind = o.version === p.version ? 'rules' : 'release';
      out.push({ date, name: p.name, from: o.verdict, to: p.verdict, version: p.version, prevVersion: o.version, kind });
    }
  }
  return out;
}

function direction(from, to) {
  if (from === null) return 'added';
  const a = ORDER.indexOf(from);
  const b = ORDER.indexOf(to);
  return b > a ? 'better' : b < a ? 'worse' : 'same';
}

function append(file, items, keep = 300) {
  let all = [];
  try { all = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first run */ }
  all = [...items, ...all].slice(0, keep);
  fs.writeFileSync(file, JSON.stringify(all, null, 1) + '\n');
  return all;
}

function readJson(f) {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; }
}

if (require.main === module) {
  const [oldF, newF] = process.argv.slice(2);
  const outI = process.argv.indexOf('--out');
  const out = outI > 0 ? process.argv[outI + 1] : path.join(__dirname, '..', 'data', 'events.json');
  const items = changes(readJson(oldF), readJson(newF));
  append(out, items);
  console.log(`${items.length} change(s)`);
}

module.exports = { changes, direction, append, ORDER };
