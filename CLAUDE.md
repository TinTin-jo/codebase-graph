# codebase-graph

## 项目目标
帮助人类快速理解一个代码库。背景：Coding Agent 写代码的速度已经超过人理解系统的速度，"理解"成了新瓶颈。
- 现有方案的问题：Google Code Wiki 生成文件级文档，仍需大量阅读；Graphify 生成的图只适合 Agent，人看不懂。
- 本项目思路：**算法负责"什么是真的"（准确、可复现），AI 负责"怎么讲清楚"（命名、总结、解释）。**
- 定位：作品集项目。只支持 **TypeScript**。面向人的说明见 `README.md`。

## 协作约定
- **每一步实施前先给出具体方案（文件、签名、完成标准），等用户明确同意再动手。**
- **git 写操作（add / commit / push / rebase）由用户手动执行**；完成一步后列出命令给用户。只读的 `git status/log` 可以用。
- 计数口径从简，遇到没定的口径先提出建议、请用户拍板。

## 整体架构与计划
1. **事实层**：ts-morph 解析 → 文件级加权图 → `graph.json`（核心已完成，见下）
2. 分层聚类：Louvain（graphology-communities-louvain），递归 2–3 层，每层 5–9 个节点
3. LLM 标注：自底向上为聚类命名/总结/解释边；只能引用已有 ID，输出需校验；按内容哈希缓存
4. 查看器：React + React Flow + ELK.js（嵌套节点布局），架构地图逐层展开、详情面板、流程视图、Diff 视图
5. 输出格式原则：facts（算法、确定性）与 annotations（LLM）分开存放

全局实现顺序：1. 事实图 → 2. JSON 输出 → 3. 架构地图 + 详情面板 → 4. LLM 标注 → 5. Diff 视图 → 6. 流程视图

## 当前进度：事实层

| # | 步骤 | 状态 |
|---|---|---|
| 1 | 工程骨架 | ✅ |
| 2 | fixture + 手写期望 graph.json | ✅ |
| 3 | `load.ts` 加载与筛选 | ✅ |
| 4 | `distance.ts`、`weight.ts` | ✅ |
| 5 | `imports.ts`（+ `resolve.ts`） | ✅ |
| 6 | `calls.ts` | ✅ |
| 7 | `build.ts` 组装、确定性输出、`reweight`、整图快照测试 | ✅ |
| 8 | Hono 真实验证 + 修复 solution tsconfig 静默空图 | ✅ |

**事实层已完成。下一阶段：分层聚类（尚未出方案）。**

### Hono 验证结果（Hono commit `552ea02`，`tsconfig.build.json`）
完整报告与产出：`docs/validation/hono.md`、`hono.graph.json`、`hono.inspect.txt`；检查脚本 `scripts/inspect.ts`（`npx tsx scripts/inspect.ts <tsconfig> <graph.json>`）
- 188 节点 / 517 边；约 1.2 s、峰值内存 387 MB；两次输出逐字节一致
- 相对 import 未解析 0 条；具名导入 1039 个全部解析到声明文件
- 人工抽查一致：`utils/jwt/jwt.ts → types.ts` = i14 t1 c25；`client/client.ts → utils.ts` = i6 c9；`utils/filepath.ts` 孤立属实（仅被自己的测试引用）
- 权重分布：中位数 0.94，p95 4.1，最大 17.8；186 条边（36%）只有 type 导入
- 发现并修复：solution 风格 tsconfig（`files: []` + `references`）会静默输出空图 → 现在报错并列出 references

### 留给聚类阶段的问题（验证中观察到，暂不改事实层）
1. **汇总型 index 文件权重偏高**：`jsx/index.ts`、`jsx/dom/index.ts` 各导入 20 个 hooks 再导出，与 hooks 的边权重 14.5 / 11.2，排进前五。"汇总再导出"≠"使用"，可能把 hooks 拉向 index
2. **导入数线性、调用数取 log，尺度不平衡**：最高边 `jwt ↔ types` 17.8 中导入贡献 14.5；大批量具名导入会压过其他边。可考虑导入数也取 log
3. **枢纽文件**：`types.ts` 被 55 个文件依赖、`context.ts` 45 个，印证原计划的 √indegree 归一化

## 事实层规格

**输入**：一个可编译的 TypeScript 项目（tsconfig 路径）
**输出**：`graph.json`，每个文件是一个 node，有关联的文件之间有 edge。

### 范围
- 用 ts-morph 以项目 tsconfig 建 `Project`；root = tsconfig 所在目录
- 只包含 root 下项目自身 `.ts/.tsx`；排除 `node_modules`、`.d.ts`（含 lib）；测试文件（`*.test|spec.ts(x)`、`__tests__/`）默认排除，`--include-tests` 可包含
- 筛选后一个文件都没有时报错（不输出空图）；solution 风格 tsconfig 会列出其 references 让用户改传，不自动跟随
- 节点 ID = 相对 root 的 POSIX 路径；`dir` 为其父目录（root 下为 `""`，depth 0）；`loc` = 非空行数
- ID 比较一律用 `compareIds`（按 code unit，不用 localeCompare）

### 计数口径（已定）
**(a) import**，单位：导入符号数
- 具名/默认导入、`export { x } from`：每个符号计 1，经 checker 取 symbol → `getAliasedSymbol()` → 首个声明所在文件（穿透 barrel）
- 无具名符号的形式计 1，算到模块文件本身：副作用 `import "./x"`、动态 `import("./x")`（字符串字面量）、`export *` / `export * as ns`、`import * as ns`、`import x = require()`
- 模块路径用 `ts.resolveModuleName` 解析（不用模块 symbol——脚本文件没有模块 symbol 会漏边）
- `type` 修饰（`import type`、`{ type X }`、`export type`）计入 `typeImports`，纯按语法判断
- barrel 自身的 `export ... from` 当普通导入计
- 丢弃：解析失败、目标不在节点集合内、指向自身

