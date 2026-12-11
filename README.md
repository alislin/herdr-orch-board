# herdr-orch-board

Herdr 窗口「编排看板」部署包。把本仓库地址交给目标机器上的代理，即可完成安装。

## 效果

- Herdr 窗口顶栏出现 **Files / Changes / 看板** 三个按钮
- 点「看板」：右侧 420px 面板显示编排看板——任务清单（步骤 / 负责人 / 时长 / ETA，
  done 步骤默认折叠）+ 客观代理状态（hc 实况）+ 汇总面板 + 退出归档机制
- **两行卡头**：行 1 = 状态 chip + 任务名 + ⚠N（red 告警数）+ ✕/▾；行 2 =
  项目 · 步 N/M · 已进行 · 更新（hover 出完整路径 / 主机 / 编排者 / worker 空间）；
  done 步骤折叠为「✓ 已完成 N 步 ▸」一行，点开才展开
- **归属三态与告警分级**：确证归属（命名主空间精确匹配）显示正常 chip，推导
  归属（repo 末段）灰字无底色；红色加粗「⚠」仅限负责人终端消失 / 超升级时限 /
  失联，超 ETA 为「•」常规字重；waiting-user 编排超 48h 不再误标失联；
  active 步骤负责人空闲显示灰色「空闲 Xm」
- **汇总告警优先**：头行「⚠ 需关注 N · 进行中 N · 等用户 N」，展开后每空间
  1 行：归属 · 空间名 · 主机 · 进度条 · D/T · ⚠N
- **侧栏分区（spaces-orch）**：左栏 Space 列表分「手动空间 / 代理空间」两段——
  worker 派发空间（orch-board 发布的权威名单 ∪ `<task>-agents` 命名约定）
  沉底独立可折叠段（🤖 代理空间 N），不再与手动空间混排；点击 / 右键菜单 /
  拖拽 / worktree 归树等行为与内置列表一致
- **归档空间清理**：归档卡「🧹 清理空间」一键关闭该编排的 worker 派发空间
  （卡内确认行二次确认；主机离线不显示入口；空间正在显示 / 有代理工作中
  红字提醒；编排者所在空间绝不受影响）
- **手动退出**：done / 失联 / waiting-user（等用户拍板可直接「了结」）/
  wrapping-up（收尾中不等 48h）卡头 ✕ 移入归档区，归档区 ↩ 召回；
  waiting-worker 等真在干活的卡不出 ✕
- **失败可见**：单机扫描失败、status.json 解析失败（账本损坏）均在面板顶部
  报红色错误行，坏账本的编排不再静默隐形；错误行可一键「📨 请编排者修复」
  （行内确认后经 hc send 把自修指令投递给编排者终端，跨机地址原生支持，
  编排者不在运行时提示手工修复并保留「📄 查看坏文件」弹窗）
- **远端机器编排统一显示**：远端编排者、远端 worker 的编排与本机编排同板显示，
  组头带「主机 &lt;机器&gt;」标注，机器离线时组顶警示而非误报终端消失
- **契约文档弹窗**：每个编排卡片「📄 文档」列出契约与账本（status.md），
  点开即弹出独立窗口阅读（自动换行，远端编排文档同样可看）
- 纯文件安装，不联网、无后台服务；数据源为各机 `~/.opencode/orchestration/*/status.json`

## 包内容

| 路径 | 作用 |
|------|------|
| `herdr-app/mods/orch-board/` | 看板 mod：任务清单 + 客观代理状态 + 汇总面板 + 退出机制 + 远端机器编排统一显示 + 归档空间清理 |
| `herdr-app/mods/doc-view/` | 契约/账本文档查看弹窗（看板「📄 文档」入口打开，远端编排文档同样可看） |
| `herdr-app/mods/tabs-orch/` | 顶栏「看板」按钮 + 全局面板记忆（tabs 克隆 mod） |
| `herdr-app/mods/spaces-orch/` | 左栏 Space 列表分区 mod（spaces 克隆）：代理派发空间沉底可折叠，识别依据 = status.json 权威集 ∪ 命名约定 |
| `herdr-app/layouts/orch.json` | orch 编排工作区布局 |
| `optional/herdr.md` | 编排契约（可选，仅本机要跑编排时安装，见 INSTALL.md 步骤 4） |
| `INSTALL.md` | **代理执行说明**（自包含：环境检查 → 许可确认 → 拷贝 → 校验 → 激活 → 验收 → 清理 → 回报） |

## 安装（一条消息交给代理）

在目标机器上对代理说：

> 请克隆 https://github.com/alislin/herdr-orch-board.git 到临时目录，
> 严格按其中 INSTALL.md 执行安装（完成或中止后清理克隆的临时目录），
> 按其「回报」节向我汇报。

代理将自行完成：克隆 → 读 INSTALL.md → 环境检查 → 向你确认处理方式 →
备份旧版并拷贝 → check 校验 → 激活 orch 布局 → 验收 → 清理临时克隆 → 回报。

两点安全约定：

- **许可闸**：若目标机已有旧版模块或发现任何计划外情况，代理会先向你确认
  是升级替换还是取消，得到许可后才写文件；全新环境且无异常时按你的安装请求直接执行。
- **现场清理**：验收通过后代理会删除克隆的临时目录；验收失败时保留现场便于排查，
  并在回报中说明。

## 前置要求

- 目标机已安装 herdr-app（`herdr-app commands` 能输出命令清单）
- 可选：目标机要作为**编排者**跑编排 → 需已装 opencode（编排契约 `optional/herdr.md`
  由 INSTALL.md 步骤 4 自动安装）；纯看板机器不需要

## 验收摘要（详见 INSTALL.md 步骤 7）

- 顶栏出现 Files / Changes / 看板 三按钮
- 点「看板」右侧 420px 面板打开，标题「编排看板」，编排清单与实时状态正常显示
- 有远端机器时：远端编排组头带「主机 &lt;机器&gt;」；断开远端后组顶出现「主机离线」警示

## 回退 / 更新 / 卸载

- **回退**：`herdr-app do layout.switch --name main`（原版布局完好保留）
- **更新**：重跑 INSTALL.md 即覆盖安装，旧版自动备份为 `.bak-&lt;yyyyMMdd-HHmmss&gt;`
- **卸载**：切回 main 布局；删除 `mods/orch-board`、`mods/tabs-orch`、
  `mods/spaces-orch`、`layouts/orch.json`（卸载 spaces-orch 后若想临时回到
  内置列表，可把 orch.json 侧栏的 `"mod": "spaces-orch"` 改回 `"mod": "spaces"`）；
  需恢复旧版时将对应 `.bak-&lt;时间戳&gt;` 备份改名还原

## 适用范围

Windows 本机与 Windows / Linux / macOS 远端（本机扫描与 Windows 远端走 PowerShell，
POSIX 远端走 sh；远端无 PowerShell 时经 cmd 入口调起 PowerShell）。
