import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "dist",
      "coverage",
      "playwright-report",
      "test-results",
      "**/.wrangler",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.{ts,tsx}"],
    languageOptions: { globals: globals.browser },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": [
        "warn",
        { allowConstantExport: true },
      ],
    },
  },
  {
    files: ["*.config.{js,ts}", "e2e/**/*.{ts,mjs}", "scripts/**/*.mjs"],
    languageOptions: { globals: globals.node },
  },
  {
    // Service workers, plain JavaScript served as /sw.js. __BUILD__ is filled
    // in by scripts/hosting-files.mjs.
    files: ["src/offline/*.js"],
    languageOptions: {
      globals: { ...globals.serviceworker, __BUILD__: "readonly" },
    },
  },
  {
    // Keep core free of audio, DOM and React, so it stays easy to test.
    files: ["src/core/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "react",
                "react-dom",
                "react/*",
                "tone",
                "../audio/*",
                "../ui/*",
              ],
              message:
                "src/core must stay free of audio, DOM and React imports.",
            },
          ],
        },
      ],
    },
  },
);
