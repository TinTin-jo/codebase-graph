# codebase-graph

## 项目目标
帮助人类快速理解一个代码库。背景：Coding Agent 写代码的速度已经超过人理解系统的速度，"理解"成了新瓶颈。
- 现有方案的问题：Google Code Wiki 生成文件级文档，仍需大量阅读；Graphify 生成的图只适合 Agent，人看不懂。
- 本项目思路：**算法负责"什么是真的"（准确、可复现），AI 负责"怎么讲清楚"（命名、总结、解释）。**
- 定位：作品集项目。只支持 **TypeScript**。

## 整体架构（规划）
1. **事实层（当前阶段）**：ts-morph 解析 → 文件级加权图 → `graph.json`
2. 分层聚类：Louvain（graphology-communities-louvain），递归 2–3 层，每层 5–9 个节点
3. LLM 标注：自底向上为聚类命名/总结/解释边；只能引用已有 ID，输出需校验；按内容哈希缓存
4. 查看器：React + React Flow + ELK.js（嵌套节点布局），架构地图逐层展开、详情面板、流程视图、Diff 视图
5. 输出格式原则：facts（算法、确定性）与 annotations（LLM）分开存放

## 当前任务：事实层
**输入**：一个可编译的 TypeScript 项目（tsconfig 路径）
**输出**：`graph.json`，每个文件是一个 node，有关联的文件之间有 edge。

### 范围
- 用 ts-morph 以项目 tsconfig 建 `Project`
- 只包含项目自身 `.ts/.tsx`；排除 `node_modules`、`lib.d.ts`、`.d.ts`；测试文件默认排除（可配置）
- 节点 ID = 相对项目根的 POSIX 路径

### 权重只考虑三类信号
**(a) import 关系**
- 覆盖 `import ... from`、`export ... from`、动态 `import()`、`import x = require()`
- `import type` 单独计数（弱耦合）
- **barrel 文件问题**：不要停在 `index.ts`，对每个导入名用 checker 取 symbol → 若是 alias 则 `getAliasedSymbol()` → 声明所在文件
- `import * as ns`：在使用点 `ns.foo` 上解析
- 计数单位：导入符号数

**(b) 函数调用次数**
- 遍历 `CallExpression`、`NewExpression`、`JsxOpeningElement`、`JsxSelfClosingElement`（JSX 必须算，否则 React 项目组件关系全丢）
- 解析被调用表达式的 symbol → 解 alias → 声明文件；同文件调用丢弃
- 计数 = 静态调用点个数
- 已知局限：通过接口调用只能解析到接口定义；作为参数传递的函数引用暂不计入

**(c) 文件夹位置距离**
- `d(a,b) = depth(dirA) + depth(dirB) − 2·depth(LCA)`；同目录 = 0，兄弟目录 = 2

### 权重公式
```
w(a,b) = (α·I_ab + β·ln(1 + C_ab)) · P(d_ab)
P(d)   = λ + (1−λ)·e^(−d/τ)
```
- I_ab：双向导入符号数，type import 按 0.5 计
- C_ab：双向调用点总数（log 抑制长尾）
- 默认 α=1, β=1, λ=0.3, τ=2, typeImportFactor=0.5
- **目录距离只作为已有边的乘数，不单独创造边**（避免 O(n²) 稠密图、避免目录结构压过真实依赖）；下限 λ 保证跨模块真实依赖不被抹掉
- 已知问题（留到聚类阶段）：utils/types 这类枢纽文件会把所有东西粘在一起，届时按入度归一化（如除以 √indegree）

### graph.json 格式
```jsonc
{
  "schemaVersion": 1,
  "root": "/abs/path/to/project",
  "tsconfig": "tsconfig.json",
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
- 节点、边按 ID 排序，同一 commit 两次输出逐字节一致
- `weight` 只由原始字段 + params 算出，调参不必重新解析

## 技术栈与结构
- Node ≥ 20，ESM（`"type": "module"`）
- 依赖：`ts-morph`、`commander`；开发：`typescript`、`tsx`、`vitest`、`@types/node`
```
src/
  cli.ts        # codemap analyze <tsconfig> [-o graph.json]
  load.ts       # 加载 Project、筛选源文件
  imports.ts    # (a)
  calls.ts      # (b)
  distance.ts   # (c)
  weight.ts     # 权重公式
  types.ts      # graph.json 类型
test/
  fixtures/mini/   # ~10 文件 fixture
  graph.test.ts    # 快照测试
```
- 脚本：`npm run analyze -- <tsconfig>`，`npm test`

## 测试策略
fixture 项目需刻意覆盖：barrel 再导出、`import type`、动态 import、类方法调用、JSX 组件、循环导入、tsconfig `paths` 别名。手写期望的 graph.json 做快照测试。

## 真实验证仓库
Hono（`git clone --depth 1 https://github.com/honojs/hono.git` 到 `~/Projects/samples/`）

## 实现顺序（全局）
1. 事实图 → 2. JSON 输出 → 3. 架构地图 + 详情面板 → 4. LLM 标注 → 5. Diff 视图 → 6. 流程视图
