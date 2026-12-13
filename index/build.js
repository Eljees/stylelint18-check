#!/usr/bin/env node
'use strict';
// Weekly index of Stylelint plugins and shareable configs on npm: would each one
// work with Stylelint 18? Scans the latest tarball (and a newer pre-release, if
// any) with the same checks the CLI runs on node_modules, and reads the peer range.
//
//   node index/build.js [--max 300] [--out data/packages.json]
//
// Only package names, versions, peer ranges, weekly downloads and findings are
// stored. The npm search API also returns maintainer e-mails: they are dropped.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { checkPackageDir } = require('../src/scan');
const { parse, cmp } = require('../src/semver');
const { verdict, summarize, kindOf } = require('./verdict');

const REGISTRY = 'https://registry.npmjs.org';
const SKIP_NAMES = new Set(['stylelint']);
const QUERIES = [
  { text: 'keywords:stylelint-plugin', limit: 750 },
  { text: 'keywords:stylelint-config', limit: 750 },
  { text: 'stylelint-config', limit: 500 },
  { text: 'stylelint-plugin', limit: 500 },
  { text: 'stylelint', limit: 500 },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJson(url, tries = 5) {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'stylelint18-check-index' } });
    if (res.ok) return res.json();
    if (res.status === 404) return null;
    await sleep(res.status === 429 ? 15000 * (i + 1) : 2000 * (i + 1));
  }
  throw new Error('GET failed ' + url);
}

async function getBuffer(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(url);
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    await sleep(3000 * (i + 1));
  }
  throw new Error('download failed ' + url);
}

// A search hit is a candidate if it looks like a Stylelint plugin or config.
function looksLikeStylelintPackage(pkg) {
  if (SKIP_NAMES.has(pkg.name)) return false;
  if (/^(@[^/]+\/)?stylelint-(config|plugin)|stylelint-config$|stylelint-plugin$/i.test(pkg.name)) return true;
  if (/^stylelint-/.test(pkg.name) || /^@[^/]+\/stylelint-/.test(pkg.name)) return true;
  return (pkg.keywords || []).some((k) => /^stylelint-(plugin|config)$/i.test(String(k)));
}

async function candidates() {
  const byName = new Map();
  for (const q of QUERIES) {
    for (let from = 0; from < q.limit; from += 250) {
      const d = await getJson(`${REGISTRY}/-/v1/search?text=${encodeURIComponent(q.text)}&size=250&from=${from}`);
      const objs = (d && d.objects) || [];
      for (const o of objs) {
        if (!looksLikeStylelintPackage(o.package)) continue;
        const name = o.package.name;
        const weekly = (o.downloads && o.downloads.weekly) || 0;
        const prev = byName.get(name);
        if (!prev || weekly > prev.weekly) byName.set(name, { name, weekly });
      }
      if (objs.length < 250 || from + 250 >= d.total) break;
      await sleep(2000);
    }
    await sleep(2000);
  }
  return [...byName.values()].sort((a, b) => b.weekly - a.weekly || a.name.localeCompare(b.name));
}

function extract(tgz, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, '..', path.basename(dir) + '.tgz');
  fs.writeFileSync(file, tgz);
  // The tarball is untrusted data: we only read text from it.
  execFileSync('tar', ['-xzf', file, '-C', dir, '--no-same-owner', '--no-same-permissions'], { stdio: 'ignore' });
  fs.rmSync(file);
  const tops = fs.readdirSync(dir);
  return tops.length === 1 && fs.statSync(path.join(dir, tops[0])).isDirectory() ? path.join(dir, tops[0]) : dir;
}

// The newest pre-release tag (next, beta, alpha…) that is ahead of latest, if any.
function previewTag(tags) {
  const latest = parse(tags.latest || '');
  let best = null;
  for (const [tag, v] of Object.entries(tags)) {
    if (tag === 'latest') continue;
    const pv = parse(v);
    if (!pv || !latest || cmp(pv, latest) <= 0) continue;
    if (!best || cmp(pv, parse(best.version)) > 0) best = { tag, version: v };
  }
  return best;
}

async function checkVersion(meta, work, label) {
  const dir = path.join(work, label);
  fs.rmSync(dir, { recursive: true, force: true });
  const root = extract(await getBuffer(meta.dist.tarball), dir);
  const res = checkPackageDir(root);
  fs.rmSync(dir, { recursive: true, force: true });
  return res;
}

