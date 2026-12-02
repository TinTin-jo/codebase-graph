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
2. **聚类**（已完成，见"第二阶段"）：把功能上联系紧密、或同属一个功能整体的文件抽象为团体（cluster）；只做一层，best effort。（原计划的递归 2–3 层、每层 5–9 个节点已放弃）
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
| 9 | 自动探测 tsconfig：沿 references 合并分析、节点记录归属配置、schema v2（issue #1） | ✅（PR #1 已合并） |

**事实层已完成。**

## 第二阶段：聚类（已完成，issue #3，分支 `3-clustering`，待合并）

**目标**：把功能上联系紧密、或同属一个功能整体的文件抽象为一个团体（cluster），作为查看器架构地图的第一层、LLM 命名的对象。

**范围（已定）**：
- **只做一层**：团体下直接是文件，不递归、不嵌套
- **best effort**：不要求所有文件都进团体；归不进的文件 `parent` 为 `null`
- **与事实层逻辑分离**：代码在 `src/cluster/`，只依赖 graph.json 的格式定义；两阶段唯一的接口是 JSON 文件；独立 CLI 子命令，不改变 `codemap analyze` 的行为与输出
- **输入**：事实层的 `graph.json`（schema v2）；**输出**：新的图 JSON，事实原样保留，增加团体（parent）节点，文件节点记录 `parent`
- 同样输入两次输出逐字节一致

### 进度

| # | 步骤 | 完成标准 | 状态 |
|---|---|---|---|
| 1 | 骨架：`types.ts`、`input.ts`、CLI 占位、依赖、模块边界测试 | 非法输入报清楚的错；边界测试、typecheck 通过 | ✅（69e40bd） |
| 2 | 端到端 fixture（轻量）：11 文件的手写输入图 + 期望输出 + 简短推导 `.md` + 独立核对脚本 `check.mjs` | 用户审阅通过 | ✅（69e40bd） |
| 3 | `weight.ts`、`partition.ts`、`select.ts` + 单测（给定划分绕过 Louvain，精确断言自身逻辑） | 见下"测试分工" | ✅（a5b7d98） |
| 4 | `index.ts` 组装、序列化、CLI 接通；筛选改为迭代 | fixture 逐字节一致；Hono 不变式 + 两次输出一致 | ✅（10d3b05） |
| 5 | Hono 验证：`scripts/print-clusters.ts`、`scripts/sweep-clusters.ts`、`docs/validation/hono-clusters.md` | 用户判断分组合理性，决定下一步调什么 | ✅（f0488aa） |
| 6 | 多种子取最优（选项 E）：`bestLouvain`、`modularity`、`restarts` 参数；核心团体保持现状（选项 A，C 实验不可行） | Hono 不重叠起始种子输出全部相同；测试、typecheck、`check.mjs` 通过 | ✅ |

**第二阶段已完成。** 下一阶段按全局顺序是架构地图 + 详情面板（查看器，尚未出方案）。

### 算法
1. **枢纽权重变换**（默认开，`hubNormalization`）：`w'(a,b) = w(a,b) / √(deg(a)·deg(b))`，deg = 邻居数；关闭时 `w' = w`。事实层的 `weight` 不改
2. **Louvain**：全部文件节点（含孤立）按 `compareIds` 插入，边按 (source, target) 插入；`resolution` γ = 1；`rng` = mulberry32(种子)
   - **多种子取最优**（`restarts` = 20）：种子 `seed`(42) … `seed+restarts−1` 各跑一次，取模块度最高的划分（模块度在 w' 上、按 γ，自算、固定累加顺序），相同取最早的种子。Hono 上 20 个不重叠起始种子全部收敛到同一划分（单种子时 6 种）
