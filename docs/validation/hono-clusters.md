# 聚类验证：Hono

第二阶段第 5 步。目的：判断单层 best effort 聚类的分组在功能上是否合理，决定下一步调什么。

> 更新：报告初版之后按决定加了多种子取最优（`restarts`，默认 20），本文数字均为加入后的结果；默认参数下的分组与初版完全相同，只是 `clusterParams` 多了 `restarts`。

## 运行环境

- 输入：`docs/validation/hono.graph.json`（Hono commit `552ea02`，`tsconfig.build.json`，188 文件 / 517 边）
- 参数：默认（seed 42、restarts 20、γ = 1、枢纽权重变换开、minShare 0.5、minSize 2）
- 命令：`codemap cluster docs/validation/hono.graph.json -o docs/validation/hono.clusters.json`
- 耗时约 0.4 s（含 tsx 启动），峰值内存约 190 MB；两次输出逐字节一致
- 产出：`hono.clusters.json`（默认参数结果）、`hono-clusters.txt`（下面两个脚本的原始输出）
- 检查脚本：
  - `npx tsx scripts/print-clusters.ts <clusters.json>`：每个团体的目录构成、内聚度、成员最终占比、对外最强连接；未归入文件的原因
  - `npx tsx scripts/sweep-clusters.ts <graph.json>`：参数网格（枢纽变换 × γ）与种子稳定性（起始种子 1、101、…、1901，窗口互不重叠；restarts 1 与 20 对照），一致度用 ARI（1 = 完全相同，约 0 = 与随机分组相当）

## 总览

22 个团体覆盖 182 / 188 个文件（97%）。大小：45、29、20、11、9、7、7、6、6、6、4、4、4、3 × 6、2 × 3。除 c1 外，内聚度（团体内部边权 ÷ 成员全部边权）都在 75%–98%。

## 逐个团体

判断依据：成员列表、目录构成、`hono-clusters.txt` 中的连接，以及对 Hono 源码 import 的抽查。

| 团体 | 文件 | 我的判断 | 可能的名字 |
|---|---|---|---|
| c1 | 45 | ⚠️ 混合体，见问题 1 | 框架核心 + 路由器 + 依附核心的单文件中间件 |
| c2 | 29 | ✅ jsx、jsx/dom、html helper、jsx-renderer 中间件，内聚 98% | JSX 渲染 |
| c3 | 20 | ✅ bun / deno / cloudflare-workers 三个 adapter 加 serve-static 中间件、websocket helper：各 adapter 都实现 serve-static、websocket、conninfo 三件套 | 服务端运行时适配 |
| c4 | 11 | ◐ ssg（5）+ dev helper + logger + utils（color、concurrent、constants、handler）：ssg 用 concurrent，dev 与 logger 共用 color。是三个小功能被工具函数粘在一起 | 静态生成与开发工具 |
| c5 | 9 | ✅ utils/jwt 全套 + encode + helper/adapter（`jws.ts` 用它读 env）；`utils/basic-auth.ts` 因共用 encode 进来，稍勉强 | JWT 签名与校验 |
| c6 | 7 | ✅ accepts helper、language、compress 中间件及对应 utils | 内容协商 |
| c7 | 7 | ✅ reg-exp-router 全部 + `router/utils.ts` | 正则路由器 |
| c8 | 6 | ✅ client 全部 + testing helper（`testClient` 基于 `hc`） | RPC 客户端 |
| c9 | 6 | ✅ jwt、jwk 中间件 + cookie helper（jwt 中间件从 cookie 取 token） | JWT 认证中间件 |
| c10 | 6 | ✅ streaming helper + `utils/stream.ts` | 流式响应 |
| c11–c12、c14–c17 | 3–4 | ✅ aws-lambda、netlify、cloudflare-pages、lambda-edge、service-worker、vercel 各自一团，与目录一一对应 | 各平台适配 |
| c13 | 4 | ✅ conninfo helper + ip-restriction 中间件 + `utils/ipaddr.ts` | 连接信息与 IP 限制 |
| c18 | 3 | ✅ css helper + `jsx/dom/css.ts` | CSS-in-JS |
| c19–c22 | 2–3 | ✅ secure-headers、etag、request-id、timing 各自一团 | 各中间件 |

**未归入的 6 个文件**

| 文件 | 原因 | 判断 |
|---|---|---|
| `src/context.ts` | 第 1 轮，share 0.41（52 个邻居，最大的枢纽） | ✅ 合理，被所有地方依赖 |
| `src/utils/mime.ts` | 第 1 轮，0.44（分散到 c3 / c4 / c2） | ✅ 共享工具 |
| `src/utils/http-status.ts` | 第 1 轮，0.46（c8 46%、c1 31%） | ✅ 共享工具 |
| `src/middleware/basic-auth/index.ts` | 第 1 轮，0.42。Louvain 把它分到 c5（JWT），但它 55% 的边权连向 c1 | ◐ 见问题 3 |
| `src/middleware/trailing-slash/index.ts` | 第 2 轮，0.23（只连 `context.ts`，后者被剔除） | ✅ 迭代规则生效，原来的孤儿已清掉 |
| `src/utils/filepath.ts` | 孤立文件 | ✅ 只被自己的测试引用（事实层验证已确认） |

## 参数对比

| 枢纽变换 | γ | 团体 | 覆盖 | 最大 | ARI（对默认） |
|---|---|---|---|---|---|
| 开 | 0.5 | 15 | 185 | 63 | 0.74 |
| **开** | **1** | **22** | **182** | **45** | **1** |
| 开 | 1.5 | 24 | 168 | 29 | 0.68 |
| 开 | 2 | 26 | 163 | 20 | 0.52 |
| 关 | 0.5 | 10 | 187 | 81 | 0.50 |
| 关 | 1 | 15 | 178 | 53 | 0.83 |
| 关 | 1.5 | 17 | 166 | 36 | 0.58 |
| 关 | 2 | 18 | 130 | 16 | 0.39 |

