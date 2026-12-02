# codebase-graph

> 帮人快速看懂一个 TypeScript 代码库：算法负责"什么是真的"，AI 负责"怎么讲清楚"。

## 为什么做这个

Coding Agent 写代码的速度已经超过了人理解系统的速度，**"理解"成了新的瓶颈**。

现有方案各有短板：

- **Google Code Wiki** 一类工具按文件生成文档，人仍然要读大量文字才能拼出全貌。
- **Graphify** 一类工具生成的知识图谱适合 Agent 消费，人直接看却看不懂。

codebase-graph 的思路是把"事实"和"解释"分开：

| 层 | 负责 | 特点 |
|---|---|---|
| 算法 | 文件之间到底有什么关系、关系有多强、怎么分组 | 准确、确定、可复现 |
| LLM | 给分组起名、写总结、解释为什么这些文件放在一起 | 只能引用算法给出的 ID，输出要校验 |

两类输出分开存放：facts 由算法生成，annotations 由 LLM 生成。

## 架构

```
TypeScript 项目
    │  ts-morph 解析
    ▼
① 事实层     文件级加权依赖图 → graph.json
    │  枢纽降权 + Louvain + best effort 筛选
    ▼
② 聚类       单层团体，归不进的文件留在团体外 → clusters.json
    │
    ▼
③ LLM 标注   命名 / 总结 / 解释边，按内容哈希缓存
    │
    ▼
④ 查看器     React + React Flow + ELK.js：架构地图逐层展开、详情面板、流程视图、Diff 视图   ← 下一阶段
```

## 进度

| 阶段 | 状态 |
|---|---|
| ① 事实层：解析 → `graph.json` | ✅ 完成，已在 Hono 上验证 |
| ② 聚类：`graph.json` → `clusters.json` | ✅ 完成，已在 Hono 上验证 |
| ③ 架构地图 + 详情面板 | ⏳ 未开始 |
| ④ LLM 标注 | ⏳ 未开始 |
| ⑤ Diff 视图 | ⏳ 未开始 |
| ⑥ 流程视图 | ⏳ 未开始 |

## 快速开始

需要 Node ≥ 20。

```bash
npm install
```

```bash
npm run analyze -- path/to/your-project -o graph.json
```

参数可以是项目目录（取其中的 `tsconfig.json`），也可以是某个具体的 tsconfig。

可选参数 `--include-tests`：把测试文件（`*.test.ts(x)`、`*.spec.ts(x)`、`__tests__/`）也算进图里，默认排除。

**不用自己找"正确的" tsconfig**：工具会沿 `references` 找出入口能到达的所有配置（例如 Vite 模板的 `tsconfig.app.json` / `tsconfig.node.json`），各自算出包含的文件，合并成一张图。一个文件被多个配置包含时，归 `references` 中排在最前的那个，并用该配置的编译选项（如 `paths` 别名）解析。找到了哪些配置、每个配置分到多少文件，会打印到 stderr：

