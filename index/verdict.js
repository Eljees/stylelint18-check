'use strict';
// Verdict for one indexed package, from its peer range and the findings of
// checkPackageDir(). Order matters: the first one that applies wins.
//
//   breaks   code or bundled config uses something Stylelint 18 removed (errors)
//   silent   a rule still relies on context.fix: it loads, but stops autofixing
//   peer     the code looks fine, but the stylelint peer range excludes 18
//            (npm 7+ refuses to install it next to stylelint 18 without --force)
//   check    only things worth a look (postcss import, subpath without extension)
//   ready    peer range includes 18 and nothing found
//   no-peer  no stylelint peer range and nothing found
const VERDICTS = ['breaks', 'silent', 'peer', 'check', 'ready', 'no-peer'];

function verdict(r) {
  const sev = new Set((r.findings || []).map((f) => f.severity));
  if (sev.has('error')) return 'breaks';
  if (sev.has('silent')) return 'silent';
  if (r.peerOk === false) return 'peer';
  if (sev.has('warning')) return 'check';
  if (r.peerOk === true) return 'ready';
  return 'no-peer';
}

// 'config', 'plugin' or 'tool' (formatters, bundler integrations…); null if the
// package has nothing to do with Stylelint.
function kindOf(name, meta) {
  const kw = (meta.keywords || []).map((k) => String(k).toLowerCase());
  const base = name.replace(/^@[^/]+\//, '');
  if (/^stylelint-config(-|$)/.test(base) || /-stylelint-config$/.test(base) || kw.includes('stylelint-config')) return 'config';
  if (/^stylelint-plugin(-|$)/.test(base) || kw.includes('stylelint-plugin')) return 'plugin';
  const deps = { ...(meta.dependencies || {}), ...(meta.peerDependencies || {}) };
  if (!('stylelint' in deps)) return null;
  if (/formatter|reporter|webpack|vite|rollup|esbuild|gulp|grunt|loader|jest|runner|lsp|language-server|vscode|cli|lint-staged/.test(base)) return 'tool';
  return 'plugin';
}

function summarize(pkgs) {
  const s = { packages: pkgs.length, weekly: 0, byVerdict: {}, byKind: {} };
  for (const v of VERDICTS) s.byVerdict[v] = { count: 0, weekly: 0 };
  for (const p of pkgs) {
    s.weekly += p.weekly || 0;
    const v = s.byVerdict[p.verdict];
    v.count++;
    v.weekly += p.weekly || 0;
    s.byKind[p.kind] = (s.byKind[p.kind] || 0) + 1;
  }
  return s;
}

module.exports = { VERDICTS, verdict, kindOf, summarize };
