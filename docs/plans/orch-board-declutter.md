# orch-board 看板去乱设计 R3（最终版）

> **状态：已确认 · 2026-12-07 · 实施完成。版本：R3 · 最终版，替代 R1 `orch-board-declutter.md` 与 R2 `orch-board-declutter-r2.md`（两者为过程文件，已删除）。**
> 演进：R1 → 评审 R1（0 blocker / 3 major / 11 minor）→ R2 → 评审 R2（R1 意见全部落实；新增 major 1 / minor 5）→ **R3（本轮全部落实）**
> 评估对象：`herdr-app/mods/orch-board/main.js`（HEAD 5ee2aa9，1158 行）
> 类型依据：**仓库自带** `herdr-app/mods/orch-board/gpui-kit.d.ts`（22752 行；下文 d.ts 行号均指此文件）
> 数据实证：本机 `~/.opencode/orchestration/` 12 份 status.json（根 8 + archive 4）；核心 `hc ls --json` 27 个终端记录

## 阅读指引

- §0 根因机制 + 修正设计 + 消费方联动表；**R3 变更：worker 空间排除集改为「同机所有 board 的 `b.space` 集合」（评审 R2 N-M1）**
- §1 三维度问题清单（行号证据已经两轮评审核实，本版未改）
- §2 方案 A / B / C；B 的改动点 B1-B11，每条带「涉及函数（含签名变更）」「解决问题编号」「PR 归属」
- §3 推荐与 3 个待用户确认的决策点（D-1 / D-2 / D-3）
- §4 验收标准：每条带「对应改动点」，改动点 → 验收项双向可查
- §5 目标 / 非目标
- 附录 A 评审 R1 意见处理表；附录 B 评审 R2 意见处理表

---

## 0. 根因机制与修正设计：任务 ↔ 项目归属串到 `ticket-merge`

### 0.1 现象

prerecord-mobile-agents 空间的「预录_页」编排（**远端机器**）：卡片位置行 `E:\repos\tl-edu\education-admin`（正确），
汇总面板行与卡片头 chip 却显示 `ticket-merge`（错误）。

### 0.2 根因机制（代码证据；具体命中实例待 PR-1 远端验收 P1-1 确认）

**`mainSpaceOf()` L254-268 把「空间起始目录」当作「仓库根」做父子路径包含匹配，命中了错误空间。**

- L259-264：对每个空间取 `sp.folder`，判定 `r.startsWith(nf + "/")`（repo 在空间 folder 之下）
  **或 `nf.startsWith(r + "/")`（空间 folder 在 repo 之下）**，任一成立即视为"同仓"；
- `SpaceInfo.folder` 的语义（d.ts L22387-22388）是 **"Where its new terminals start"**——
  新终端的起始目录，不是仓库根。folder 为 `E:\repos`（或 `E:\repos\tl-edu`）这类**父级公共目录**的空间，
  会吞掉其下所有 repo；
