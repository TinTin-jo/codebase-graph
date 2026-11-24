# mini fixture — expected graph derivation

Hand-derived counts behind `mini.expected.json`. `root` is the placeholder `<root>`; the test substitutes the real path.

## Counting rules

**Imports** (unit: imported symbols)
- Named / default import or `export { x } from`: 1 per specifier, resolved through aliases to the declaring file (barrels are skipped through).
- `type` modifier (`import type`, `import { type X }`, `export type`): counted in `typeImports` instead. Syntax-based only.
- No named symbol — side-effect `import "./x"`, dynamic `import("./x")`, `export * from`, `import * as ns`, `import x = require()`: 1 to the module file itself.
- Targets outside the node set (node_modules, `.d.ts`, excluded tests, same file) are dropped.

**Calls** (unit: static call sites)
- `CallExpression`, `NewExpression`, `JsxOpeningElement`, `JsxSelfClosingElement`.
- Resolve the callee name's symbol → unalias → declaring file. Same-file and out-of-set targets dropped.

**LOC**: non-blank lines.

**tsconfig** (node field): the config that owns the file. mini has a single config, so every node is `tsconfig.json`.

## Nodes

10 files. Excluded: `src/jsx.d.ts` (`.d.ts`), `src/utils/format.test.ts` (test).

## Directed counts (from → to)

| from | to | imports | typeImports | calls | where |
|---|---|---|---|---|---|
| index | lazy | 1 | | 1 | dynamic `import("./lazy")`; `m.run()` |
| index | ui/App | 1 | | 1 | `App()` |
| models/index | models/user | 1 | | | `export { User }` |
| models/index | models/order | 1 | | | `export *` |
| models/order | models/user | | 1 | | `import type { User }` |
| services/userService | models/user | 1 | | 2 | `User` via `@/models` barrel; `new User`, `user.greet()` |
| services/userService | models/order | | 1 | | `import type { Order }` via `export *` |
| services/userService | utils/format | 1 | | 1 | `import * as fmt`; `fmt.formatName()` |
| services/userService | services/orderService | 1 | | 1 | `listOrders()` |
| services/orderService | models/order | 1 | 1 | 2 | `createOrder`, `type Order`; `createOrder()` ×2 |
| services/orderService | models/user | | 1 | | `import type { User }` |
| services/orderService | services/userService | 1 | | 1 | `createUser()` (cycle) |
| ui/UserCard | models/user | | 1 | | `import type { User }` |
| ui/UserCard | utils/format | 1 | | 1 | `formatName()` via `@/utils/format` |
| ui/App | ui/UserCard | 1 | | 2 | `<UserCard />` ×2 |
| ui/App | services/userService | 1 | | 3 | `createUser()` ×3 |

Not counted: `<div>`, `<main>` (intrinsic, resolve into `jsx.d.ts`), `console.log`, `.then`, `.map`, `.trim` (lib), `listOrders()` inside orderService (same file).

## Weights

`w = (I + ln(1 + C)) · (0.3 + 0.7·e^(−d/2))`, `I = imports + 0.5·typeImports`, both directions summed; rounded to 4 decimals.