3. **best effort 筛选**（迭代到不动点）：
   - `share(v)` = v 连到同组当前成员的 w' 之和 ÷ v 全部连边的 w' 之和（孤立文件为 0）
   - 每轮按当前成员重算 share，`share(v) < minShare`(0.5) 的文件同时剔除（= 0.5 保留），重复到无人被剔除
   - 然后成员 < `minSize`(2) 的组解散（不影响其他组的 share）
   - 保证：输出中每个团体成员对**最终团体**的 share ≥ minShare
   - 为何迭代（第 4 步发现）：一次性筛选会留下"孤儿"——如 `middleware/trailing-slash/index.ts` 只连 `context.ts`，原始分组中 share = 1，`context.ts` 被剔除后它对剩余成员 share 仅 0.23 却仍挂在团体下
4. **团体 ID**：`c1`、`c2`……，按成员数降序，平局按最小成员 ID（`compareIds`）
- 不设团体大小上限：Hono 的 45 文件核心团体保持原样（用户决定 A）。试过在大团体内部再分（选项 C），核心成员在迭代筛选中连锁剔除至 0，不可行
- index 汇总再导出权重偏高、导入数是否取 log：Hono 上未见由此导致的错分，暂不处理

### 输出格式
```jsonc
{
  "schemaVersion": 2, "root": "...", "tsconfig": "...", "params": { ... },   // 事实层原样保留
  "clusterSchemaVersion": 1,
  "clusterParams": { "seed": 42, "restarts": 20, "resolution": 1, "hubNormalization": true, "minShare": 0.5, "minSize": 2 },
  "nodes": [
    { "kind": "cluster", "id": "c1", "size": 45, "loc": 8133 },                       // 团体在前，按编号
    { "kind": "file", "id": "src/hono.ts", "dir": "src", "depth": 1, "loc": 30, "tsconfig": "tsconfig.build.json", "parent": "c1" }
  ],                                                                                   // 文件在后，按 compareIds；未归入为 null
  "edges": [ ...原样 ]
}
```
- `size` = 成员数，`loc` = 成员 loc 之和
- 团体之间的聚合边不写进输出（可由 `edges` + `parent` 推出），留给查看器 / LLM 阶段

### 模块结构与边界
```
src/cluster/
  types.ts      # ClusteredGraph、ClusterNode、ClusteredFileNode、ClusterParams、DEFAULT_CLUSTER_PARAMS、WeightedEdge、compareIds（自带一份）
  input.ts      # readGraph(json: unknown): Graph（校验 schema v2）、loadGraphFile(file)
  weight.ts     # normalizeHubs(edges): WeightedEdge[]
  partition.ts  # runLouvain(nodeIds, edges, {resolution, seed}): string[][]（封装 graphology；内部排序，返回规范化分组）
                #   bestLouvain(nodeIds, edges, {resolution, seed, restarts})、modularity(groups, edges, resolution)
  select.ts     # shares(groups, edges)、selectClusters(groups, edges, {minShare, minSize}): string[][]（已按编号顺序）
  index.ts      # clusterGraph(graph, overrides?): ClusteredGraph（合并并校验参数 → 权重 → Louvain → 筛选 → 固定字段顺序组装）、serializeClustered
```
- `src/cluster/**` 只能 import：目录内文件、`../types.ts`（仅 `import type`）、`graphology*`、`node:*`；事实层文件不 import `cluster/`（`cli.ts` 除外）。由 `test/cluster/boundary.test.ts` 扫描 import 强制执行
- CLI：`codemap cluster <graph.json> [-o clusters.json] [--seed 42] [--restarts 20] [--resolution 1] [--no-hub-normalization]`
- 测试放 `test/cluster/*.test.ts`，fixture 放 `test/fixtures/cluster/`

