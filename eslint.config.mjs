import pluginQuery from "@tanstack/eslint-plugin-query";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // TanStack Query: exhaustive query keys, stable query clients, no rest-destructuring. See .claude/rules/data-fetching.md.
  ...pluginQuery.configs["flat/recommended"],
  // No effects in components: see .claude/rules/react-effects.md.
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "react-hooks/exhaustive-deps": "error",
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "react",
              importNames: ["useEffect", "useLayoutEffect", "useInsertionEffect"],
              message:
                "No effects in components. Most don't need one (.claude/rules/react-effects.md); one that syncs with an external system goes in a named hook file (use*.ts).",
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "MemberExpression[object.name='React'][property.name=/^use(Layout|Insertion)?Effect$/]",
          message: "No effects in components: see .claude/rules/react-effects.md.",
        },
      ],
    },
  },
  {
    // The only files that may own an effect: named hooks (use*.ts, not .tsx) and tests.
    files: ["src/**/use[A-Z]*.ts", "src/**/*.test.{ts,tsx}"],
    rules: { "no-restricted-imports": "off", "no-restricted-syntax": "off" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
