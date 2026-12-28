# JavaScript and TypeScript tooling

Scope: every JavaScript/TypeScript area, including TypeScript-only applications, hybrid web areas, Tauri frontends, auxiliary scripts, and future profiles. This is the shared tooling policy; application profiles define their runtime and architecture. Rust formatting and linting remain in the [Rust verification profile](../rust/testing-and-verification.md).

## Bun lint and Bun fmt defaults and project scope

Use **Bun's native `bun lint` for linting** and **Bun's native `bun fmt` for formatting** across JS/TS areas. Both ship with Bun and need no `oxlint`, `oxlint-tsgolint`, ESLint, `oxfmt`, Prettier, or plugin package for built-in capabilities. Keep the project's package manager and runtime choices; using Bun to lint and format does not require converting them. Apply the [dependency research rules](dependencies-and-config.md#research-before-adding-a-package) to actual new dependencies.

Verify `bun --version`, `bun lint --help`, and `bun fmt --help` in development, editor, and CI environments before adoption, and align their Bun toolchain when a native command is unavailable. `bun lint` needs Bun 1.5.0 or later, including in CI runner images. Bun 1.5.0 was verified for this policy; recheck current support rather than treating that observation as a permanent version pin. Do not replace the native commands with `bunx oxlint` or `bunx oxfmt`, or install a separate linter or formatter as a fallback for an old Bun version.

Do not add Oxlint, ESLint, or another formatter when Bun lint and Bun fmt cover the required behavior. For a missing rule, first check `bun lint --rules`, then load the specific ESLint plugin through `plugins` in `[lint]`; it stays an installed development dependency and runs in JavaScript. A demonstrated remaining gap can justify retaining a narrowly scoped alternative. Verify current coverage, stability, runtime/platform requirements, and migration cost before deciding. This policy does not replace Rust's rustfmt/Clippy tooling.