- L259 `spaceList.find(...)` 取**第一个命中**，与 `spaces()` 顺序相关，不择优；
- L257 `norm` 只去尾分隔符 + 小写，**不统一斜杠**：手写 status.json 用 `/`、空间 folder 用 `\` 时精确匹配会失败，
  现状靠宽松的包含判定"碰巧"命中，改精确匹配后必须先统一斜杠。

该实例发生在远端机器，本机无法复现具体是哪个空间命中；上述机制三种路径（父目录空间 / 子目录 agent 空间 /
未命名空间名漂移）都能产出同一现象，修正设计对三者一并封死。

### 0.3 放大因子

| 因子 | 证据 | 影响 |
|---|---|---|
| 未命名空间的 `name` 随终端漂移 | d.ts L22382-22384：未命名空间 `name` = "where its first terminal is now (repo, else folder, '~' at home)" | 匹配到未命名空间时，返回的名字是任意终端当时所在仓库 |
| 反向包含（folder 在 repo 之下） | L263 `nf.startsWith(r + …)` | 一个 repo 开多个 agent 空间（folder 均在 repo 下）时，第一个被采纳；真正的主空间（folder == repo 根）可能排在后面 |
| **命名的 agent 空间 folder 恰等于 repo 根** | 本机 4 个 photo-album 编排分属 4 个 agent 空间，worker 在 repo 根运行 | 即便改精确匹配，`find` 仍会先命中任一兄弟 agent 空间并以**确证**形态显示（评审 R2 N-M1） |
| 兜底值与确证值样式相同 | L266-267 末段兜底 vs L265 空间名，均经 L830 同一 chip 渲染 | 用户无从分辨哪条是确证、哪条是推导 |

### 0.4 兜底路径

L266-267：无匹配 → `repo` 末段。取自 `b.repo` 本身，**不会串到别的仓库**，但是推导值（monorepo 子目录显示 `web`；
repo 写错则末段也错）。保留为兜底，但必须与确证值**视觉可辨**。

### 0.5 修正设计

**原则：归属只信两条证据——status.json 自报的 `repo`，或「用户亲手命名、folder 精确等于 repo、且不是任何编排的 worker 派发空间」的同机空间；
任何父子路径包含关系一律不作依据；repo 为空 → `null`。**

```
// 返回 { name, verified } | null
// 签名：mainSpaceOf(b, spaceList, workerByMachine)   —— R3 新增第 3 参；唯一调用点在 render()
mainSpaceOf(b, spaceList, workerByMachine) {
  repo = trim(b.repo); if (!repo) return null
  norm = p → String(p).replace(/[\\/]+$/, "").replace(/\\/g, "/").toLowerCase()   // 统一斜杠
  r = norm(repo)
  known = knownMachines()                                   // L229，渲染时现取
  m    = boardMachine(b, known, spaceList)                  // L242；归属必须同机
  worker = workerByMachine.get(m ?? "") ?? EMPTY_SET        // 同机所有 board 的 b.space 名（R3，N-M1）
  hit = spaceList.find(sp => sp.named                                    // d.ts L22386
                         && !worker.has(sp.name)                          // 排除全部 worker 派发空间，不只本编排的
                         && (sp.machine ?? null) === (m ?? null)          // d.ts L22389-22390
                         && norm(sp.folder) === r)
  if (hit) return { name: hit.name, verified: true }
  base = repo.split(/[\\/]/).filter(Boolean).pop()
  return base ? { name: base, verified: false } : null
}
```

**worker 排除集的构建**（`render()` 内、L1094 分档循环之前；`this.boards` 含归档 board，覆盖面最全）：

```
workerByMachine = new Map()                      // key: machine ?? ""  →  Set<space 名>
for (const x of this.boards) {
  if (!x.space) continue                         // L340；空串/缺失不进集合
  const k = boardMachine(x, known, spaceList) ?? ""
  if (!workerByMachine.has(k)) workerByMachine.set(k, new Set())
  workerByMachine.get(k).add(x.space)
}
```

**删除的判定**：`r.startsWith(nf + sep)`、`nf.startsWith(r + sep)`、未命名空间的 `name`。
**排除集（R3）**：R2 只排除 `sp.name === b.space`（本编排自己的 worker 空间）；同一 repo 的**兄弟** agent 空间
（如 `photo-album-impl-agents` / `photo-album-layout-agents`，folder 均为 repo 根）仍会被 `find` 命中并以 verified chip 显示。
R3 改为排除**同机所有 board** 的 `b.space`——一个空间只要是任何编排的 worker 派发空间，就不是任何编排的主空间。
**残余局限（接受）**：编排目录已从磁盘删除、其 agent 空间仍开着时，该空间名不在排除集；若它被命名且 folder == repo 根，
仍可能被当作主空间。这是看板层证据上限（看板只知道 status.json 里出现过的空间名）；此时显示的是该 repo 自己的 agent 空间名，
不会串到无关仓库，危害有限。
**不引入的类型字段**：只读 `sp.named` / `sp.name` / `sp.folder` / `sp.machine`（均 d.ts 已声明）；`b.repo`（L339）、`b.space`（L340）。

### 0.6 消费方联动表

**计算位置**：`render()` L1094 分档循环内，对**每个** board（含 archived）计算一次
`b.mainSpace = mainSpaceOf(b, spaceList, workerByMachine)`，挂到 board 对象上（与 `b.docs` L415 同一模式）。
三处消费方只读字段，`banner` / `summaryPanel` / `archivedBlock` / `section` **签名均不变**；
**唯一签名变更是 `mainSpaceOf` 新增第 3 参**（调用点从 2 处收敛为 1 处）。

| # | 消费方 | 位置 | 现状 | 规则 |
|---|---|---|---|---|
| C1 | 卡片头归属 | `banner` L799 → L830 | 一律 chip（`ro ? t.dim : t.muted`） | `verified` → **正常 chip**（muted）；`!verified` → **dim 文字、无 chip 底色**；`null` → **不显示**（PR-1）→ PR-2 B2 改为行 2 项目段 `未标注`（决策点 D-1） |
| C2 | 展开态位置行 | `banner` L788 / L842-843 | repo 缺失时该段缺失 | repo 缺失 → **省略该段**（`未标注` 只在卡头行 2 显示一次，不重复——评审 R2 m-c）；有 repo → 原文（**PR-2 B3**：末 1-2 段 + tooltip 全文） |
| C3 | 组级归属 | `render` L1125-1127 | `new Set(boards.map(mainSpaceOf).filter(Boolean))`——**对象进 Set 两两不等，规则退化**（M-1） | 见下方「组级规则」 |
| C4 | 汇总行前缀 | `summaryPanel` L998-999 | 纯文本 `g.mainSpace + " · " + g.gname`——**对象会渲染成 `[object Object]`**（M-1） | `g.mainSpace` 非空 → `name · gname`，`verified` → muted，否则 dim；`null` → 仅 `gname` |
| C5 | 归档区只读横幅 | `archivedBlock` L1037 → `banner({readonly:true})` | 复用 L830，`ro` 时一律 `t.dim` | `ro` 分支优先：一律 dim；`!verified` 无底色；`null` 不显示。**无需改代码**，由 C1 的分支自然覆盖 |

**组级规则（C3，替代 L1126）**：

```
owners = g.boards.map(b => b.mainSpace)
if (owners.some(o => !o))                                g.mainSpace = null   // 任一未归属 → 无前缀（收紧：现规则过滤了 null）
else if (new Set(owners.map(o => o.name)).size !== 1)    g.mainSpace = null
else g.mainSpace = { name: owners[0].name, verified: owners.every(o => o.verified) }
```

→ 汇总行（C4）按 `verified` 两态着色。是否改为「全部 verified 才显示前缀」见决策点 D-3。

---

## 1. 现状问题清单（三维度）

### 1.1 信息架构

| # | 问题 | 代码证据 | 用户视角影响 |
|---|---|---|---|
| IA-1 | 卡片头一行挤 5-7 个元素：状态 chip + 归属 chip + 任务名 + 失联 chip + 步数 chip + 受阻 chip + ✕/↩ + 折叠提示 | L823-838 | 420px 下任务名被挤到 ~5 字即截断；扫视先看到一堆 chip 色块 |
| IA-2 | 三条 meta 行全是同字号同灰度的 `·` 长串：位置行 4 段、时间行 3 段、描述行 | L787-795, L842-846 | 找「更新时间」要读完整行；关键字不可扫 |
| IA-3 | 归属 chip 与位置行 repo 重复（chip 正确时） | L830 vs L788 | 同一信息两处，占头部宽度 |
| IA-4 | 每步都渲染 role chip + 契约块；done 与非 done 步骤同密度 | L747, L717-722, L933 | 17 步编排展开 ≈ 51 行；done 在前、active 永远在最后 |
| IA-5 | 步骤行 2 横向 `h_flex` + `flex_none`，注释写「自然折行」但无 `flex_wrap` | L705, L713-726 | 装不下即溢出/裁切，不折行 |
| IA-6 | 汇总面板与卡片头信息重复（空间名、任务数、步数、进行中、时长） | L960-1014 vs L823-846 | 展开汇总后下面再显示一遍 |
| IA-7 | done 编排（<48h）仍以卡片 + 组头形式留在清单底部（低优先） | L490-497, L930, EXIT_MS | tier 排序已置底，只是滚到底仍有多行"已结束" |
| IA-8 | `📄 文档 N` 入口占独立一行 | L932, L900-907 | 每卡固定 +1 行 |
| IA-8' | fallback 模式 `where` 无截断 | L1060, L1075 | 长 cwd 把行撑爆 |

### 1.2 视觉密度（420px）

| # | 问题 | 代码证据 | 影响 |
|---|---|---|---|
| V-1 | 字号 6 档：10.5 / 11 / 11.5 / 12 / 12.5 / 13 | L683, L906, L916-917, L1003-1010, L1032 / 全文 / L969 / L1150 / L744, L1072 / L831 | 层级靠 0.5px 级差，分不出主次 |
| V-2 | chip 高 18、`px(6)`、10.5 字，实占 ≈ 文本 + 12px | L682-685 | 头部 chip + 间距 ≈ 300px，任务名剩 ~70px |
| V-3 | 同一 `·` 串混中/英/数/符 | L707-722 | 视觉断点错位 |
| V-4 | 卡片 `p(10)` + 列表 `gap(10)` + 面板 `p(12)` | L930, L1148 | 有效宽 376px |
| V-5 | chip 底色统一 `"26"`（15%），形状相同 | L683, L747, L833, L1000 | 色块信息密度低 |
| V-6 | `overall_text` 无行数上限 | L846 | 100+ 字描述撑高 4-5 行 |
| V-7 | 位置行 `truncate()` 砍尾段：绝对路径占 55-65%，其后的编排者 / worker 空间**永远不可见** | L787-791, L842 | 用户以为看板没显示编排者 |

### 1.3 告警噪音

| # | 问题 | 代码证据 | 影响 |
|---|---|---|---|
| N-1 | stale = 终端 `idle` > 20min 且步骤 active（L862 要求 `status === "idle"`，**owner busy 时不会误报**）。误报来自「agent idle ≠ 任务停滞」：① overall 已标 `waiting-task`（长任务在后台/子代理跑）；② owner 的子终端在干活；③ owner 已完成并回报，账本未翻 done | L29-30, L862-863, L562 | 合法长任务被标"疑似停滞"，用户学会忽略 → 真停滞也被忽略 |
| N-2 | idle 计时依赖本地 `changed` 表，且**只在 `render` 内采样**（L1085）；隐藏面板期间 `render` 是否被调用**未经证实**（`cx.timer` 的 `cx.notify()` 对隐藏视图的行为未知）——无论结论如何，采样点不应绑在渲染上。另：已安装 app 的类型声明含 `AgentInfo.since`（见 B7），仓库自带 d.ts **无**此字段 | L559-571, L1085, L310 | 面板关久后重开：漏采变迁 → 漏报或虚报 |
| N-3 | 超 ETA 与超升级时限无分级，全部 `t.blocked` 红色粗体 `⚠` | L865, L868, L934-936 | 超 ETA 2 分钟与超时限 3 小时同样醒目 |
| N-4 | 每条告警独立一行，文案含完整动作建议 | L934-936, L863, L865 | 一卡 3 条告警 = 3 行红字 |
| N-5 | 告警只在卡片内，折叠后 `warns = []` 完全消失；汇总无告警计数 | L925, L960-970 | 折叠 = 失去告警；展开 = 被淹没 |
| N-6 | 失联判定 48h 对 `waiting-user` 误标：用户离开 3 天，编排者其实在正常等待，却被打「失联？」+ "编排者可能已失联" | L32, L549-557, L926-929 | 误导 |
| N-7 | 主机离线：组头整行红字 + 每个远端步骤行 2 再写一遍 + 每步一条告警 | L1133-1135, L710-712, L859-861 | 同一事实重复 1 + 2N 次 |

### 1.4 数据侧观察（非看板问题，不在本次范围）

- `glm-balance-headless-relay/status.json`：步骤 id `s8` 重复，26 个日期级时间字段；`travel-note-e2e-test/status.json`：`S3/S5/S6/S7` 各重复一次。
  `normalize()` L319-330 不去重 → DOM id（L736 `step-`、L718 `ct-`）与 `stepSeen` 键（L588）随之重复。
  属编排账本质量问题（herdr.md 未约束 id 唯一），**建议编排者侧补校验**；看板侧去重会改持久化键，列入非目标（m-2）。

---

## 2. 优化方案选项

### 方案 A「保守收敛」——不改结构，只减噪

A1 = B1（归属修正，含联动与 worker 排除集）；A5 = B6 的着色部分（不结构化 `warnRows`）；A2 卡头去归属 chip / 失联受阻合并；
A3 字号三档；A4 行 2 折行；A6 折叠态 `⚠ N`（改 `banner` 头部行）；A7 描述限 2 行（字符截断，d.ts 无 `line_clamp`）。
取舍：≈ 120 行、低风险；但卡片仍是纵长结构，IA-6 / IA-4 不解决，A6 与 PR-2 的 B2 同改头部行（M-3d）。

### 方案 B「结构重排」——推荐；改动点 B1-B11

**PR-1：正确性与告警口径（不改卡头结构与步骤清单结构；告警区位置与步骤行 2 追加文字除外）**

| # | 改动 | 涉及函数（含签名变更） | 解决 |
|---|---|---|---|
| B1 | 归属修正：`mainSpaceOf` 重写（§0.5，返回 `{name,verified}\|null`，`norm` 统一斜杠，内部 `knownMachines()`，**第 3 参 `workerByMachine`**）；`render` 在 L1094 循环前建 `workerByMachine`（同机所有 board 的 `b.space`，含归档），循环内挂 `b.mainSpace`，L1125-1127 改组级规则（§0.6）；`banner` L799/L830 三态（C1）；`summaryPanel` L998-999 两态（C4）；`archivedBlock` 不改（C5）。**签名变更仅 `mainSpaceOf` +1 参，调用点收敛为 render 内 1 处** | `mainSpaceOf` / `render` / `banner` / `summaryPanel` | §0、IA-3 |
| B6 | 告警三级 + 去重 + 上移：`warnRows` **返回值改为** `{ level: "red" \| "amber"; text }[]`（参数不变）；red = 终端消失 / 超升级时限 / 失联，amber = 超 ETA；失联行（L926-929）同样改为 `{level:"red"}`；idle 行**移出**告警区（→ `stepRow` 行 2 灰色短词 `空闲 Xm`，完整说明挂 `tooltip`，**仅追加文本，折行留待 B4**）；`b.machine && !ready.has(b.machine)` 时 `warnRows` L859-861 与 `stepRow` L711-712 **不再输出**离线文案（组头横幅已覆盖）；`section` L930-937 子元素顺序改为 **横幅 → 告警区 → 文档 → 步骤**（告警区从卡底上移），L934-936 按 level 着色：red = `t.blocked` + semibold + `⚠`，amber = `t.ansi3` + 常规字重 + `•`（m-7；禁硬编码色值，`theme()` 键见 d.ts L22574-22577） | `warnRows`（返回结构化）/ `section` / `stepRow` | N-3, N-4, N-7 |
| B7 | stale 口径：**第 0 步探测**——在 `render` 内读 `agents()[i].since`（本机 1 个 + 远端 1 个）、记录"隐藏面板 5 分钟后 `render` 是否被调用"、并以内存计数器记录"隐藏 5 分钟内 L310 回调触发次数"（评审 R2 m-b），三项结果写 PR-1 回报；`track()` **增加** `cx.timer.every` 回调 L310 内的调用点（`render` L1085 的调用保留，幂等），采样不再依赖渲染；idle 时长 = `since` 有值 → `now - since`，否则本地 `changed`（现逻辑）；`b.overall === "waiting-task"` 跳过 stale；子终端匹配：owner 经 `ownerCandidates`（L195）归一化后与 `terminals()[i].parent` 比对（d.ts L22498-22500：本机裸 id、远端带机器名、不可映射保留原样），**接受漏匹配**（宁漏报不误报）；步骤行 2 显示灰色 `空闲 Xm`，tooltip「负责人空闲 Xm，步骤仍标 active → 可能已完成待记账」 | `track` 调用点 / `idleFor` / `warnRows` / `stepRow` | N-1, N-2 |
| B10 | 失联标记豁免 `waiting-user`：`classify` L549-557 在 `overall === "waiting-user"` 时跳过 `lost`（14 天 `exit-lost` 不变；`wrapping-up` 超 48h 仍标失联） | `classify`（1 行） | N-6 |

> B6 的 `warnRows` 结构化是 PR-2 B5 的前置（M-3c）。PR-1 **不**改卡头结构与步骤清单结构（A6 不在 PR-1，M-3a/d）。

**PR-2：布局重排**

| # | 改动 | 涉及函数（含签名变更） | 解决 |
|---|---|---|---|
| B2 | 卡头两行：行 1 `[状态 chip] 任务名(flex_1) [⚠ N] [✕/↩] [▾]`；行 2 `项目 · 步 N/M · 已进行 · 更新 [受阻 K 红字] [失联 红字]`。项目段三态：确证 → chip；推导 → dim 灰字；repo 空 → `未标注`（dim，D-1 选项②，**全卡只此一处**）。**折叠态只显示行 1，`⚠ N` 仍显示**（N = 该卡 red 告警条数，0 不显示）；`section` L931 经现有 `opts` 传 `{ cls, alertCount }`（`banner` 签名不变，L1037 归档调用不传即 0） | `banner`（重写）/ `section`（传 opts） | IA-1, IA-3, N-5 |
| B3 | 位置行：repo 显示末 1-2 段，repo 空时**省略该段**（不重复「未标注」，m-c）；全文 + 主机 + 编排者 + worker 空间挂 `tooltip`（d.ts L969）并在展开态作为步骤清单后的 1 行小字；**不再在卡头重复「worker 空间」**（组头 L1108/L1132 已有） | `banner` | IA-2, V-7 |
| B4 | done 步骤折叠为一行「✓ 已完成 N 步 ▸」（内存 Set，不持久化），只渲染 pending/active/blocked；行 2 `flex_wrap`（d.ts L3041）；步骤标题 `min_w(0)+truncate`；去 role chip（L747 → 行内灰字）；**`turn N`（L716）不删除，移入步骤行 2 的 tooltip**（与 B3 / B6 / B7 的 tooltip 合并为一条：`turn 12 · 负责人空闲 23m · 完整 owner 地址`；评审 R2 m-e） | `section` / `stepRow` | IA-4, IA-5 |
| B5 | 汇总告警优先：`render` 内对每个未退出 board 计算 `b.warns`（**含** lost 行 L926-929，从 `section` 移出）并汇总 `g.alerts = { red, amber }`；`section` 改读 `b.warns`（折叠只隐藏不重算）；`summaryPanel` 签名不变，头行 `⚠ 需关注 N · 进行中 N · 等用户 N`（**需关注 N = 含 ≥1 条 red 告警的编排数**），每空间 1 行：`归属 · 空间名 [主机] [bar] D/T ⚠N`，去「已进行」时长与「步进行中」 | `render` / `section` / `summaryPanel` | IA-6, N-5 |
| B8 | `📄 文档 N ▸` 移到步骤清单之后（卡片底部）单行；折叠态不渲染（现状已如此） | `section` / `docBlock` | IA-8 |
| B9 | 字号三档：10.5 / 11.5 → 11；12.5 → 12；保留 11 / 12 / 13；chip 仅保留状态 chip 与确证归属 chip，其余纯文本；**步骤行 2 状态词中文化**（L709：`working` → `🔄 工作中`、`blocked` → `受阻`、`done` → `完成`、`unknown` → `未知`；idle 由 B7 显示为 `空闲 Xm`；卡头状态 chip 已是中文不动；评审 R2 m-a）；fallback 列表（`objectiveRow` L1070-1071 的 agent / 主机 chip）**不动** | 全局 / `stepRow` | V-1, V-2, V-5, V-3 |
| B11 | 部署包文档：README L8「任务清单（步骤 / 负责人 / 时长 / ETA）」补「done 步骤默认折叠」；INSTALL.md 步骤 7 验收补 PR-1（灰字归属 / amber ETA / waiting-user 不标失联）与 PR-2（两行卡头 / done 折叠 / 汇总告警计数）现象 | `README.md` / `INSTALL.md` | m-4 |

取舍与风险：
- ✅ 同屏编排数 1-2 → 4-6；"现在在做什么"在卡头即可见；告警有计数、有分级、不重复。
- ❌ ≈ 450 行，`banner` / `section` / `stepRow` / `summaryPanel` / `docBlock` 重写，需整轮回归（折叠、✕、↩、归档只读、远端离线、文档弹窗、点步骤跳终端）。
- ❌ B4 改变"看板 = 全量清单"心智（决策点 D-2）。
- ❌ B7 的 `since` 在仓库 d.ts 中未声明（`AgentInfo` d.ts L22425-22446 无此字段；已安装 app 的 `~/.config/herdr-app/herdr.d.ts` L191-194 声明 `since: number \| null`，注明旧核心/远端可能为 null）——属 app 版本偏差；实现以 `(a as Record<string, any>).since` 方式读取，**不改仓库 d.ts**；探测为 null 时回退本地追踪，验收 P1-13 按三种探测情形分别处理（M-2 / m-b）。

### 方案 C「B 去掉步骤折叠」

= B1 + B2 + B3 + B5 + B6 + B7 + B9 + B10 + B11（≈ 280 行）。步骤全量、行 2 不折行；卡头 2 行、告警三级、汇总告警计数。
比 B 少改 `stepRow` / `docBlock`；17 步编排仍需滚动。

---

## 3. 推荐方案与理由

**推荐 B，两 PR：PR-1 = B1 + B6 + B7 + B10；PR-2 = B2 + B3 + B4 + B5 + B8 + B9 + B11。**

1. 用户的"乱"是结构性的：前几轮已在 420px 下拆 meta、短格式仍不满意 → 问题是"每张卡塞太多同权重的东西"。
2. B 的核心动作只有一个——把 done 步骤收起来（17 步卡 ~51 → ~21 行，全 done 卡 ~29 → ~4 行）；其余是配套。C 跳过了收益最大的一项。
3. 归属 bug 单独 PR 先行：正确性问题不与布局混 diff；判定改严后部分编排从"错误 chip"变为"灰字末段"，应单独验收。
4. 风险可控：新交互全用内存态，不新增 localStorage 键；所有签名变更已列入 §2（仅 `mainSpaceOf` +1 参、`warnRows` 返回结构化），`banner` / `summaryPanel` / `archivedBlock` 签名不变。
5. 退路：用户不接受 B4 → 方案 C，并对 done ≥ 5 的编排启用 B4。

**待用户确认的决策点**

| # | 决策 | 选项 | 推荐 |
|---|---|---|---|
| D-1 | repo 为空时归属如何显示（m-11 / m-c） | ① 卡头行 1 显示「未标注」；② 仅 PR-2 卡头行 2 项目段显示一次「未标注」，位置行省略该段（PR-1 期间不显示） | **②**：PR-1 的单行卡头已拥挤（IA-1），加字反向；PR-2 的行 2 是 meta 行，一个 dim 短词不挤；全卡只出现一次，不与位置行重复 |
| D-2 | done 步骤默认折叠（B4） | ① 接受；② 退方案 C / 仅 done ≥ 5 启用 | **①**：收益最大项；展开一次点击、内存态；`turn N` 等进度信号移入 tooltip 不丢失 |
| D-3 | 组级/汇总行前缀是否要求全部 `verified`（M-1 建议） | ① 全部 verified 才显示；② name 全同即可显示，未 verified 用 dim | **②**：末段来自各任务自报 repo，不会串仓；无命名主空间是常见情形（本机 8 份 status.json 对应的均为 agent 空间），① 会让汇总行几乎全部失去归属前缀 |

---

## 4. 验收标准（用户在看板上直接勾选；每条注明对应改动点）

### PR-1（B1 / B6 / B7 / B10）

| # | 验收项 | 对应 | 操作 / 前置 |
|---|---|---|---|
| P1-1 | 「预录_页」卡头不再出现 `ticket-merge`：显示 **dim 灰字无底色**的 `education-admin`；仅当存在「同机、已命名、不是任何编排的 worker 空间、folder 精确等于 `E:\repos\tl-edu\education-admin`」的空间时才显示该空间名（正常 chip） | B1 / C1 | 远端机器；同时确认具体命中路径（§0.2 三种之一 + 兄弟 agent 空间） |
| P1-2 | 汇总面板对应行不再以 `ticket-merge ·` 开头，且**不出现 `[object Object]`**；组内任一编排无归属 → 该行无前缀 | B1 / C3 / C4 | 看汇总面板 |
| P1-3 | 本机 `photo-album-*` 4 个编排（分属 icon-svg-agents / aw-impl-agents / launcher-agents / pack-layout-agents）：**同 repo 多个 agent 空间并存时，归属仍为灰字 `photo-album`，不得出现任一 agent 空间名**（即便这些空间已命名且 folder == repo 根）；仅当存在不属于任何 board 的 `b.space`、同机、命名、folder 精确等于 `D:\AlisL\Source\Repos\photo-album` 的空间时才显示该空间名 chip | B1 / worker 排除集 | 本机 |
| P1-4 | 构造验证：把任一空间 folder 设为某 repo 的**父目录**并命名 → 该 repo 编排归属不变（仍灰字末段）；再把 status.json 的 `repo` 写成 `/` 分隔 → 匹配结果与 `\` 分隔时一致 | B1 / `norm` | 本机临时操作后还原 |
| P1-5 | 归档区（展开）的归属：一律 dim、无 `[object Object]`；repo 为空的归档行不显示归属 | B1 / C5 | 归档区 |
| P1-6 | 含 red 告警（终端消失 / 超升级时限 / 失联）的卡片：红色加粗 `⚠`；仅超 ETA 的步骤：`•` 常规字重 `t.ansi3` 色，**无 `⚠`** | B6 | 本机任一超 ETA 步骤 |
| P1-7 | 有告警的卡片：告警行紧贴卡头之下、文档行与步骤清单**之上**（不再在卡底） | B6 | 本机任一有告警卡 |
| P1-8 | 断开一台远端机：组头下 1 行红字；该组卡片内步骤行 2 **无**「主机 X 离线」、告警区**无**「所在主机 X 离线」 | B6 / N-7 | `hc machine ls` 可控的机器 |
| P1-9 | active 步骤 owner idle > 20min：告警区**无**「疑似停滞」行；步骤行 2 出现灰色 `空闲 Xm`（tooltip 含完整说明），行 2 不折行 | B6 / B7 | 本机任一 active 步骤 |
| P1-10 | overall = `waiting-task` 的编排：owner idle 再久也不出现 `空闲` 提示 | B7 | 构造 status.json |
| P1-11 | overall = `waiting-user` 的编排：最后动静 > 48h 后**无**「失联？」chip 与失联告警行；`wrapping-up` > 48h 仍有 | B10 | 构造 `updated` |
| P1-12 | PR-1 回报含第 0 步探测三项结果：① 本机 / 远端 `agents()[i].since` 是否为数值；② 隐藏面板 5 分钟后 `render` 是否被调用；③ 隐藏 5 分钟内 L310 回调触发次数（期望 ≥ 15，为 0 即 timer 对隐藏视图暂停） | B7 | 回报文本 |
| P1-13 | 面板关闭 30 分钟再打开，idle 时长 ≈ 30m。按 P1-12 情形分别判：① `since` 为数值 → 必须成立；② `since` 为 null 但 ③ 计数 ≥ 15 → 必须成立（timer 采样保证）；③ `since` 为 null 且计数 = 0 → **记录为已知局限**（idle 时长按面板可见时间累计，即现状），不另造机制，以「回报如实写明情形」代替勾选 | B7 | 三种情形必有其一 |
| P1-14 | `herdr-app check mods/orch-board` 通过；折叠 / ✕ / ↩ / 归档 / 文档弹窗 / 点步骤跳终端行为与现状一致；卡头仍为单行结构、步骤清单仍全量（PR-1 不改结构） | 回归 | — |

### PR-2（B2 / B3 / B4 / B5 / B8 / B9 / B11）

| # | 验收项 | 对应 | 操作 |
|---|---|---|---|
| P2-1 | 任意卡片头部展开态 ≤ 2 行；行 1 只有「状态 chip + 任务名 + ⚠N(有则) + ✕/↩ + ▾」；任务名可用宽 ≥ 200px（52 字任务名显示 ≥ 12 字） | B2 | 看 `photo-album-pack-layout` |
| P2-2 | 折叠一张有 red 告警的卡片：行 1 出现 `⚠ N`；展开后 red 告警条数 = N；无 red 时不显示 | B2 / N-5 | 折叠/展开 |
| P2-3 | 行 2 可见「项目 · 步 N/M · 已进行 · 更新」；受阻 / 失联为红字短词；卡头**无**「worker 空间 X」 | B2 / B3 | 本机任一卡 |
| P2-4 | repo 为空的编排：行 2 项目段 `未标注`（dim），**全卡只出现一次**；位置行省略 repo 段，主机 / 编排者 / worker 空间照常（D-1 选项②） | B2 / B3 / D-1 | 构造 status.json |
| P2-5 | 位置行 repo 只显示末 1-2 段；悬停行 2 出现 tooltip 含完整路径 / 主机 / 编排者 / worker 空间 | B3 | 鼠标悬停 |
| P2-6 | `travel-note-e2e-test`（done，17 步 done 11）点开后高度 ≤ 6 × 3 行 + 3 行；done 步骤为「✓ 已完成 11 步 ▸」可展开 | B4 | 本机 |
| P2-7 | `photo-album-impl-aw`（wrapping-up，8 步全 done）卡片默认 ≤ 4 行 | B4 | 本机 |
| P2-8 | 非 done 步骤行：标题单行截断；行 2 可折行不溢出；无 role chip（角色为行内灰字）；`turn N` 不占行 2 位置，悬停行 2 tooltip 可见 `turn N`；状态词为中文（工作中 / 空闲 Xm / 受阻 / 完成） | B4 / B9 | 本机 |
| P2-9 | 汇总面板头行：`⚠ 需关注 N · 进行中 N · 等用户 N`，无「步进行中」；N = 含 ≥1 条 red 告警的编排数（手动数一遍核对） | B5 | 看汇总 |
| P2-10 | 汇总展开后每空间 1 行：`归属 · 空间名 [主机] [bar] D/T [⚠N]`；无「已进行」时长 | B5 | 看汇总 |
| P2-11 | 展开态 `📄 文档 N ▸` 位于步骤清单**之后**（卡片底部）单行；折叠态不出现 | B8 / m-5 | 本机任一有文档的卡 |
| P2-12 | 字号三档：下方命令输出 **0**（m-6） | B9 | 命令 |
| P2-13 | 卡头 chip 只剩：状态 chip、确证归属 chip（有则）；汇总行主机为纯文本 | B9 | 本机 |
| P2-14 | README「效果」节与 INSTALL.md 步骤 7 已含 PR-1 / PR-2 新现象描述 | B11 | 读文档 |
| P2-15 | 回归：折叠 / ✕ / ↩ / 归档只读 / 契约弹窗 / 文档弹窗 / 点步骤跳终端 / 面板记忆 / 远端扫描与现状一致；`herdr-app check mods/orch-board` 通过 | 回归 | — |

P2-12 命令（在仓库根目录执行；PowerShell）：

```powershell
(Select-String -Path herdr-app/mods/orch-board/main.js -Pattern 'text_size\((10\.5|11\.5|12\.5)').Count   # 期望 0
(Select-String -Path herdr-app/mods/orch-board/main.js -Pattern 'text_size\((11|12|13)\)').Count              # 期望 > 0
```

**改动点 → 验收项反向索引**：B1 → P1-1~5；B6 → P1-6~9；B7 → P1-9~10, P1-12~13；B10 → P1-11；
B2 → P2-1~4；B3 → P2-3~5；B4 → P2-6~8；B5 → P2-9~10；B8 → P2-11；B9 → P2-8, P2-12~13；B11 → P2-14。

---

## 5. 目标 / 非目标

### 目标

1. 归属判定只信「自报 repo」与「同机命名空间精确匹配（排除全部 worker 派发空间）」，推导值视觉可辨，杜绝错误归属；
2. 卡头收敛到 2 行（折叠 1 行），以任务名为主体，折叠态保留告警计数；
3. done 步骤默认收起，"现在在做什么"成为视觉重心；进度信号（turn）移入 tooltip 不丢失；
4. 告警三级分色 + 离线去重 + stale 口径修正 + waiting-user 不标失联；
5. 汇总面板改"告警优先"一行式，定义「需关注」；
6. 字号三档、chip 用法规范、状态词中文化；部署包 README / INSTALL 同步。

### 非目标

- 不改 status.json 格式与 herdr.md 契约（`repo` 规范性、步骤 id 唯一性由编排者侧另案）；
- 不对重复步骤 id 去重（会改 DOM id 与 `stepSeen` 持久化键，m-2）；
- 不改仓库自带 `gpui-kit.d.ts`（`since` 以 any 读取；d.ts 同步随下次 app 升级）；
- 不为「编排目录已删但 agent 空间仍开」的残余情形引入新机制（§0.5 已注明接受）；
- 不改扫描机制 / 退出阈值（48h / 14 天）/ 时长口径 / `dur()` / `whenShort()`；
- 不改 tabs-orch / doc-view；不做搜索 / 过滤 / 排序 / 主题 / 密度设置。

---

## 附录 A：评审 R1 意见处理表（R2 已落实，R3 保留）

| 编号 | 意见 | 处理 | 落点 |
|---|---|---|---|
| M-1 | `mainSpaceOf` 改对象后 3 处联动遗漏、显示规则不完整 | **采纳** | §0.5 返回对象；§0.6 联动表 C1-C5 + 组级规则；B1 涉及函数补 `render` / `banner` / `summaryPanel` |
| M-2 | `AgentInfo.since` 仓库 d.ts 不存在；N-2 前提未证实 | **采纳** | B7「第 0 步探测」；`track()` 加 timer 调用点；验收 P1-12 / P1-13 带前置；不改仓库 d.ts |
| M-3 | 验收与改动点不对应；签名变更未列；A6 与 B2 同改；(e) 未定义 | **采纳** | `⚠ N` 并入 B2；N-7 去重并入 B6；`warnRows` 结构化列入 B6；`b.warns` / `g.alerts` 在 `render` 计算；「需关注 N」定义；§4 双向索引 |
| m-1 | 引用 herdr.d.ts 不在仓库 | **采纳** | 全文改引 `gpui-kit.d.ts` |
| m-2 | 重复 id 去重范围蔓延 | **采纳** | 删建议；列入非目标 |
| m-3 | N-6 悬空 | **采纳（处理）** | 新增 B10；验收 P1-11 |
| m-4 | README / INSTALL 未列改动点 | **采纳** | 新增 B11；验收 P2-14 |
| m-5 | 验收测不到改动 | **采纳** | P2-11 改为展开态位置 |
| m-6 | 字号口径不可操作 | **采纳** | P2-12 `Select-String` 计数 |
| m-7 | 「琥珀」未指定主题键 | **采纳** | B6 指定 `t.ansi3` |
| m-8 | §0.2 措辞 | **采纳** | 「根因机制」+ 待 P1-1 确认 |
| m-9 | 子终端地址形态 | **采纳** | B7 `ownerCandidates` 归一化、接受漏匹配 |
| m-10 | B6 与 B4 同改行 2 | **采纳** | B6「仅追加灰色文本，折行留待 B4」 |
| m-11 | 「未标注」加重卡头拥挤 | **采纳（选项②）** | 决策点 D-1 |

## 附录 B：评审 R2 意见处理表（R3 落实）

| 编号 | 意见 | 处理 | 落点 |
|---|---|---|---|
| N-M1 | 排除条件 `sp.name !== b.space` 只排本编排的 worker 空间，兄弟 agent 空间仍会以 verified chip 成为归属 | **采纳** | §0.5 排除集改为 `workerByMachine`（同机所有 board 的 `b.space`，`this.boards` 含归档）；`mainSpaceOf` +1 参、调用点收敛为 render 内 1 处；§0.3 新增第 3 条放大因子；注明残余局限（编排目录已删而 agent 空间仍开）并列入非目标；P1-3 补「同 repo 多 agent 空间并存时归属仍为灰字，不得出现任一 agent 空间名」，P1-1 条件同步补「不是任何编排的 worker 空间」 |
| m-a | P2-8「状态词为中文」无对应改动点 | **采纳** | 并入 B9（文本规范），列出 L709 映射表；反向索引 B9 → P2-8 已有 |
| m-b | P1-13 回退分支依赖「隐藏期间 timer 仍触发」，P1-12 未探测 | **采纳** | B7 探测加第 ③ 项（内存计数器记隐藏 5 分钟内 L310 回调次数）；P1-12 列三项；P1-13 改为按三种情形分别判定，情形 ③（since null 且 timer 暂停）记录为已知局限、不另造机制 |
| m-c | D-1② 落地后「未标注」在同一张卡出现两次 | **采纳** | 只在 PR-2 卡头行 2 项目段显示一次；C2 / B3 / P2-4 改为「repo 空时位置行省略该段」；D-1 文字同步 |
| m-d | PR-1「不改布局」不准确 | **采纳** | PR-1 标题改为「不改卡头结构与步骤清单结构；告警区位置与步骤行 2 追加文字除外」；P1-14 补「卡头仍为单行结构、步骤清单仍全量」 |
| m-e | B4 删除 `turn N` 未经论证 | **采纳（移入 tooltip）** | B4 改为 `turn N` 移入步骤行 2 tooltip（与 B3 / B6 / B7 合并为一条）；P2-8 改为「tooltip 可见 turn N」；D-2 推荐理由补「进度信号不丢失」；不另设决策点（信息保留，无需用户二选一） |