- **枢纽权重变换明显有用**：关掉后，γ 低时核心膨胀（最大团体 81 / 53 个文件）；γ = 2 时覆盖率降到 130 / 188，因为枢纽周围的文件在迭代中连锁剔除
- **γ = 1.5（开）**：c1 被拆成"路由核心"（20 个：hono-base、compose、4 个路由器、presets、route / combine / mount 等）和一个内聚只有 66% 的杂项组（validator 加 4 个中间件）；`types.ts`、`request.ts`、`hono.ts` 和约 7 个单文件中间件变成不进团体。其他团体基本不变
- γ = 2 继续拆小，覆盖再降，收益不明显

## 种子稳定性

起始种子 1、101、…、1901 共 20 个，相互间隔 100，保证 restarts 的种子窗口不重叠。

| restarts | 不同输出 | 最常见输出出现次数 | ARI（对最常见，最低 / 平均） | 分组有过变化的文件 |
|---|---|---|---|---|
| 1（单种子） | 6 种 | 7 / 20 | 0.94 / 0.97 | 73 / 188 |
| **20（默认）** | **1 种** | **20 / 20** | **1 / 1** | **0 / 188** |

- 单种子时的变化集中在三类边界情况：
  1. **小 adapter 的归属**：cloudflare-pages 有时并入 c1，aws-lambda 和 lambda-edge 有时合成一团（两者都用 `utils/encode`）
  2. **JWT 两团的合并**：c5（JWT 工具）和 c9（JWT 中间件）有时合成 13 个文件的一团
  3. **核心团体的拆法**：个别种子把 c1 拆成两块，并且有约 20 个文件不进团体
- restarts 20 时 20 个起始种子全部收敛到同一个划分，并且与种子 42 的默认输出完全相同。Hono 上耗时仍约 0.4 s
- 收敛说明这个划分是模块度明显更高的那个，单种子的变化是 Louvain 停在了较差的局部最优。将来的 Diff 视图因此不会被种子的偶然性干扰；代码改动引起的分组变化仍会如实反映

## 问题与决定

### 问题 1：45 个文件的核心团体 c1 —— 决定：保持现状（A）

**成因**：c1 是三类东西的混合。
- 真正的框架核心：`hono-base`、`compose`、`request`、`router.ts`、`types.ts`、`http-exception`
- trie / linear / pattern / smart 四个路由器
- 约 15 个单文件中间件和 helper：cors、csrf、cache、timeout、body-limit、powered-by 等

这些单文件中间件彼此没有 import 关系，唯一的边都连向核心的 `types.ts` / `context.ts` / `hono-base.ts`，所以占比接近 1，被吸进核心。功能上它们各自是独立的中间件，但单个文件成不了团体（minSize 2），图里也没有"它们是兄弟"的信号（目录距离只是已有边的乘数）。

**考虑过的选项**：

| 选项 | 结论 |
|---|---|
| A. 接受，LLM 命名时说明为"核心与依附它的中间件" | ✅ 采用 |
| B. 默认 γ 改为 1.5 | 未采用：覆盖率 97% → 89%，`types.ts`、`request.ts`、`hono.ts` 也会出团体，地图上没有"核心" |
| C. 团体大小上限（大团体内部再分，仍单层） | ❌ 实验不可行，见下 |
| D. 聚类层补目录信号 | 未采用：违背"目录距离不单独创造边"的原则 |

**C 为什么不可行**：在 c1 的成员子图上再跑 Louvain（内部 γ 取 1 / 1.5 / 2，每次取 10 个种子的最优），都能拆成 6–10 块，但经过迭代筛选后，核心的 47 个文件 **0 个**留下（多种子下 `context.ts` 也被分在这一组，所以是 47）。核心区域呈星形，围着 `hono-base`、`router.ts`、`request.ts`、`types.ts`、`context.ts` 几个枢纽：
1. 拆开后枢纽的连接分散到各块，占比降到 0.1–0.4，第一轮就被剔除
2. 围着枢纽的文件失去组内连接，跟着被剔除。例如 `pattern-router/router.ts` 主要连向 `router.ts`
3. 一路连锁到全部清空

上限 30（只拆核心）时覆盖率从 182 降到 137，上限 20（连 JSX 也拆）降到 117。核心区域内部没有能独立成团的子结构，硬拆只会让它从地图上消失。等查看器做出来、能直观看到这个团体时再决定是否专门处理。

### 问题 2：种子稳定性 —— 决定：多种子取最优（E），已实施

`bestLouvain` 用种子 seed … seed+restarts−1 各跑一次，取模块度最高的划分，模块度相同取最早的种子；模块度由聚类模块自己按固定顺序计算，同一划分得到完全相同的值。效果见上节。

### 问题 3：剔除的文件不会改投其他团体 —— 暂不处理

`middleware/basic-auth/index.ts` 被 Louvain 分到 JWT 组，占比 0.42 被剔除，可它 55% 的边权连向 c1。现行规则只剔除、不改投。目前只影响 1 个文件，收益小。

### 事实层遗留的权重问题 —— 暂不处理

- **index 汇总再导出**（`jsx/index.ts`、`jsx/dom/index.ts`）：没有看到负面影响，jsx 相关文件本来就该在一起
- **导入数线性计、调用数取 log**：没有看到由此导致的明显错分