// Keep only public https repository URLs (no git+ssh, no user data).
function repoUrl(repo) {
  const u = typeof repo === 'string' ? repo : repo && repo.url;
  if (!u) return null;
  let s = String(u).replace(/^git\+/, '').replace(/\.git$/, '').replace(/^git:\/\//, 'https://')
    .replace(/^ssh:\/\/git@github\.com\//, 'https://github.com/').replace(/^git@github\.com:/, 'https://github.com/');
  if (/^github:/.test(s)) s = 'https://github.com/' + s.slice(7);
  else if (/^[\w.-]+\/[\w.-]+$/.test(s)) s = 'https://github.com/' + s;
  return /^https:\/\/[^\s@]+$/.test(s) ? s : null;
}

// Findings without the file contents: rule, severity, file and line.
function slim(findings) {
  return findings.slice(0, 20).map((f) => ({ rule: f.rule, severity: f.severity, file: f.file, line: f.line }));
}

async function scanFromNpm(name, work) {
  const doc = await getJson(`${REGISTRY}/${name.replace('/', '%2F')}`);
  if (!doc || !doc['dist-tags'] || !doc['dist-tags'].latest) return { skip: 'not found' };
  const tags = doc['dist-tags'];
  const meta = doc.versions && doc.versions[tags.latest];
  if (!meta || !meta.dist) return { skip: 'no dist' };
  const kind = kindOf(name, meta);
  if (!kind) return { skip: 'not a plugin or config' };
  const label = name.replace('/', '__');
  const r = await checkVersion(meta, work, label);
  if (!r) return { skip: 'no package.json' };
  const result = {
    name,
    kind,
    version: tags.latest,
    published: (doc.time && doc.time[tags.latest]) || null,
    deprecated: meta.deprecated ? true : undefined,
    repository: repoUrl(meta.repository),
    peer: r.peer === undefined ? null : r.peer,
    peerOk: r.peerOk,
    findings: slim(r.findings),
  };
  result.verdict = verdict(result);
  const pv = previewTag(tags);
  if (pv && doc.versions[pv.version] && doc.versions[pv.version].dist) {
    try {
      const b = await checkVersion(doc.versions[pv.version], work, label + '__pre');
      if (b) {
        const pre = { peer: b.peer === undefined ? null : b.peer, peerOk: b.peerOk, findings: slim(b.findings) };
        result.preview = { tag: pv.tag, version: pv.version, verdict: verdict(pre) };
      }
    } catch { /* preview is optional */ }
  }
  return { result };
}

function parseArgs(argv) {
  const o = { max: 300, out: 'data/packages.json' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--max') o.max = Number(argv[++i]);
    else if (argv[i] === '--out') o.out = argv[++i];
  }
  return o;
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const sl = await getJson(`${REGISTRY}/stylelint`);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sl18-index-'));
  const cands = await candidates();
  const packages = [];
  const skipped = [];
  for (const c of cands) {
    if (packages.length >= o.max) break;
    try {
      const { result, skip } = await scanFromNpm(c.name, work);
      if (skip) { skipped.push({ name: c.name, reason: skip }); continue; }
      packages.push({ ...result, weekly: c.weekly });
    } catch (e) {
      skipped.push({ name: c.name, reason: 'error: ' + String(e.message).slice(0, 80) });
    }
    await sleep(150);
  }
  fs.rmSync(work, { recursive: true, force: true });
  packages.sort((a, b) => b.weekly - a.weekly || a.name.localeCompare(b.name));
  const out = {
    generated: new Date().toISOString(),
    stylelint: { latest: sl['dist-tags'].latest, checkedAgainst: ['18.0.0', '18.2.0'] },
    candidates: cands.length,
    summary: summarize(packages),
    packages,
    skipped: skipped.length,
  };
  fs.mkdirSync(path.dirname(o.out), { recursive: true });
  fs.writeFileSync(o.out, JSON.stringify(out, null, 1) + '\n');
  const s = out.summary;
  console.log(`${packages.length} packages (${cands.length} candidates, ${skipped.length} skipped)`);
  for (const [v, x] of Object.entries(s.byVerdict)) console.log(`  ${v}: ${x.count} (${x.weekly} weekly downloads)`);
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });

module.exports = { looksLikeStylelintPackage, previewTag, repoUrl, slim, scanFromNpm };
