import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Part of the React Compiler rule set in eslint-plugin-react-hooks 7. This
      // app doesn't use the compiler, and the flagged patterns (reset state when
      // a prop changes, clear results on an empty query, setLoading(true) before
      // a fetch) are intentional and work correctly, so it stays visible as a
      // warning instead of failing the lint.
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
