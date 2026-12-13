export default {
  extends: ["stylelint-config-standard", "./base.mjs"],
  plugins: ["@stylistic/stylelint-plugin"],
  languageOptions: { syntax: { properties: { top: "| <--foo()>" } } },
  rules: {
    "declaration-property-value-no-unknown": true,
    "@stylistic/declaration-block-single-line-max-declarations": 1,
    // stylelint18-check-ignore-next-line
    "selector-max-specificity": ["0,2,0", { ignoreSelectors: [":global"] }],
  },
};
