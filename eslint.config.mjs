import tseslint from "typescript-eslint";
import obsidianmd from "eslint-plugin-obsidianmd";

// Reproduce the compatibility and code-safety findings from the plugin review.
export default [{
  files: ["src/**/*.ts"],
  ignores: ["src/**/*.test.ts"],
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { project: "./tsconfig.json", tsconfigRootDir: import.meta.dirname }
  },
  plugins: { "@typescript-eslint": tseslint.plugin, obsidianmd },
  linterOptions: { reportUnusedDisableDirectives: "off" },
  rules: {
    "obsidianmd/no-static-styles-assignment": "error",
    "obsidianmd/no-tfile-tfolder-cast": "error",
    "@typescript-eslint/no-unsafe-argument": "error",
    "@typescript-eslint/no-unused-vars": ["error", { args: "none", caughtErrors: "all", ignoreRestSiblings: true }],
    "obsidianmd/no-unsupported-api": "error",
    "obsidianmd/settings-tab/no-problematic-settings-headings": "error",
    "obsidianmd/prefer-create-el": "error",
    "obsidianmd/editor-drop-paste": "error",
    "@typescript-eslint/no-floating-promises": "error",
    "@typescript-eslint/no-unnecessary-type-assertion": "error",
    "@typescript-eslint/no-unsafe-assignment": "error",
    "@typescript-eslint/no-misused-promises": "error",
    "@typescript-eslint/no-deprecated": "error",
    "no-alert": "error",
    "obsidianmd/regex-lookbehind": "error",
    "no-useless-escape": "error",
    "obsidianmd/prefer-window-timers": "error",
    "@typescript-eslint/unbound-method": "error",
    "@typescript-eslint/await-thenable": "error",
    "obsidianmd/no-global-this": "error",
    "no-control-regex": "error"
  }
}];
