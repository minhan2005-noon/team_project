import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTypescript,
  // Hydration and animation effects remain visible as migration warnings.
  { rules: { "react-hooks/set-state-in-effect": "warn" } },
  { ignores: [".next/**", "src/generated/**", "node_modules/**", "playwright-report/**", "test-results/**", "next-env.d.ts"] },
];

export default config;