Scope commands to the actual package, source, tests, and tooling files. Exclude `drizzle/`, real environment files, generated routes/bindings, build output, dependencies, and Cargo output from lint/format traversal and rewrites. Relevant manual read-only inspection of `drizzle/` follows the [database policy](backend-and-safety.md#drizzle-and-schema-boundary) and any stricter task instructions. Inspect existing scripts and ignore configuration before execution; a bare `bun fmt`, `bun lint`, or either command with `.` walks the current directory and needs verified exclusions first. `bun lint --no-script --list-files <paths>` prints the selected files without linting them.

An illustrative package with source/tests under `src/` can use:

```json
{
    "scripts": {
        "lint": "bun lint src",
        "lint:fix": "bun lint --fix src",
        "format": "bun fmt src",
        "format:check": "bun fmt --check src"
    }
}
```

Adjust paths and arguments to cover the actual owned files and exclusions, for example `web/src` in a hybrid project. `bun fmt` writes by default; it needs no `--write`. Keep CI verification read-only with `--check`; fixing/formatting commands are separate intentional edits. `bun lint` only writes with `--fix`. Reuse existing script names when suitable, but inspect `lint` and `fmt` scripts: `bun lint` and `bun fmt` dispatch to a script of the same name when present. Update those scripts too; inside them, the commands invoke the native tools. Tools that must bypass script dispatch can use `--no-script`.

## Lint rules and formatting configuration

Commit the relevant tool configuration where the owning JS/TS package expects it. Use the native `[lint]` and `[fmt]` sections in `bunfig.toml`. Merge into existing Bun settings rather than replacing them. Keep the file at the repository root for hybrid projects. Root tooling config is distinct from the pure application data in `src/config`.

Translate the project's style into Bun fmt options. For a new TypeScript project adopting the [style defaults](workflow-and-verification.md#code-style-and-names), a `bunfig.toml` example is:

```toml
[fmt]
tabWidth = 4
useTabs = false
semi = false
singleQuote = true
trailingComma = "all"
ignorePatterns = [
    "**/drizzle",
    "**/drizzle/**",
    "**/.env",
    "**/.env.*",
    "**/node_modules",
    "**/node_modules/**",
    "**/vendor",
    "**/vendor/**",
    "**/target",
    "**/target/**",
    "**/dist",
    "**/dist/**",
    "**/build",
    "**/build/**",
    "**/out",
    "**/out/**",
    "**/.output",
    "**/.output/**",
    "**/coverage",
    "**/coverage/**",
    "**/generated",
    "**/generated/**",
    "**/*.gen.*",
    "**/*.generated.*",
]
```

Bun also skips dependencies and Git-ignored files, but those defaults do not replace explicit protection for sensitive or generated paths. Extend the example with the actual generated binding/route directories and framework/build outputs. Apply corresponding exclusions under `[lint]`; formatter ignores do not configure the linter.

Preserve established style, print width, overrides, and ignore behavior in an existing project unless the migration includes an agreed style change. Bun can read existing Oxfmt/Prettier configurations as a migration bridge without retaining the formatter package. When moving settings into `[fmt]`, verify config precedence and effective defaults before removing the old file. Bun settings override config files and `.editorconfig`. Enable import/Tailwind sorting only when compatible with actual order-sensitive behavior and the project's conventions. Review formatting changes; migration is not permission for unrelated repository-wide rewriting. See [Bun fmt](https://bun.com/docs/format) and [Bun formatter configuration](https://bun.com/docs/runtime/bunfig#formatter).

Configure linting in the same file. A starting point for a new React/TypeScript project is:

```toml
[lint]
reportUnusedDisableDirectives = "error"
ignorePatterns = [
    "**/drizzle/",
    "**/.env",
    "**/.env.*",
    "**/node_modules/",
    "**/vendor/",
    "**/target/",
    "**/dist/",
    "**/build/",
    "**/out/",
    "**/.output/",
    "**/coverage/",
    "**/generated/",
    "**/*.gen.*",
    "**/*.generated.*",
]

[lint.categories]
correctness = "error"
suspicious = "warn"

[lint.rules]
"@typescript-eslint/no-explicit-any" = "error"
"@typescript-eslint/no-unused-vars" = ["error", { argsIgnorePattern = "^_" }]
"react-hooks/rules-of-hooks" = "error"
"react-hooks/exhaustive-deps" = "error"
"react/react-in-jsx-scope" = "off"

[[lint.overrides]]
files = ["src/tests/**"]

[lint.overrides.rules]
"@typescript-eslint/await-thenable" = "off"
"@typescript-eslint/no-unsafe-type-assertion" = "off"
```

- Categories apply to every built-in plugin, so there is no separate plugin list. React, Next.js, Jest, and Vitest rules apply only when `package.json` contains the matching package. Keep hook correctness and appropriate `jsx-a11y` rules active for React, and select test/runtime rules for the real stack.
- Precedence is categories, then `[lint.rules]`, then `[[lint.overrides]]`, then CLI flags. A wildcard such as `"react-perf/*"` can only be `"off"`. Use narrow overrides for tests or single files instead of weakening a rule globally.
- Use current rule names: hook rules are `react-hooks/*` and TypeScript rules are `@typescript-eslint/*`. Check which rules actually run with `bun lint --print-config <file>` and read a rule with `bun lint --explain <rule>`.
- Write a justified suppression as `// eslint-disable-next-line <rule> -- <reason>`. Existing `oxlint-disable` comments still work, but convert them during a migration.

See [Bun lint](https://bun.com/docs/lint), [lint rules](https://bun.com/docs/lint/rules), and [Bun linter configuration](https://bun.com/docs/runtime/bunfig#linter).

## Type-aware linting and type checking

Use [TypeScript coding](coding.md) and [React lifecycle rules](frontend.md#state-effects-and-rendering) as the behavior to verify. Useful candidates include unhandled/misused promises, unsafe assignments/access, async Promise executors, hook ordering/dependencies, and JSX accessibility. Check the built-in rule names, actual enablement, and type-information requirements rather than copying ESLint configuration. Rule documentation from typescript-eslint explains behavior; it does not authorize adding ESLint alongside equivalent Bun lint checks.

Evaluate `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` where stronger absence/update contracts help. They are deliberate project compatibility decisions, not silent additions to every tsconfig or part of an unrelated feature change. Keep suppressions narrow and justified; prefer `@ts-expect-error` for a genuinely expected type error because it also detects when that error disappears. Do not suppress a real defect or disable a whole file to pass validation. See [indexed access](https://www.typescriptlang.org/tsconfig/noUncheckedIndexedAccess.html), [optional properties](https://www.typescriptlang.org/tsconfig/exactOptionalPropertyTypes.html), and [TypeScript comment rules](https://typescript-eslint.io/rules/ban-ts-comment/).

Bun lint takes types from Bun's own checker and needs no extra package. Without configuration, rules that need types stay off. With Bun 1.5.0, enabling a category such as `correctness` also enables its rules that need types; naming such a rule in `[lint.rules]` does the same. Setting `typeAware = false` skips all of them and prints a warning on each run. Recheck this behavior in newer versions.

Keep type-aware rules active when resolved types improve checks, such as promise handling or unsafe assignments. Turn off individual rules for tests when library types cause false positives, for example `await-thenable` on `expect(...).rejects`. Do not require type-aware linting for a small JavaScript-only script. Type-aware linting does not by itself replace type checking. Replace a separate checker with `typeCheck = true` or `--type-check` only after confirming equivalent coverage for that project, including build/plugin-generated types.

## Existing projects and verification

Inventory active lint/formatter rules/plugins, ignores, package scripts (including `lint` and `fmt`), editor hooks, config formats, and CI before a migration. Map lint behavior to Bun lint and formatting behavior to Bun fmt, identify real gaps, and verify the migrated checks on representative source and failing cases. Preserve useful safeguards; do not silence unsupported rules to claim equivalent coverage.

Migrate an Oxlint or ESLint project in this order:

1. Save `bun lint --no-script --print-config <file>` for representative files while the old config is active. Bun reads `.oxlintrc.json` and existing ESLint configs, so this is the baseline.
2. Move categories, rules, options, ignores, and overrides to `[lint]` in `bunfig.toml`, then remove the old config file. While it exists, it stays the base and Bun rejects wildcards in `[lint.rules]`.
3. Remove `oxlint`, `oxlint-tsgolint`, or ESLint packages through the owning package manager and lockfile. While `package.json` contains `oxlint`, Bun applies Oxlint's defaults and a smaller rule set.
4. Compare `--print-config` with the baseline. Account for renamed prefixes such as `typescript/` to `@typescript-eslint/` and `react/` to `react-hooks/` for hook rules. Review newly active rules instead of disabling them wholesale.
5. Update scripts, CI, Git hooks, format file lists, and documentation that name the old tool or config.

Use the read-only `--doctor` of both commands on the same verified file scope to inspect compatibility and removable packages. It does not audit every external caller: update CI, Git hooks, and editor integrations explicitly. Neither Bun lint nor Bun fmt has a language server; do not claim an Oxlint/Oxfmt editor/LSP setup migrated by changing a package script. Prefer an editor integration invoking the native commands; retain an extra tool only for a demonstrated requirement the selected tool cannot meet, with a narrow documented scope.

Remove the separate `oxfmt` dependency the same way after its callers have migrated. Remove obsolete formatter configs only after transferring their effective settings and exclusions. Official guides: [Oxlint to Bun lint](https://bun.com/guides/lint/migrate-from-oxlint), [ESLint to Bun lint](https://bun.com/guides/lint/migrate-from-eslint), [Oxfmt to Bun fmt](https://bun.com/guides/format/migrate-from-oxfmt), and [Prettier to Bun fmt](https://bun.com/guides/format/migrate-from-prettier).

Select local checks under the [shared verification policy](../../SKILL.md#verification-and-autofixci). For tooling/configuration changes, verify lint and formatting rejection as well as success, type checking, and affected tests/builds with the installed tools. Bun lint returns `0` without errors, `1` for errors, and `2` for configuration problems such as an unknown rule. Warnings alone return `0`; use `maxWarnings = 0` or `--max-warnings 0` when they must fail. Bun fmt `--check` returns `0` for formatted files, `1` for formatting differences, and `2` for errors such as invalid syntax; it must not write files. Verify protected files stay excluded and report exact checks and justified compatibility exceptions under the shared handover rules.

Bun linter and formatter sources and native commands were checked on 2026-12-28 with Bun 1.5.0. Recheck current releases and support when applying this policy; those observations are not permanent toolchain pins.