**(b) 调用**，单位：静态调用点
- `CallExpression`、`NewExpression`、`JsxOpeningElement`、`JsxSelfClosingElement`；`a.b()` / `<A.B>` 取最后的名字解析
- symbol → 解 alias → 首个声明所在文件；同文件丢弃；`import()` 跳过（已在 imports 计）
- 已知局限：接口调用只解析到接口定义；作为参数传递的函数不计；`typeof import()` 与 `import(变量)` 不计

**(c) 目录距离**：`d(a,b) = depth(dirA) + depth(dirB) − 2·depth(LCA)`，按路径段比较；同目录 0，兄弟 2

### 权重公式
```
w(a,b) = (α·I_ab + β·ln(1 + C_ab)) · P(d_ab)
P(d)   = λ + (1−λ)·e^(−d/τ)
```
- I_ab：双向导入符号数，type import 按 0.5 计；C_ab：双向调用点总数
- 默认 α=1, β=1, λ=0.3, τ=2, typeImportFactor=0.5
- **目录距离只作为已有边的乘数，不单独创造边**；下限 λ 保证跨模块真实依赖不被抹掉
- 输出 weight 保留 4 位小数（`roundWeight`）；`reweight(graph, params)` 只用原始字段重算
- 已知问题（留到聚类阶段）：utils/types 这类枢纽文件会把所有东西粘在一起，届时按入度归一化（如除以 √indegree）

### graph.json 格式
```jsonc
{
  "schemaVersion": 1,
  "root": "/abs/path/to/project",
  "tsconfig": "tsconfig.json",          // 相对 root
  "params": { "alpha": 1, "beta": 1, "lambda": 0.3, "tau": 2, "typeImportFactor": 0.5 },
  "nodes": [
    { "id": "src/auth/session.ts", "dir": "src/auth", "depth": 2, "loc": 210 }
  ],
  "edges": [
    {
      "source": "src/auth/session.ts",   // 无向边：source < target（字典序）
      "target": "src/db/client.ts",
      "forward":  { "imports": 2, "typeImports": 1, "calls": 7 },  // source → target
      "backward": { "imports": 0, "typeImports": 0, "calls": 0 },  // target → source
      "dirDistance": 3,
      "weight": 1.84
    }
  ]
}
```
- 保留有向原始计数；`weight` 是无向合并值，供聚类使用
- 节点、边按 ID 排序，同样输入两次输出逐字节一致；序列化统一走 `serializeGraph`（2 空格缩进 + 结尾换行）

## 技术栈与结构
- Node ≥ 20，ESM（`"type": "module"`），源码 import 写 `.ts` 扩展名（`allowImportingTsExtensions`），用 tsx 运行、不编译
- 依赖：`ts-morph`、`commander`；开发：`typescript`、`tsx`、`vitest`、`@types/node`
- 注意：`typescript` 装的是 7.x（原生编译器），只用于给本项目做 typecheck；ts-morph 分析目标项目用的是它自带的 TS 6.0
```
src/
  cli.ts        # codemap analyze <tsconfig> [-o graph.json] [--include-tests]
  build.ts      # buildGraph、serializeGraph：节点、合并计数、无向边、排序
  load.ts       # loadProject、fileId、compareIds
  resolve.ts    # FileIndex（symbol/模块路径 → 节点 ID）、addCount
  imports.ts    # (a)
  calls.ts      # (b)
  distance.ts   # (c)
  weight.ts     # edgeWeight、reweight、roundWeight
  types.ts      # graph.json 类型、DEFAULT_PARAMS、PairCounts
test/
  fixtures/mini/               # 10 个分析文件 + jsx.d.ts + format.test.ts（应被排除）
  fixtures/mini.expected.json  # 手写期望；root 用占位符 "<root>"
  fixtures/mini.expected.md    # 期望值逐条推导
  fixtures/solution/           # solution 风格 tsconfig（files: [] + references → mini），测报错
  helpers.ts                   # 从期望图推出有向计数、flatten
  *.test.ts                    # load/distance/weight/imports/calls 单测 + graph 逐字节快照
vitest.config.ts               # 只跑 test/*.test.ts（fixture 里的 test 文件是分析输入）
```
- 脚本：`npm run analyze -- <tsconfig>`、`npm test`、`npm run typecheck`

## 测试策略
- fixture 刻意覆盖：barrel 再导出、`import type`、动态 import、类方法调用、JSX 组件、循环导入、tsconfig `paths` 别名
- 期望值手算，权重用独立脚本计算，不调用项目代码；整图测试要求与 `mini.expected.json` 逐字节一致
- fixture 覆盖不到的写法（`import = require`、副作用导入、可选链调用、成员 JSX、接口调用等）用 ts-morph 内存文件系统小项目补测
- 改动计数口径时，同步更新 `mini.expected.json` 和 `mini.expected.md`

## 真实验证仓库
Hono：已克隆在 `~/Projects/samples/hono`（`git clone --depth 1 https://github.com/honojs/hono.git`）。根目录 `tsconfig.json` 是 solution 风格，分析时传 `tsconfig.build.json`（覆盖 `src/` 全部非测试源码）。Hono 依赖未安装，不影响项目内的边。
