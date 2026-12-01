# 聚类验证：Hono

第二阶段第 5 步。目的：判断单层 best effort 聚类的分组在功能上是否合理，决定下一步调什么。

## 运行环境

- 输入：`docs/validation/hono.graph.json`（Hono commit `552ea02`，`tsconfig.build.json`，188 文件 / 517 边）
- 参数：默认（seed 42、γ = 1、枢纽权重变换开、minShare 0.5、minSize 2）
- 命令：`codemap cluster docs/validation/hono.graph.json -o docs/validation/hono.clusters.json`
- 耗时约 0.4 s（含 tsx 启动），峰值内存约 190 MB；两次输出逐字节一致
- 产出：`hono.clusters.json`（默认参数结果）、`hono-clusters.txt`（下面两个脚本的原始输出）
- 检查脚本：
  - `npx tsx scripts/print-clusters.ts <clusters.json>`：每个团体的目录构成、内聚度、成员最终占比、对外最强连接；未归入文件的原因
  - `npx tsx scripts/sweep-clusters.ts <graph.json>`：参数网格（枢纽变换 × γ）与种子 1–20 稳定性，一致度用 ARI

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
| 开 | 0.5 | 14 | 177 | 40 | 0.57 |
| **开** | **1** | **22** | **182** | **45** | **1** |
| 开 | 1.5 | 24 | 168 | 29 | 0.68 |
| 开 | 2 | 26 | 163 | 20 | 0.52 |
| 关 | 0.5 | 8 | 187 | 88 | 0.44 |
| 关 | 1 | 15 | 178 | 53 | 0.83 |
| 关 | 1.5 | 16 | 123 | 16 | 0.38 |
| 关 | 2 | 19 | 123 | 14 | 0.36 |

- **枢纽权重变换明显有用**：关掉后，γ 低时核心膨胀（最大团体 88 / 53 个文件）；γ 高时覆盖率塌到 123 / 188，因为枢纽周围的文件在迭代中连锁剔除
- **γ = 1.5（开）**：c1 被拆成"路由核心"（20 个：hono-base、compose、4 个路由器、presets、route / combine / mount 等）和一个内聚只有 66% 的杂项组（validator 加 4 个中间件）；`types.ts`、`request.ts`、`hono.ts` 和约 7 个单文件中间件变成不进团体。其他团体基本不变
- γ = 2 继续拆小，覆盖再降，收益不明显

## 种子稳定性（默认参数，种子 1–20 对比种子 42）

- 20 个种子里有 11 个输出完全相同；ARI 最低 0.70，平均 0.95
- 变化集中在三类边界情况：
  1. **小 adapter 的归属**：cloudflare-pages 有时并入 c1，aws-lambda 和 lambda-edge 有时合成一团（两者都用 `utils/encode`）
  2. **JWT 两团的合并**：c5（JWT 工具）和 c9（JWT 中间件）有时合成 13 个文件的一团。功能上合并也说得通
  3. **核心团体的拆法**：种子 11 和 18 把 c1 拆成两块，并且有 20 个文件不进团体。核心区域没有明显的内部结构，Louvain 每次停在不同的局部最优
- 将来的 Diff 视图会受影响：代码小改就可能让这些边界上的分组跳变

## 问题与选项

### 问题 1：45 个文件的核心团体 c1

**成因**：c1 是三类东西的混合。
- 真正的框架核心：`hono-base`、`compose`、`request`、`router.ts`、`types.ts`、`http-exception`
- trie / linear / pattern / smart 四个路由器
- 约 15 个单文件中间件和 helper：cors、csrf、cache、timeout、body-limit、powered-by 等

这些单文件中间件彼此没有 import 关系，唯一的边都连向核心的 `types.ts` / `context.ts` / `hono-base.ts`，所以占比接近 1，被吸进核心。功能上它们各自是独立的中间件，但单个文件成不了团体（minSize 2），图里也没有"它们是兄弟"的信号（目录距离只是已有边的乘数）。这正是之前说的"图里没有的信号，调权重也补不回来"。

**选项**：
- **A. 接受**：LLM 命名时把 c1 说明为"核心与依附它的中间件"。不改代码
- **B. 默认 γ 改为 1.5**：核心拆小，单文件中间件变成不进团体，更诚实；代价是 `types.ts`、`request.ts`、`hono.ts` 这类核心文件也不进团体，覆盖率从 97% 降到 89%
- **C. 团体大小上限**：超过 N 个文件的团体在其内部用更高的 γ 再分一次，结果仍是单层。只影响 c1，不影响其他团体
- **D. 聚类层加目录信号**：例如给同一父目录下的兄弟文件补一条弱边。能把单文件中间件聚成"中间件"一类，但这违背"目录距离不单独创造边"的原则，需要你明确同意

### 问题 2：种子稳定性

- **E. 多种子取最优**：用固定的一组种子（如 1–10）各跑一次 Louvain，取模块度最高的划分。结果仍然确定，对单个种子的偶然性更稳健；代价是耗时 ×10，Hono 上仍在 1 秒以内
- 不处理：等到做 Diff 视图时再看

### 问题 3：剔除的文件不会改投其他团体

`middleware/basic-auth/index.ts` 被 Louvain 分到 JWT 组，占比 0.42 被剔除，可它 55% 的边权连向 c1。现行规则只剔除、不改投。

- **F. 改投**：被剔除的文件，若对某个团体的占比 ≥ minShare，就并入那个团体
- 目前只影响 1 个文件，收益小，建议暂不做

### 事实层遗留的权重问题

- **index 汇总再导出**（`jsx/index.ts`、`jsx/dom/index.ts`）：没有看到负面影响，jsx 相关文件本来就该在一起
- **导入数线性计、调用数取 log**：没有看到由此导致的明显错分
- 两项都建议暂不改

## 建议

1. 默认参数保持枢纽变换开、γ = 1。网格里它的覆盖率和团体粒度最平衡
2. 问题 1 选 **C（团体大小上限）**：只动 c1，保持单层，不违背目录原则。具体的上限值（如 20）和内部 γ 等你确认后再出方案。如果想先不动代码，选 A
3. 问题 2 选 **E（多种子取最优）**，改动小，可以和 C 放在同一步做
4. 问题 3 和遗留的权重问题暂不做
