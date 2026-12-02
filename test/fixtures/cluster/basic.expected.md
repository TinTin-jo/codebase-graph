# fixture `basic`：期望推导

端到端 fixture，只验证聚类流水线串通、输出格式、逐字节确定。自身逻辑的边界情况（占比恰好 0.5、解散、编号平局）在 `test/cluster/*.test.ts` 单测里覆盖，不在这里。

- `basic.graph.json`：输入，手选计数，schema v2；weight / dirDistance 按事实层公式算出
- `basic.expected.json`：期望输出，由 `check.mjs` 独立推出（不 import 项目代码）
- `check.mjs`：`node test/fixtures/cluster/check.mjs` 校验期望并打印下面所有数字；改规格后加 `--write` 重生成

参数：默认 `clusterParams`（seed 42、restarts 20、γ = 1、hubNormalization 开、minShare 0.5、minSize 2）。restarts 只影响 Louvain 从哪些种子里挑模块度最高的划分；本图结构明确，所有种子结果相同（见第 2 节）。

## 结构

11 个文件、15 条边，结构一眼可辨：

| 组 | 文件 | 设计意图 |
|---|---|---|
| auth | `login` `password` `session` `token` | 4 个文件，组内 5 条强边 |
| db | `client` `query` `schema` | 3 个文件，组内 3 条强边 |
| log | `format` `logger` | 一对文件，强边；`logger → auth/session` 一条弱边 |
| 枢纽 | `src/types.ts` | 被 login、session、client、query（各 2 个 type import）和 logger（1 个）依赖 |
| 孤立 | `src/util/slug.ts` | 无边 |

## 1. 枢纽权重变换 w' = w / √(deg(a)·deg(b))

| 边 | w | deg | w' |
|---|---|---|---|
| auth/login — auth/password | 2.0986 | 4·2 | 0.7420 |
| auth/login — auth/session | 4.6094 | 4·4 | 1.1523 |
| auth/login — auth/token | 3.0986 | 4·3 | 0.8945 |
| auth/login — types | 0.7246 | 4·5 | 0.1620 |
| auth/password — auth/token | 1.6931 | 2·3 | 0.6912 |
| auth/session — auth/token | 3.3863 | 4·3 | 0.9775 |
| auth/session — log/logger | 0.9440 | 4·3 | 0.2725 |
| auth/session — types | 0.7246 | 4·5 | 0.1620 |
| db/client — db/query | 3.7918 | 3·3 | 1.2639 |
| db/client — db/schema | 2.1931 | 3·2 | 0.8953 |
| db/client — types | 0.7246 | 3·5 | 0.1871 |
| db/query — db/schema | 4.0000 | 3·2 | 1.6330 |
| db/query — types | 0.7246 | 3·5 | 0.1871 |
| log/format — log/logger | 3.3863 | 1·3 | 1.9551 |
| log/logger — types | 0.3623 | 3·5 | 0.0935 |

## 2. Louvain 应落在哪个划分

候选划分的模块度（γ = 1，在 w' 上算）：

| 候选 | Q |
|---|---|
| types 单独 | 0.5655 |
| types ∈ auth | 0.5646 |
| **types ∈ db** | **0.5739** ← 最高 |
| types ∈ log | 0.5605 |
| log 并入 auth，types 单独 | 0.4296 |
| auth ∪ db，types 单独 | 0.2675 |

- auth / db / log 三组分开明显优于合并（Q 差 0.14 以上）
- types 放哪组差别很小（0.56–0.57），但**放哪组都不影响结果**：下一节它在任何位置都会被剔除
- 用 graphology Louvain（mulberry32 种子 1–200）实测，200 次全部得到 "types ∈ db"

## 3. best effort 筛选

share(v) = v 连到同组的 w' 之和 ÷ v 全部 w' 之和，按 "types ∈ db" 计算：

| 文件 | share | |
|---|---|---|
| auth/login | 0.9451 | 保留 |
| auth/password | 1.0000 | 保留 |
| auth/session | 0.8306 | 保留（弱边连 logger、types） |
| auth/token | 1.0000 | 保留 |
| db/client、db/query、db/schema | 1.0000 | 保留（types 在同组） |
| log/format | 1.0000 | 保留 |
| log/logger | 0.8423 | 保留（弱边连 session、types） |
| **types** | **0.4726** | **剔除** |
| **util/slug** | **0**（孤立） | **剔除** |

types 在其他位置的 share：单独 0、∈ auth 0.4093、∈ log 0.1181，全部 < 0.5，剔除结论不变。

迭代：第 1 轮剔除 types、util/slug；第 2 轮按剩下的成员重算，无人 < 0.5，停止。对最终团体的 share：

| 文件 | 最终 share |
|---|---|
| auth/login、password、session、token | 0.9451、1、0.8306、1（不变，types 本就不在 auth 组） |
| db/client | 0.9203（原 1.0：连 types 的 0.1871 变成组外） |
| db/query | 0.9393（同上） |
| db/schema | 1.0000 |
| log/format、log/logger | 1、0.8423 |

剔除后各组人数：auth 4、db 3、log 2，全部 ≥ minSize 2，无解散。

## 4. 期望输出

| 团体 | size | loc | 成员 |
|---|---|---|---|
| c1 | 4 | 166 | auth/login、auth/password、auth/session、auth/token |
| c2 | 3 | 167 | db/client、db/query、db/schema |
| c3 | 2 | 47 | log/format、log/logger |

- `src/types.ts`、`src/util/slug.ts` 的 `parent` 为 `null`
- 编号按成员数降序（4 > 3 > 2，无平局）
- `nodes`：3 个团体在前，11 个文件按 `compareIds` 在后；`edges` 与输入逐字节相同；事实层顶层字段原样保留
