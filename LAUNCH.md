# Launch log

- 2026-12-14: public repo, Pages (workflow build), tag `v0`. First index (300 most downloaded Stylelint plugins/configs on npm, 2026-12-13): breaks 28, changes silently 6, peer range only 93, no peer 48, check 18, ready 107 (all the official ones).
- Good first issues:
  1. Read the Node.js version from `volta.node` and `engines.node` in `package.json`, and from `.tool-versions` (asdf/mise), like `.nvmrc` and `.node-version` today.
  2. Lint-staged: the scanner already reads `.lintstagedrc*` and `lint-staged.config.*`, but there are no tests. Add fixtures (JSON, YAML, `.mjs`) with a `stylelint --fix lax` command and assert the finding.
  3. `.pre-commit-hooks.yaml` so the CLI runs as a pre-commit hook.
  4. `--rule <id>` (repeatable) to run or skip single checks, e.g. only the CLI flag checks.
  5. README: a short "upgrade order" section (Node first, then plugins whose peer range blocks 18, then `stylelint` itself), with the commands.
