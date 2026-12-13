'use strict';
// Every rule maps to one section of the official migration guide:
// https://github.com/stylelint/stylelint/blob/main/docs/migration-guide/to-18.md
const GUIDE = 'https://github.com/stylelint/stylelint/blob/main/docs/migration-guide/to-18.md';

const RULES = {
  'removed-rule': {
    severity: 'error',
    title: 'Rule declaration-block-single-line-max-declarations was removed',
    fix: 'Remove it, or use @stylistic/declaration-block-single-line-max-declarations from @stylistic/stylelint-plugin',
    anchor: 'removed-declaration-block-single-line-max-declarations-rule',
  },
  'removed-syntax-options': {
    severity: 'error',
    title: 'propertiesSyntax / typesSyntax were removed from declaration-property-value-no-unknown',
    fix: 'Move them to languageOptions.syntax.properties / languageOptions.syntax.types',
    anchor: 'removed-syntax-options-from-declaration-property-value-no-unknown',
  },
  'removed-ignore-selectors': {
    severity: 'error',
    title: 'ignoreSelectors was removed from selector-max-specificity',
    fix: 'Remove the option; :global() and :local() no longer add specificity',
    anchor: 'removed-ignoreselectors-option-from-selector-max-specificity',
  },
  'locator-path': {
    severity: 'error',
    title: 'Filename-less or extension-less path in extends/plugins no longer resolves',
    fix: 'Use the full path with extension, e.g. "./index.js"',
    anchor: 'removed-support-for-commonjs-style-filename-less-and-extension-less-locator-paths',
  },
  'locator-subpath': {
    severity: 'warning',
    title: 'Package subpath without extension resolves only if the package maps it in "exports"',
    fix: 'Add the extension (e.g. "stylelint-config-foo/bar.js") unless the package exports that subpath',
    anchor: 'removed-support-for-commonjs-style-filename-less-and-extension-less-locator-paths',
  },
  'globby-options': {
    severity: 'error',
    title: 'globbyOptions now supports only braceExpansion, caseSensitiveMatch, dot, extglob, followSymbolicLinks and ignore',
    fix: 'Replace cwd with the top-level cwd option and gitignore with ignorePath (--ignore-path)',
    anchor: 'changed-globbyoptions-to-support-only-a-subset-of-options',
  },
  'ts-config': {
    severity: 'error',
    title: 'TypeScript config is loaded with Node type stripping: only erasable syntax works',
    fix: 'Use "import type" for type-only imports; replace enum and namespace',
    anchor: 'changed-typescript-config-files-to-be-loaded-by-nodejss-built-in-type-stripping',
  },
  'value-no-invalid': {
    severity: 'silent',
    title: 'declaration-property-value-no-unknown no longer reports unparseable values or invalid math',
    fix: 'Turn on "value-no-invalid": true (stylelint-config-standard 41+ already does)',
    anchor: 'changed-declaration-property-value-no-unknown-to-no-longer-report-invalid-values',
  },
  'cli-fix-space': {
    severity: 'error',
    title: '--fix lax / --fix strict: the value is now read as a file path',
    fix: 'Attach it with "=": --fix=lax',
    anchor: 'changed-the-cli-to-parse-arguments-with-nodeutilparseargs',
  },
  'cli-alias': {
    severity: 'error',
    title: 'Short alias of a long CLI flag was removed',
    fix: 'Use the long flag',
    anchor: 'changed-the-cli-to-parse-arguments-with-nodeutilparseargs',
  },
  'cli-camelcase': {
    severity: 'error',
    title: 'camelCase CLI flags are no longer accepted',
    fix: 'Use the kebab-case name',
    anchor: 'changed-the-cli-to-parse-arguments-with-nodeutilparseargs',
  },
  'cli-bool-value': {
    severity: 'error',
    title: 'Boolean CLI flags no longer take =true/=false',
    fix: 'Use the flag or its --no- form',
    anchor: 'changed-the-cli-to-parse-arguments-with-nodeutilparseargs',
  },
  'cli-short-equals': {
    severity: 'error',
    title: 'Short flags no longer accept a value attached with "="',
    fix: 'Separate it with a space: -c stylelint.config.mjs',
    anchor: 'changed-the-cli-to-parse-arguments-with-nodeutilparseargs',
  },
  'context-fix': {
    severity: 'silent',
    title: 'context.fix was removed: this rule silently stops autofixing',
    fix: 'Pass a fix callback to report() and set meta.fixable = true',
    anchor: 'removed-contextfix-property',
  },
  'postcss-import': {
    severity: 'warning',
    title: 'Plugin imports postcss: nodes built with another PostCSS version get rebuilt',
    fix: 'Use result.stylelint.postcss instead of importing postcss',
    anchor: 'added-resultstylelintpostcss-property-for-plugins',
  },
  'node-version': {
    severity: 'error',
    title: 'Stylelint 18 needs Node.js >= 22.22.2, >= 24.15.0 or >= 26',
    fix: 'Update Node.js (20.x, 23.x and 25.x are dropped)',
    anchor: 'removed-support-for-end-of-life-and-older-versions-of-nodejs',
  },
  'peer-range': {
    severity: 'error',
    title: 'peerDependencies.stylelint does not include 18: npm install fails with ERESOLVE',
    fix: 'Add || ^18.0.0 to the peer range after checking the other items',
    anchor: 'breaking-changes',
  },
  'dep-peer': {
    severity: 'error',
    title: 'Installed plugin/config does not accept Stylelint 18 in its peer range',
    fix: 'Upgrade it, or replace it',
    anchor: 'breaking-changes',
  },
  'dep-code': {
    severity: 'warning',
    title: 'Installed plugin/config uses something removed in Stylelint 18',
    fix: 'Upgrade it, or open an issue upstream',
    anchor: 'breaking-changes',
  },
  'global-resolution': {
    severity: 'warning',
    title: 'Stylelint is installed or run globally: extends/plugins no longer resolve from the global node_modules',
    fix: 'Install stylelint and its configs/plugins locally (npm i -D)',
    anchor: 'removed-resolution-of-packages-from-the-global-node_modules-directory',
  },
};

const ALIASES = {
  aei: 'allow-empty-input', cei: 'compute-edit-info', di: 'disable-default-ignores',
  go: 'globby-options', id: 'ignore-disables', ip: 'ignore-pattern', mw: 'max-warnings',
  rd: 'report-needless-disables', rdd: 'report-descriptionless-disables',
  risd: 'report-invalid-scope-disables', rud: 'report-unscoped-disables',
};

const GLOBBY_OK = ['braceExpansion', 'caseSensitiveMatch', 'dot', 'extglob', 'followSymbolicLinks', 'ignore'];

function link(id) { return `${GUIDE}#${RULES[id].anchor}`; }

module.exports = { RULES, ALIASES, GLOBBY_OK, GUIDE, link };