### 测试分工（轻量）
- 聚类效果主要取决于图与权重、γ、筛选规则；Louvain 本身的正确性归库负责，不手算其划分
- **单测（第 3 步）**精确断言自身逻辑：`normalizeHubs` 手算值；`selectClusters` 给定划分 → 占比 = 0.5 保留、< 0.5 剔除、迭代连锁剔除与稳定核心、minSize 解散、孤立文件、编号平局；`runLouvain` 同种子同结果、明显两团的图分对
- **端到端 fixture `basic`（第 2 步）**：结构一眼可辨（auth 4 / db 3 / log 2 + 枢纽 `src/types.ts` + 孤立 `src/util/slug.ts`），只验证流水线串通、输出格式、逐字节确定；`check.mjs` 不 import 项目代码，独立算 w'、占比、候选划分的模块度并校验期望（`node test/fixtures/cluster/check.mjs`）
- **端到端（第 4 步，`test/cluster/cluster.test.ts`）**：basic 逐字节一致；basic 与 Hono 事实保留、输入不被修改；Hono 两次输出一致；不变式（编号连续、size 不升、size/loc 与成员一致、每个成员对最终团体 share ≥ minShare）在默认与 `hubNormalization:false` / `resolution:2` / `seed:7` 下都成立；非法参数报错

### 聚类 Hono 验证结果（默认参数，输入 `docs/validation/hono.graph.json`）
完整报告：`docs/validation/hono-clusters.md`；产出 `hono.clusters.json`、`hono-clusters.txt`
- 检查脚本：`npx tsx scripts/print-clusters.ts <clusters.json>`（目录构成、内聚度、成员最终占比、未归入原因）；`npx tsx scripts/sweep-clusters.ts <graph.json>`（枢纽变换 × γ 网格；起始种子 1、101、…、1901 的稳定性，restarts 1 与 20 对照；一致度用 ARI）
- 22 团体覆盖 182/188（97%）；约 0.4 s；两次输出逐字节一致；除 c1 外内聚度 75%–98%，多数团体对得上功能整体（JSX 29、服务端运行时适配 20、JWT 工具 / JWT 中间件、client、内容协商、reg-exp-router、各平台 adapter 等）
- 未归入 6 个：`context.ts`、`utils/mime.ts`、`utils/http-status.ts`（共享）、`utils/filepath.ts`（孤立）、`middleware/trailing-slash`（只连 context）、`middleware/basic-auth`（55% 连 c1，但 Louvain 分在 JWT 组）
- 枢纽变换明显有用：关掉后 γ 低时核心膨胀到 53/88，γ ≥ 1.5 时覆盖率塌到 123
- 种子稳定性：单种子时 20 个不重叠起始种子得到 6 种输出（最常见 7/20）；restarts 20 后全部相同，且与种子 42 的默认输出一致
- 主要问题：c1 有 45 个文件 = 框架核心 + 4 个路由器 + 约 15 个只依赖核心的单文件中间件（图里没有"兄弟"信号）
- 决定：A 保持现状（B γ=1.5 覆盖降到 89% 且核心文件出团体；C 大团体内部再分实验不可行；D 违背目录原则）；E 多种子取最优已实施；F 剔除后改投、index 再导出、导入数取 log 暂不做

> 历史：分支 `feat/hierarchical-clustering`（`5f005af`、`a1aeafa`）按旧的"多层递归、全部文件归入"设计做过骨架与 fixture，已弃用；schema 校验与模块边界测试从那里复用。

### 事实层 Hono 验证结果（Hono commit `552ea02`，`tsconfig.build.json`）
完整报告与产出：`docs/validation/hono.md`、`hono.graph.json`、`hono.inspect.txt`；检查脚本 `scripts/inspect.ts`（`npx tsx scripts/inspect.ts <tsconfig> <graph.json>`）
- 188 节点 / 517 边；约 1.2 s、峰值内存 387 MB；两次输出逐字节一致
- 相对 import 未解析 0 条；具名导入 1039 个全部解析到声明文件
- 人工抽查一致：`utils/jwt/jwt.ts → types.ts` = i14 t1 c25；`client/client.ts → utils.ts` = i6 c9；`utils/filepath.ts` 孤立属实（仅被自己的测试引用）
- 权重分布：中位数 0.94，p95 4.1，最大 17.8；186 条边（36%）只有 type 导入
- 发现并修复：solution 风格 tsconfig（`files: []` + `references`）会静默输出空图 → 先改为报错（75e9d89），后在第 9 步改为自动跟随 references
- 第 9 步后以目录为入口（`codemap analyze ~/Projects/samples/hono`）：194 节点 / 522 边（build 188 + perf-measures 2 + runtime-tests 4；多出的 5 条边来自 `runtime-tests/workerd/index.ts → src/*`）；`src/` 子图与单配置结果逐字节一致；约 1.5 s、峰值内存 590 MB（建 5 个 Project）

