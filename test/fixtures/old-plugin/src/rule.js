import stylelint from "stylelint";
import postcss from "postcss";
import type { Root } from "postcss";
const { createPlugin, utils: { report } } = stylelint;
export const ruleName = "my/rule";
const rule = (primary, _s, context) => (root, result) => {
  const { fix } = context;
  root.walkDecls((decl) => {
    if (context?.fix) decl.value = "0";
    report({ result, ruleName, message: "m", node: decl });
  });
};
export default createPlugin(ruleName, rule);
