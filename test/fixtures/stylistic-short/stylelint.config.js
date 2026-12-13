import { defineStylistic } from "@stylistic/stylelint-plugin"

// Short names, prefixed with "@stylistic/" by defineStylistic() at runtime.
const rules = {
	"declaration-block-single-line-max-declarations": 1,
}

export default { plugins: ["@stylistic/stylelint-plugin"], rules: defineStylistic(rules) }