### 留给聚类阶段的问题（验证中观察到，暂不改事实层；第二阶段处理结果见各条末尾）
1. **汇总型 index 文件权重偏高**：`jsx/index.ts`、`jsx/dom/index.ts` 各导入 20 个 hooks 再导出，与 hooks 的边权重 14.5 / 11.2，排进前五。"汇总再导出"≠"使用"，可能把 hooks 拉向 index → 聚类中未见负面影响（jsx 相关文件本就同团），暂不处理
2. **导入数线性、调用数取 log，尺度不平衡**：最高边 `jwt ↔ types` 17.8 中导入贡献 14.5；大批量具名导入会压过其他边。可考虑导入数也取 log → 聚类中未见明显错分，暂不处理
3. **枢纽文件**：`types.ts` 被 55 个文件依赖、`context.ts` 45 个，印证原计划的 √indegree 归一化 → 已在聚类层用 √(deg·deg) 枢纽降权解决（`hubNormalization`）

## 事实层规格

**输入**：一个可编译的 TypeScript 项目（tsconfig 路径或项目目录）
**输出**：`graph.json`，每个文件是一个 node，有关联的文件之间有 edge。

### 范围
- 入口：tsconfig 文件或目录（目录取 `<dir>/tsconfig.json`）；root = 入口 tsconfig 所在目录
- 从入口出发按声明顺序深度优先跟随 `references`（`ts.getParsedCommandLineOfConfigFile`，`extends`/`${configDir}` 自动生效；已访问去重；引用不存在则警告跳过）
- 归属：一个文件被多个配置包含时，归第一个包含它的配置（与 tsserver 一致）；每个拥有文件的配置建一个 ts-morph `Project`，文件从其归属配置的 Project 中取，按该配置的选项解析（`paths` 等）；所有文件合并成一张图
- 探测表（每个配置的 owned / included 文件数，未用标 unused）打印到 stderr
- 只包含 root 下项目自身 `.ts/.tsx`；排除 `node_modules`、`.d.ts`（含 lib）；测试文件（`*.test|spec.ts(x)`、`__tests__/`）默认排除，`--include-tests` 可包含
- 合并后一个文件都没有时报错（不输出空图），列出搜索过的配置及各自文件数
- 已知局限：不被 `references` 引用的嵌套 tsconfig 不会被发现（如无根配置的 monorepo）；monorepo 跨包导入若解析到未构建的 `dist/*.d.ts`，边会丢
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
  "schemaVersion": 2,
  "root": "/abs/path/to/project",
  "tsconfig": "tsconfig.json",          // 入口配置，相对 root
  "params": { "alpha": 1, "beta": 1, "lambda": 0.3, "tau": 2, "typeImportFactor": 0.5 },
  "nodes": [
    { "id": "src/auth/session.ts", "dir": "src/auth", "depth": 2, "loc": 210, "tsconfig": "tsconfig.app.json" }  // tsconfig：归属配置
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
- 节点 `tsconfig` 记录归属配置，为后续聚类（配置边界≈包边界）、排查漏边、Diff、增量分析保留可追溯性；配置列表可由节点汇总，顶层不重复存
- 节点、边按 ID 排序，同样输入两次输出逐字节一致；序列化统一走 `serializeGraph`（2 空格缩进 + 结尾换行）

## 技术栈与结构
- Node ≥ 20，ESM（`"type": "module"`），源码 import 写 `.ts` 扩展名（`allowImportingTsExtensions`），用 tsx 运行、不编译
- 依赖：`ts-morph`、`commander`、`graphology`、`graphology-communities-louvain`；开发：`typescript`、`tsx`、`vitest`、`@types/node`、`graphology-types`
- 注意：`typescript` 装的是 7.x（原生编译器），只用于给本项目做 typecheck；ts-morph 分析目标项目用的是它自带的 TS 6.0
```
src/
  cli.ts        # codemap analyze <path> [-o graph.json] [--include-tests]；探测表打到 stderr
                #   codemap cluster <graph.json> ...（第二阶段，见上）
  build.ts      # buildGraph（= loadProject + assembleGraph）、serializeGraph
  discover.ts   # resolveEntry、discoverConfigs（跟随 references、归属、按路径筛选）
  load.ts       # loadProject（每个拥有文件的配置建一个 Project）、fileId、compareIds
  resolve.ts    # FileIndex（symbol/模块路径 → 节点 ID）、addCount
  imports.ts    # (a)
  calls.ts      # (b)
  distance.ts   # (c)
  weight.ts     # edgeWeight、reweight、roundWeight
  types.ts      # graph.json 类型、DEFAULT_PARAMS、PairCounts
  cluster/      # 第二阶段，只依赖 graph.json 格式（见"模块结构与边界"）
test/
  fixtures/mini/               # 10 个分析文件 + jsx.d.ts + format.test.ts（应被排除）
  fixtures/mini.expected.json  # 手写期望；root 用占位符 "<root>"
  fixtures/mini.expected.md    # 期望值逐条推导
  fixtures/multi/              # Vite 形状：入口 → app / node / spec；测归属、跨配置边、按配置解析 paths
  fixtures/multi.expected.json # 手写期望
  fixtures/solution/           # references 指向 root 外（→ ../mini），测空文件集报错
  helpers.ts                   # 从期望图推出有向计数、flatten
  *.test.ts                    # load/distance/weight/imports/calls 单测 + graph 逐字节快照
  cluster/*.test.ts            # 第二阶段：input 校验、模块边界、weight / partition / select 单测、端到端（cluster.test.ts）
  fixtures/cluster/            # 第二阶段端到端 fixture：basic 输入 / 期望 / 推导 + 独立核对脚本 check.mjs
vitest.config.ts               # 只跑 test/*.test.ts 与 test/cluster/*.test.ts（fixture 里的 test 文件是分析输入）
```
- 脚本：`npm run analyze -- <tsconfig 或目录>`、`npm run cluster -- <graph.json>`、`npm test`、`npm run typecheck`
- 检查脚本（`scripts/`，开发工具，不写单测）：`inspect.ts`（事实图）、`print-clusters.ts`、`sweep-clusters.ts`（聚类）

## 测试策略
- fixture 刻意覆盖：barrel 再导出、`import type`、动态 import、类方法调用、JSX 组件、循环导入、tsconfig `paths` 别名
- multi fixture 覆盖：入口不拥有文件、配置重叠时第一个优先、测试文件归 spec、跨配置的边、仅 app 配置有的 `paths` 别名、根目录节点
- 期望值手算，权重用独立脚本计算，不调用项目代码；整图测试要求与 `mini.expected.json` 逐字节一致
- fixture 覆盖不到的写法（`import = require`、副作用导入、可选链调用、成员 JSX、接口调用等）用 ts-morph 内存文件系统小项目补测
- 改动计数口径时，同步更新 `mini.expected.json` 和 `mini.expected.md`

## 真实验证仓库
Hono：已克隆在 `~/Projects/samples/hono`（`git clone --depth 1 https://github.com/honojs/hono.git`）。根目录 `tsconfig.json` 是 solution 风格：传目录会合并全部配置（194 节点）；只要 `src/` 时传 `tsconfig.build.json`（188 节点）。Hono 依赖未安装，不影响项目内的边。
