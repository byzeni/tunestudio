import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import type { SlopRuleName } from "eslint-plugin-slop";
import { defineConfig } from "vite-plus";

const slop = (...rules: Array<SlopRuleName>) =>
  Object.fromEntries(rules.map((rule) => [`slop/${rule}`, ["error", { inspection: "full" }]] as const));

/** What a call site may do to a component from `src/components/ui`. */
const callSiteMayDo = [
  "layout",
  "truncate",
  "tabular-nums",
  "text-muted-foreground",
  "hover:text-foreground",
  "text-destructive",
  "opacity-0",
  "opacity-100",
  "transition-opacity",
];

/** The preset is written for React too; Solid's own rules are below. */
const reactRules = Object.fromEntries(
  Object.keys(cloudflare.rules ?? {})
    .filter((rule) => /^(@nkzw\/require-use-effect|react)/.test(rule))
    .map((rule) => [rule, "off"] as const),
);

export default defineConfig({
  // Cargo and the bundlers know themselves what is up to date.
  run: { cache: false },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    jsPlugins: ["eslint-plugin-slop", "@shadcn/lint"],
    // `typecheck` runs the compiler on every tsconfig.
    options: { typeAware: true, typeCheck: false },
    settings: { shadcn: { ui: "~/components/ui" } },
    rules: {
      ...reactRules,
      // `noUncheckedIndexedAccess` makes every index possibly undefined; `!` marks the ones known to be there.
      "typescript/no-non-null-assertion": "off",
      // Assertions narrow what the DOM, SQLite and JSON hand over; Effect Schema checks what crosses a boundary.
      "typescript/no-unsafe-type-assertion": "off",
      "quality/no-unknown-returns": "off",
      "quality/no-unsafe-dictionary-type": "off",
      // Lyrics are spread into code points on purpose, as the models were trained on.
      "typescript/no-misused-spread": "off",
      // User-facing errors are classes on both sides of the RPC (`src/lib/errors.ts`).
      "@nkzw/no-instanceof": "off",
      "import/no-namespace": "off",
      // Plain `filter().map()` reads better than iterator helpers, and none of these lists are long.
      "quality/no-array-filter-map": "off",
      // Its fix rewrites encoding names that are data, like the `UTF8` in a chart's header.
      "unicorn/text-encoding-identifier-case": "off",
      // It takes any `push` for an array's, such as the edit history's.
      "unicorn/prefer-single-call": "off",
      "import/no-cycle": "error",
      "shadcn/no-restyle": ["error", { allow: callSiteMayDo }],
      "shadcn/no-raw-colors": "error",
      "shadcn/no-unknown-classes": "error",
      ...slop(
        "no-em-dash",
        "no-jargon",
        "max-comment-length",
        "no-trivial-functions",
        "no-trivial-type-aliases",
        "no-static-only-class",
        "prefer-jsdoc",
      ),
    },
    overrides: [
      {
        files: ["apps/studio/src/**/*.{ts,tsx}"],
        jsPlugins: ["eslint-plugin-solid"],
        rules: {
          "solid/components-return-once": "error",
          "solid/reactivity": "error",
          "solid/event-handlers": "error",
          "solid/jsx-no-duplicate-props": "error",
          "solid/jsx-no-script-url": "error",
          "solid/jsx-no-undef": "error",
          "solid/no-destructure": "error",
          "solid/no-innerhtml": "error",
          "solid/no-react-deps": "error",
          "solid/no-react-specific-props": "error",
          "solid/no-unknown-namespaces": "error",
          "solid/prefer-for": "error",
          "solid/self-closing-comp": "error",
          "solid/style-prop": "error",
        },
      },
      {
        // Tests keep their helpers beside the case that uses them, and resolve promises by hand.
        files: ["**/*.test.{ts,tsx}", "**/e2e/**"],
        rules: {
          "unicorn/consistent-function-scoping": "off",
          "no-promise-executor-return": "off",
          "typescript/no-unsafe-return": "off",
        },
      },
      {
        // TanStack Router redirects by throwing what `redirect()` returns.
        files: ["apps/studio/src/routes/**"],
        rules: { "typescript/only-throw-error": "off" },
      },
      {
        // The design system owns styling.
        files: ["apps/studio/src/components/ui/**"],
        rules: { "shadcn/no-restyle": "off" },
      },
    ],
    ignorePatterns: [
      ...(cloudflare.ignorePatterns ?? []),
      "**/dist",
      "**/dist-electron",
      "**/release",
      "**/.electron-app",
      "**/.tanstack",
      "**/routeTree.gen.ts",
      "**/migrations.gen.ts",
      "**/test-results",
      "apps/studio/native/index.*",
      ".agents",
      ".local",
      "**/.repro",
    ],
  },
  fmt: {
    printWidth: 120,
    tabWidth: 2,
    useTabs: false,
    endOfLine: "lf",
    sortImports: {},
    ignorePatterns: [
      "**/routeTree.gen.ts",
      "**/migrations.gen.ts",
      "apps/studio/native/index.cjs",
      "apps/studio/native/index.d.ts",
      "apps/studio/native/target/**",
      "**/drizzle/**/snapshot.json",
      "apps/studio/electron/charting/data/**",
      "apps/studio/electron/charting/fixtures/**",
      "training/model-cards/**",
      "training/splits/**",
      "**/styles.css",
      "**/dist/**",
      "**/dist-electron/**",
      "**/release/**",
      "**/.electron-app/**",
      "**/.tanstack/**",
      "**/test-results/**",
      ".local/**",
      "**/.repro/**",
      "pnpm-lock.yaml",
      // Release Please writes these.
      "CHANGELOG.md",
      ".release-please-manifest.json",
      ".claude/skills/**",
    ],
    overrides: [
      {
        files: ["apps/studio/src/**/*.{js,jsx,ts,tsx}"],
        options: {
          sortTailwindcss: {
            stylesheet: "./apps/studio/src/styles.css",
            functions: ["cn", "cva"],
          },
        },
      },
    ],
  },
});