```
$ npm run analyze -- ~/Projects/samples/hono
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

只想分析其中一部分时，直接传那个 tsconfig（例如 Hono 的 `tsconfig.build.json` 只含 `src/`）。

然后把文件聚成团体：

```bash
npm run cluster -- graph.json -o clusters.json
```

可选参数：`--resolution <r>`（默认 1，越大团体越多越小）、`--seed <n>`（默认 42）、`--restarts <n>`（默认 20，Louvain 跑几次取最优）、`--no-hub-normalization`（不给枢纽文件降权）。

## 在真实项目上的表现

以 [Hono](https://github.com/honojs/hono)（`src/` 下 188 个非测试源文件）为例：

- 传 `tsconfig.build.json`：约 1.2 秒生成 188 个节点、517 条边，两次运行输出逐字节一致。
- 直接传仓库目录：自动合并 5 个有文件的配置，得到 194 个节点、522 条边；其中 `src/` 部分与上面逐字节一致，多出的是 `runtime-tests/`、`perf-measures/` 下的文件和它们指向 `src/` 的边。
- 项目内相对 import 解析失败 0 条；1039 个具名导入全部追到了真正的声明文件（穿透 barrel）。
- 抽查与源码一致：`utils/jwt/jwt.ts → types.ts` 导入 14 个类 + 1 个类型、25 处 `new`；唯一的孤立节点 `utils/filepath.ts` 确实只被它自己的测试引用。

完整报告（权重最高的边、枢纽文件、抽查明细、生成的 graph.json）见 [docs/validation/hono.md](docs/validation/hono.md)。

聚类（默认参数）：约 0.4 秒得到 22 个团体，覆盖 182 / 188 个文件，两次输出逐字节一致。大多数团体对得上一个功能整体：JSX 渲染（29）、服务端运行时适配（20）、JWT 工具与 JWT 中间件、RPC 客户端、内容协商、正则路由器、各平台 adapter 各一团等。留在团体外的是 `context.ts`、`utils/mime.ts` 这类被各处共用的文件。换 20 组互不重叠的种子，输出完全相同。最明显的问题是一个 45 个文件的核心团体：框架核心、四个路由器，再加上一批只依赖核心的单文件中间件。完整报告（逐个团体的判断、参数对比、种子稳定性、考虑过的改进与结论）见 [docs/validation/hono-clusters.md](docs/validation/hono-clusters.md)。

## 事实层：图是怎么算出来的

**节点**：项目自身的每个 `.ts` / `.tsx` 文件；ID 是相对入口 tsconfig 所在目录的 POSIX 路径，并记录它归属的配置。`node_modules`、`.d.ts`、测试文件不算。

**边**由三类信号决定：

1. **import 关系**：按导入的符号数计数。`import type` 按 0.5 计（弱耦合）。经过 barrel 文件（`index.ts` 再导出）时，会一路追到真正声明该符号的文件，而不是停在 `index.ts`。
2. **函数调用**：统计跨文件的静态调用点，包括普通调用、`new`、以及 **JSX 组件**（否则 React 项目的组件关系会全部丢失）。
3. **目录距离**：`d = depth(A) + depth(B) − 2·depth(公共祖先)`，同目录为 0，兄弟目录为 2。

**权重公式**：

```
w(a,b) = (α·I + β·ln(1 + C)) · (λ + (1−λ)·e^(−d/τ))
```

- `I`：双向导入符号数（type 导入 × 0.5）；`C`：双向调用点数，用 log 抑制长尾。
- 默认 `α=1, β=1, λ=0.3, τ=2`。
- 目录距离**只作为已有边的乘数**，不会单独创造边：既避免稠密图，也避免目录结构压过真实依赖；下限 λ 保证跨模块的真实依赖不会被抹掉。

完整的计数口径和一个逐条推导的例子见 [test/fixtures/mini.expected.md](test/fixtures/mini.expected.md)。

### graph.json

```jsonc
{
  "schemaVersion": 2,
  "root": "/abs/path/to/project",
  "tsconfig": "tsconfig.json",             // 入口配置
  "params": { "alpha": 1, "beta": 1, "lambda": 0.3, "tau": 2, "typeImportFactor": 0.5 },
  "nodes": [
    { "id": "src/models/user.ts", "dir": "src/models", "depth": 2, "loc": 6, "tsconfig": "tsconfig.json" }  // 归属配置
  ],
  "edges": [
    {
      "source": "src/models/user.ts",          // 无向边，source < target
      "target": "src/services/userService.ts",
      "forward":  { "imports": 0, "typeImports": 0, "calls": 0 },  // source → target
      "backward": { "imports": 1, "typeImports": 0, "calls": 2 },  // target → source
      "dirDistance": 2,
      "weight": 1.17
    }
  ]
}
```

- 保留双向的原始计数；`weight` 是合并后的无向值，供聚类使用，保留 4 位小数。
- 节点和边都按 ID 排序，同样的输入两次输出**逐字节一致**。
- `weight` 只由原始计数和 `params` 算出，调参不需要重新解析代码（`reweight()`）。
- 节点上的 `tsconfig` 记录这个文件是按哪个配置分析的，方便追溯；配置列表可以从节点汇总出来。

### 已知局限

- 通过接口调用时只能解析到接口定义所在文件，而不是实现。
- 把函数当作参数传递（如 `arr.map(fn)`）不计为调用。
- 类型位置的 `typeof import("./x")` 和非字面量的 `import(变量)` 不计入。
- 只沿 `references` 发现配置：没被引用的嵌套 tsconfig（例如没有根配置的 monorepo）找不到，需要分别传入。
- monorepo 里跨包的导入如果解析到未构建的 `dist/*.d.ts`，这条边会丢。
- 只支持 `.ts` / `.tsx`。
- 枢纽文件（Hono 的 `types.ts` 被 55 个文件依赖）会把很多文件粘在一起：在聚类层做降权处理，事实层的 `weight` 不变。
- 导入数是线性计入、调用数取 log，一次导入很多符号的边（如汇总再导出的 `index.ts`）权重偏高。在 Hono 上没有看到由此导致的错分，暂不处理。

## 聚类：文件怎么分组

输入是事实层的 `graph.json`，输出 `clusters.json`。只做一层：团体下直接是文件；best effort：归不进任何团体的文件不硬塞。聚类代码在 `src/cluster/`，只依赖 graph.json 的格式，和事实层的解析代码互不 import。

1. **枢纽降权**：`w' = w / √(deg(a)·deg(b))`，`deg` 是邻居数。被几十个文件依赖的 `types.ts` 这类文件，每条边的权重都会被压低。
2. **Louvain**：节点和边按 ID 排序插入，用种子 seed … seed+19 各跑一次，取模块度最高的划分，所以结果确定，也不受单个种子的偶然性影响。
3. **best effort 筛选**：`占比 = 连到同团体成员的 w' ÷ 全部 w'`。每轮剔除占比 < 0.5 的文件，再按剩下的成员重算，直到没有变化；最后解散人数 < 2 的团体。所以输出里每个成员都至少有一半的连接落在自己的团体内。
4. **编号**：`c1`、`c2`……，按成员数从大到小排。

```jsonc
{
  "schemaVersion": 2, "root": "...", "tsconfig": "...", "params": { ... },   // 事实层字段原样保留
  "clusterSchemaVersion": 1,
  "clusterParams": { "seed": 42, "restarts": 20, "resolution": 1, "hubNormalization": true, "minShare": 0.5, "minSize": 2 },
  "nodes": [
    { "kind": "cluster", "id": "c1", "size": 4, "loc": 166 },                 // 团体在前
    { "kind": "file", "id": "src/auth/login.ts", "dir": "src/auth", "depth": 2, "loc": 48,
      "tsconfig": "tsconfig.json", "parent": "c1" }                          // 文件在后；不进团体的为 null
  ],
  "edges": [ ... ]                                                            // 与 graph.json 相同
}
```

一个逐条推导的小例子见 [test/fixtures/cluster/basic.expected.md](test/fixtures/cluster/basic.expected.md)。

**已知局限**

- 只依赖核心类型、彼此没有 import 的单文件模块（如 Hono 的各个单文件中间件）会被吸进核心团体：图里没有"它们是兄弟"的信号。
- 围着几个枢纽的星形核心区域没法再拆：在 Hono 的核心团体内部再分，成员会在筛选中连锁剔除，最后一个不剩，所以核心团体保持原样。
- 被剔除的文件不会改投其他团体。

## 项目结构

```
src/
  cli.ts        命令行：codemap analyze <目录或 tsconfig> [-o graph.json] [--include-tests]
                       codemap cluster <graph.json> [-o clusters.json] [--resolution] [--seed] [--restarts] [--no-hub-normalization]
  build.ts      组装：节点、合并计数、无向边、排序、序列化
  discover.ts   沿 references 发现配置、决定每个文件的归属
  load.ts       按配置加载项目、文件 ID
  resolve.ts    symbol / 模块路径 → 文件 ID（imports 与 calls 共用）
  imports.ts    信号 (a)：import 关系
  calls.ts      信号 (b)：调用关系
  distance.ts   信号 (c)：目录距离
  weight.ts     权重公式、reweight
  types.ts      graph.json 类型与默认参数
  cluster/      第二阶段：input（校验 graph.json）、weight（枢纽降权）、partition（Louvain）、
                select（best effort 筛选）、index（组装与序列化）；partition 含多种子取最优
scripts/
  inspect.ts         事实图检查（真实仓库验证用）
  print-clusters.ts  单份聚类结果报告：目录构成、内聚度、成员占比、未归入原因
  sweep-clusters.ts  参数网格对比 + 种子稳定性
test/
  fixtures/mini/              约 10 个文件的 fixture，刻意覆盖 barrel、import type、
                              动态 import、类方法、JSX、循环导入、paths 别名
  fixtures/mini.expected.json 手写的期望输出
  fixtures/mini.expected.md   期望值的逐条推导
  fixtures/multi/             Vite 形状的多配置项目（app / node / spec），测归属与跨配置的边
  fixtures/solution/          references 指向项目外，测空文件集的报错
  fixtures/cluster/           聚类端到端 fixture：输入图、期望输出、推导、独立核对脚本 check.mjs
  *.test.ts                   各模块单测 + 整图逐字节快照测试
  cluster/*.test.ts           聚类：输入校验、模块边界、各模块单测、端到端
```

## 开发

```bash
npm test
```

```bash
npm run typecheck
```

技术栈：TypeScript（ESM）、[ts-morph](https://ts-morph.com/)、[graphology](https://graphology.github.io/)（Louvain）、commander、vitest、tsx。
