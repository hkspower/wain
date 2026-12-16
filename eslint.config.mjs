// ESLint 9 flat config. Next's own rule sets are still published in the
// older eslintrc format, so FlatCompat reads them. Same rules as the
// .eslintrc.json this replaces: next/core-web-vitals.
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

export default [...compat.extends("next/core-web-vitals")];
