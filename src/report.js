'use strict';
const { RULES, GUIDE, link } = require('./rules');

const RANK = { warning: 1, silent: 2, error: 3 };
const LABEL = { error: 'breaks', silent: 'changes silently', warning: 'check' };

function msg(f) {
  const r = RULES[f.rule];
  return `${r.title}${f.detail ? ` [${f.detail}]` : ''}. ${r.fix}.`;
}

// Findings about an installed package link to its row in the weekly index.
const INDEX = 'https://jesusborobia3.github.io/stylelint18-check/';
function anchor(name) { return String(name).replace(/^@/, '').replace(/[^A-Za-z0-9._/-]+/g, '-'); }
function indexUrl(f) {
  if (!/^dep-/.test(f.rule) || !f.detail) return null;
  const m = /^((?:@[^/\s]+\/)?[^@\s]+)@/.exec(f.detail);
  return m ? `${INDEX}#${anchor(m[1])}` : null;
}

function counts(findings) {
  const n = { error: 0, silent: 0, warning: 0 };
  for (const f of findings) n[f.severity]++;
  return n;
}

function text(res) {
  if (!res.findings.length) return `stylelint18-check: nothing to change for Stylelint 18 (${res.files} files).\n`;
  const out = [];
  for (const f of res.findings) {
    const ix = indexUrl(f);
    out.push(`${f.file}:${f.line}:${f.col}  ${LABEL[f.severity]}  ${msg(f)}\n    ${link(f.rule)}${ix ? `\n    index: ${ix}` : ''}`);
  }
  const n = counts(res.findings);
  out.push(`\n${n.error} break, ${n.silent} change silently, ${n.warning} to check. Guide: ${GUIDE}`);
  return out.join('\n') + '\n';
}

function esc(s) { return String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A'); }
function escProp(s) { return esc(s).replace(/:/g, '%3A').replace(/,/g, '%2C'); }

function github(res) {
  return res.findings.map((f) => {
    const level = f.severity === 'error' ? 'error' : 'warning';
    return `::${level} file=${escProp(f.file)},line=${f.line},col=${f.col},title=${escProp('Stylelint 18: ' + LABEL[f.severity])}::${esc(msg(f) + ' ' + link(f.rule))}`;
  }).join('\n') + (res.findings.length ? '\n' : '');
}

function markdown(res) {
  const n = counts(res.findings);
  const out = ['## Stylelint 18 migration check', ''];
  if (!res.findings.length) { out.push(`Nothing to change (${res.files} files scanned).`); return out.join('\n') + '\n'; }
  out.push(`**${n.error}** break · **${n.silent}** change silently · **${n.warning}** to check`, '');
  out.push('| Where | What | Fix |', '|---|---|---|');
  const cell = (s) => String(s).replace(/\|/g, '\\|');
  for (const f of res.findings) {
    out.push(`| \`${cell(f.file)}:${f.line}\` | ${LABEL[f.severity]}: ${cell(RULES[f.rule].title)}${f.detail ? ` (\`${cell(f.detail)}\`)` : ''} | ${cell(RULES[f.rule].fix)} ([guide](${link(f.rule)})${indexUrl(f) ? `, [index](${indexUrl(f)})` : ''}) |`);
  }
  return out.join('\n') + '\n';
}

function sarif(res) {
  const ids = [...new Set(res.findings.map((f) => f.rule))];
  return JSON.stringify({
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [{
      tool: { driver: {
        name: 'stylelint18-check', informationUri: 'https://github.com/jesusborobia3/stylelint18-check',
        rules: ids.map((id) => ({ id, shortDescription: { text: RULES[id].title }, helpUri: link(id),
          defaultConfiguration: { level: RULES[id].severity === 'error' ? 'error' : 'warning' } })),
      } },
      results: res.findings.map((f) => ({
        ruleId: f.rule, level: f.severity === 'error' ? 'error' : 'warning', message: { text: msg(f) },
        locations: [{ physicalLocation: { artifactLocation: { uri: f.file.split('\\').join('/') }, region: { startLine: f.line, startColumn: f.col } } }],
      })),
    }],
  }, null, 2) + '\n';
}

function failed(findings, failOn) {
  if (!failOn || failOn === 'none') return false;
  const min = RANK[failOn] || 99;
  return findings.some((f) => RANK[f.severity] >= min);
}

module.exports = { text, github, markdown, sarif, failed, counts, msg, indexUrl, anchor, INDEX };
