# 事实层验证：Hono

用真实仓库检验事实层，确认三件事：解析是否准确、输出是否可复现、权重是否合理。

## 环境

| 项 | 值 |
|---|---|
| 仓库 | [honojs/hono](https://github.com/honojs/hono)，commit `552ea02`（2026-10-11），浅克隆到 `~/Projects/samples/hono` |
| tsconfig | `tsconfig.build.json`（覆盖 `src/**/*.ts`，排除测试）。根目录 `tsconfig.json` 是 solution 风格，当时不能直接用，见[发现的 bug](#发现的-bug)；后来支持了自动探测，见[以目录为入口](#以目录为入口自动探测-tsconfig) |
| 依赖 | 没装 Hono 的依赖，只影响指向外部包的边，这类边本来就会被丢弃 |
| 机器 | macOS，Node 20.20 |

## 产出文件

| 文件 | 内容 |
|---|---|
| [hono.graph.json](hono.graph.json) | 完整的图（schema v2，入口 `tsconfig.build.json`）。`root` 已从本机绝对路径改成 `~/Projects/samples/hono` |
| [hono.inspect.txt](hono.inspect.txt) | 检查脚本 [scripts/inspect.ts](../../scripts/inspect.ts) 的原始输出 |

## 总览

| 指标 | 结果 |
|---|---|
| 节点 | 188，等于 `src/` 下非测试、非 `.d.ts` 的文件数 ✅ |
| 边 | 517：其中 220 条带调用，186 条（36%）只有 type 导入 |
| 耗时 | 约 1.2 s（含 tsx 启动） |
| 峰值内存 | 387 MB |
| 确定性 | 两次运行输出逐字节相同 ✅ |
| 相对 import 解析失败 | 0 ✅ |
| 具名导入解析失败 | 0 / 1039 ✅（都追到了真正的声明文件，穿透 barrel） |

**权重分布**

| min | p25 | p50 | p75 | p95 | max |
|---|---|---|---|---|---|
| 0.1974 | 0.3864 | 0.944 | 1.6931 | 4.118 | 17.7581 |

- 最小值 0.1974 是"相距很远的两个目录之间只有 1 个 type 导入"：`0.5 × (0.3 + 0.7·e^(−d/2))`，d 较大。
- 中位数 0.944 大约等于"兄弟目录之间 1 个导入 + 1 个调用"。

## 权重最高的 15 条边

计数写法是 `i 导入 / t type 导入 / c 调用`；"→"和"←"表示从 source 看的方向。

| # | 权重 | d | source | → | ← | target | 判断 |
|---|---|---|---|---|---|---|---|
| 1 | 17.76 | 0 | `utils/jwt/jwt.ts` | i14 t1 c25 | | `utils/jwt/types.ts` | ✅ jwt 逻辑大量抛出 types 里定义的错误类 |
| 2 | 15.61 | 0 | `helper/css/common.ts` | | i11 t6 c4 | `helper/css/index.ts` | ✅ css helper 的公共实现 |
| 3 | 14.49 | 1 | `jsx/hooks/index.ts` | | i20 | `jsx/index.ts` | ⚠️ 汇总后再导出，见观察 1 |
| 4 | 12.40 | 0 | `jsx/base.ts` | i5 t1 c6 | i4 t1 c4 | `jsx/context.ts` | ✅ 双向依赖，JSX 核心 |
| 5 | 11.15 | 2 | `jsx/dom/index.ts` | i20 | | `jsx/hooks/index.ts` | ⚠️ 同 #3 |
| 6 | 8.89 | 0 | `hono-base.ts` | t14 c3 | t1 | `types.ts` | ✅ 核心类和它的类型 |
| 7 | 8.30 | 0 | `client/client.ts` | i6 c9 | | `client/utils.ts` | ✅ |
| 8 | 8.30 | 0 | `jsx/base.ts` | | i5 t2 c9 | `jsx/components.ts` | ✅ |
| 9 | 7.20 | 0 | `helper/ssg/ssg.ts` | i5 c8 | | `helper/ssg/utils.ts` | ✅ |
| 10 | 7.08 | 0 | `jsx/base.ts` | | i4 t2 c7 | `jsx/streaming.ts` | ✅ |
| 11 | 7.00 | 0 | `middleware/language/index.ts` | i5 t4 | | `middleware/language/language.ts` | ✅ barrel 的再导出 |
| 12 | 6.50 | 0 | `jsx/base.ts` | | i6 t1 | `jsx/index.ts` | ✅ |
| 13 | 6.00 | 0 | `index.ts` | t12 | | `types.ts` | ✅ 包入口再导出类型 |
| 14 | 5.79 | 0 | `jsx/base.ts` | i4 c5 | | `jsx/utils.ts` | ✅ |
| 15 | 5.77 | 4 | `helper/css/common.ts` | | i11 t4 c4 | `jsx/dom/css.ts` | ✅ 跨模块的真实依赖，d=4 仍然排进前 15，说明 λ 下限起了作用 |

总体判断：前 15 条都是真实、强的耦合，看起来符合直觉。

## 枢纽文件（被依赖最多）

| 依赖它的文件数 | Σ权重 | 文件 |
|---|---|---|
| 55 | 54.5 | `src/types.ts` |
| 45 | 38.1 | `src/context.ts` |
| 23 | 15.8 | `src/request.ts` |
| 22 | 64.3 | `src/jsx/base.ts` |
| 17 | 6.3 | `src/hono.ts` |
| 16 | 21.9 | `src/router.ts` |
| 15 | 19.3 | `src/hono-base.ts` |
| 13 | 27.8 | `src/utils/html.ts` |
| 13 | 15.0 | `src/jsx/constants.ts` |
| 12 | 13.4 | `src/http-exception.ts` |
| 12 | 34.9 | `src/jsx/context.ts` |
| 11 | 4.2 | `src/helper/conninfo/types.ts` |

- `types.ts` 依赖它的文件最多，但 Σ权重 只是中等，因为大多是 type 导入，权重被打了折扣。
- `jsx/base.ts` 依赖它的文件只有 22 个，Σ权重 却最高（64.3），说明它是 JSX 子系统真正的核心。

## 孤立节点

只有 1 个：`src/utils/filepath.ts`（47 行）。在 `src/` 和 `adapters/` 里都搜过，`getFilePath*` 只被它自己的测试 `filepath.test.ts` 引用，而测试文件默认被排除，所以孤立属实，不是漏边。

## 人工抽查

| 边 | 工具结果 | 源码核对 |
|---|---|---|
| `jwt.ts → jwt/types.ts` | i14 t1 c25 | `import { JwtAlgorithmMismatch, …共 14 个 } from './types'` + `import type { JWTPayload }`；`grep -o "new Jwt[A-Za-z]*"` 共 25 处 ✅ |
| `client/client.ts → client/utils.ts` | i6 c9 | `import { buildSearchParams, deepMerge, mergePath, removeIndexString, replaceUrlParam, replaceUrlProtocol }` 共 6 个；这 6 个函数在文件里一共被调用 9 次 ✅ |
| `jsx/index.ts → jsx/hooks/index.ts` | i20 | 第 12–33 行 `import { createRef, …, useViewTransition } from './hooks'` 共 20 个 ✅ |

## 发现的 bug

**solution 风格的 tsconfig 静默输出空图**（已修复，commit `75e9d89`）

- **现象**：直接传 Hono 根目录的 `tsconfig.json`（`"files": []`，只有 `references`）时，输出 0 个节点、0 条边，退出码却是 0。
- **修复**：筛选后一个文件都没有时报错；如果有 references，就把它们列出来：

```
No TypeScript source files found for ../samples/hono/tsconfig.json.
It is a solution-style tsconfig (project references are not followed); pass one of its references instead:
  ../samples/hono/tsconfig.build.json
  ../samples/hono/tsconfig.spec.json
  …
```

**后续**：报错只是止血。issue #1 改为自动沿 `references` 发现并合并所有配置，见下一节。

## 以目录为入口：自动探测 tsconfig

issue #1 之后，可以直接传仓库目录。工具沿根 `tsconfig.json` 的 `references` 找到 8 个配置，按声明顺序决定每个文件的归属：

```
  owned  included  tsconfig
      0         0  tsconfig.json  (unused)
    188       188  tsconfig.build.json
      0       188  tsconfig.spec.json  (unused)
      2         2  perf-measures/type-check/scripts/tsconfig.json
      0         0  runtime-tests/bun/tsconfig.json  (unused)
      1         1  runtime-tests/fastly/tsconfig.json
      1         1  runtime-tests/node/tsconfig.json
      2         2  runtime-tests/workerd/tsconfig.json
Wrote 194 nodes, 522 edges to graph.json
```

| 指标 | 结果 |
|---|---|
| 节点 | 194 = `tsconfig.build.json` 的 188 + `perf-measures` 2 + `runtime-tests` 4 |
| 边 | 522 = 517 + 5 条跨配置边，都是 `runtime-tests/workerd/index.ts` 指向 `src/`（`hono.ts`、`hono-base.ts`、`context.ts`、`helper/adapter/index.ts`、`utils/color.ts`） |
| `src/` 子图 | 节点和 517 条边与只传 `tsconfig.build.json` 时逐字节一致 ✅ |
| `tsconfig.spec.json` | 包含全部 188 个 `src` 文件，但都已归 `tsconfig.build.json`（声明在前）；测试文件默认排除，所以它不拥有任何文件 |
| 耗时 / 峰值内存 | 约 1.5 s / 590 MB（要为 5 个拥有文件的配置各建一个 Project；单配置时 387 MB） |
| 确定性 | 两次运行输出逐字节相同 ✅ |

## 观察：留给聚类阶段的问题

这几点不是事实层的 bug，事实层的计数都准确。问题在于把这些计数直接用作聚类权重时可能会有偏差。

1. **汇总型 index 文件权重偏高**：`jsx/index.ts` 和 `jsx/dom/index.ts` 各从 hooks 导入 20 个函数再统一导出，权重 14.5 和 11.2，排进了前五。"汇总后再导出"和"实际使用"不是一回事，聚类时 hooks 可能会被拉向 index 文件。
2. **导入数和调用数的尺度不平衡**：公式里导入数是线性的，调用数取了 log。#1 的 17.76 里，导入贡献了 `14 + 0.5 = 14.5`，25 次调用只贡献了 `ln(26) ≈ 3.26`。一次导入很多符号的边会压过调用密集的边。可以考虑把导入数也取 log。
3. **枢纽文件**：`types.ts`（55 个依赖它的文件）和 `context.ts`（45 个）会把很多文件粘在一起，印证了原计划的 √入度 归一化。

## 复现

```bash
git clone --depth 1 https://github.com/honojs/hono.git ~/Projects/samples/hono
```

```bash
npm run analyze -- ~/Projects/samples/hono/tsconfig.build.json -o docs/validation/hono.graph.json
```

以目录为入口（合并所有配置）：

```bash
npm run analyze -- ~/Projects/samples/hono -o hono-all.graph.json
```

```bash
npx tsx scripts/inspect.ts ~/Projects/samples/hono/tsconfig.build.json docs/validation/hono.graph.json
```

Hono 的 main 分支会继续更新，换了 commit 以后数字可能会有出入。
