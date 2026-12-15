# orch-board 编排看板安装（代理执行说明）

你是目标机器上的代理。用户要求你把本包安装到本机 herdr-app，使编排看板可用。
本说明自包含：按步骤执行即可，无需其它上下文。全部完成后按「回报」节汇报。
本说明假设本包已克隆到本机临时目录（README 话术约定的入口）——记住该目录的
完整路径，步骤 8 要清理它。步骤 1-2 只读不写；未获用户许可不得进行任何写操作。

## 包内容

| 路径 | 作用 |
|------|------|
| `herdr-app/mods/orch-board/` | 看板 mod：任务清单 + 客观代理状态 + 汇总面板 + 退出机制 + 远端机器编排统一显示 + 跨主机空间清理 + 请编排者收尾 |
| `herdr-app/mods/doc-view/` | 契约/账本文档查看弹窗（看板「📄 文档」入口打开） |
| `herdr-app/mods/tabs-orch/` | 顶栏"看板"按钮 + 全局面板记忆（tabs 克隆 mod） |
| `herdr-app/mods/spaces-orch/` | 左栏 Space 列表分区 mod（spaces 克隆）：代理派发空间沉底可折叠 |
| `herdr-app/layouts/orch.json` | orch 编排工作区布局（侧栏指向 spaces-orch） |
| `optional/herdr.md` | 编排契约（可选，仅本机要跑编排时安装，见步骤 4） |

## 前置确认

1. 本机已装 herdr-app：`herdr-app commands` 能输出命令清单；不能 → 停止并如实报告。
2. 定位本机 herdr-app 目录：默认 `%USERPROFILE%\.config\herdr-app`；若设置了
   `HERDR_APP_HOME` 环境变量则以它为准。目录不存在时先创建（含 mods、layouts 子目录）。

## 安装步骤

1. **环境检查（只读，不做任何写入）**，逐项记录并向用户报告：
   - 本包五个目标在本机是否已存在：`<herdr-app>/mods/orch-board`、
     `<herdr-app>/mods/tabs-orch`、`<herdr-app>/mods/spaces-orch`、
     `<herdr-app>/layouts/orch.json`、
     `%USERPROFILE%\.config\opencode\agents\herdr.md`
   - 原版文件在位情况（本包不包含、也绝不触碰它们）：
     `<herdr-app>/layouts/main.json`、`<herdr-app>/mods/tabs`、
     `<herdr-app>/mods/files`、`<herdr-app>/mods/changes`
   - 检查中发现的任何计划外情况（如将覆盖上述原版文件、目录结构异常）一并报告。
2. **处理方式确认（许可闸）**：向用户报告检查结果并提出处理方式，**停止等待用户
   明确许可后才能继续**：
   - 五个目标全部不存在 → 提议「全新安装」
   - 存在旧版 → 提议「升级替换（旧版自动备份为 `.bak-<yyyyMMdd-HHmmss>`）」
   - 未获明确许可严禁写文件；用户选择取消 → 按「回报」节如实报告后收尾。
   - 豁免：用户发起请求时已明确表达安装意图，且检查结果无任何计划外情况
     （全新环境、原版文件完好）→ 视为已许可，不再重复提问；
     只要存在旧版或任何计划外情况 → 必须停下来问。
3. **拷贝**（先备份再拷；一律 `Copy-Item -Recurse` 字节级拷贝。
   **禁止** `Get-Content | Set-Content` 管道式拷贝——PowerShell 5.1 会把 UTF-8 写成
   编码损坏文件且没有任何报错）：
   - 拷贝前备份：目标已存在同名目录/文件 → 先重命名为 `<名字>.bak-<yyyyMMdd-HHmmss>`
     再拷入。**严禁覆盖**本机已有的 `layouts/main.json`、`mods/tabs`、`mods/files`、
     `mods/changes` 等原版文件——本包不含它们，若发现任何会覆盖它们的情况
     立即停止并报告。
   - 包内 `herdr-app/mods/orch-board` → 本机 `<herdr-app>/mods/orch-board`
   - 包内 `herdr-app/mods/doc-view` → 本机 `<herdr-app>/mods/doc-view`
   - 包内 `herdr-app/mods/tabs-orch` → 本机 `<herdr-app>/mods/tabs-orch`
   - 包内 `herdr-app/mods/spaces-orch` → 本机 `<herdr-app>/mods/spaces-orch`
   - 包内 `herdr-app/layouts/orch.json` → 本机 `<herdr-app>/layouts/orch.json`
4. **可选安装**：仅当本机要**跑编排**（作为编排者维护 `~/.opencode/orchestration/*/status.json`）
   时，把包内 `optional/herdr.md` 拷到
   `%USERPROFILE%\.config\opencode\agents\herdr.md`（已存在则先按步骤 3 方式备份）。
   纯看板机器跳过本步。是否安装以用户在步骤 2 的许可为准。
5. **校验**：cd 到本机 herdr-app 目录后运行
   `herdr-app check mods/orch-board`、`herdr-app check mods/doc-view` 与
   `herdr-app check mods/spaces-orch`
   （**必须带 mods/ 前缀**，短名会报 "does not exist"；
   相对路径按当前工作目录解析，**必须在 herdr-app 主目录下运行**），
   确认输出含 `check passed: mods/orch-board`、`check passed: mods/doc-view`
   与 `check passed: mods/spaces-orch`。
   末尾可能有
   `WARN ... mod exec'd powershell` 属预期（mod 初始化真实 exec powershell）。
6. **激活**：`herdr-app do layout.switch --name orch`。
   回退通道：`herdr-app do layout.switch --name main`（原布局完好保留，随时可回）。
   注意：所有窗口控制命令必须经 `herdr-app do <command>` 执行——
   直接写 `herdr-app layout.switch ...` 会报 `unknown argument`。
7. **验收**：
   - Herdr 窗口顶栏出现 **Files / Changes / 看板** 三个按钮
   - 点"看板"，右侧 420px 面板打开，标题"编排看板"
   - 本机尚无进行中编排时：正文只显示一行「暂无编排任务」提示（属正常）；
     存在 worker 派发空间（`<task>-agents` 命名空间或 status.json 记载的
     space）且其中有 live 代理时，追加「另有 N 个编排相关代理在跑 ▸」默认
     折叠行，点开显示客观实况；普通会话的代理不出现在看板
   - 有远端机器（`hc machine ls`）时：远端编排的组头显示
     「空间 <名> · 主机 <机器>」，远端步骤负责人为完整地址（如 `vps/t3`）；
     断开该机器后组顶出现「主机 <机器> 离线」警示而非「负责人终端已消失」误报；
     单机扫描失败时面板出现「主机 <机器> 扫描失败」错误行且不影响其它机器
    - status.json 解析失败（账本损坏）时：面板顶部出现
      「⚠ status.json 解析失败: &lt;目录&gt;」红色错误行（远端带机器前缀），
      该编排不显示但原因可见；错误行带「📨 请编排者修复」（行内确认后经
      hc send 投递自修指令给编排者终端，编排者不在运行则提示手工修复）与
      「📄 查看」（弹窗读坏文件原文）；编排者修复后下一轮扫描错误行自动
      消失、编排卡恢复显示
   - 远端机器上有独立编排者时：其编排（status.json 在远端编排根）同样进
     本机看板，横幅带「主机 <机器>」
   - 编排目录下有契约 md 时：卡片显示「📄 文档 N」，展开列表后点文件名
     弹出独立窗口显示内容（超宽自动换行）；「在编辑器打开」仅本地文档有
   - PR-1 新现象：归属判定改严——无匹配命名主空间时显示灰字 repo 末段而非
     chip；红色加粗「⚠」告警仅限负责人终端消失 / 超升级时限 / 失联，仅超
     ETA 为「•」常规字重；waiting-user 编排超 48h 不再出现「失联？」标记；
     active 步骤负责人空闲时步骤行 2 显示灰色「空闲 Xm」
   - PR-2 新现象：卡头两行（行 1 状态 chip + 任务名 + ⚠N + ✕ + ▾；行 2
     项目 · 步 N/M · 已进行 · 更新，hover 出位置全文）；done 步骤默认折叠为
     「✓ 已完成 N 步 ▸」，点开才展开；汇总面板头行「⚠ 需关注 N · 进行中 N ·
     等用户 N」，每空间 1 行
   - B12 新现象：waiting-user（⏸ 等用户决定）与 wrapping-up（收尾中）卡行 1
     出现 ✕（tooltip「手动退出：移入归档区，归档区可 ↩ 召回」）——点击即
     进归档区，归档区 ↩ 可召回；waiting-worker / waiting-task 卡确认仍无 ✕
   - 侧栏分区新现象：左栏 Space 列表底部出现「🤖 代理空间 N」段——worker
     派发空间（命名约定 `<task>-agents` 或 status.json 里出现过的派发空间）
     全部落入该段，不再混入上方手动空间列表；点段头折叠/展开（跨会话记忆）；
     代理空间行点击切换、右键菜单与内置行为一致；本机没有任何派发空间时
     该段不出现，列表与内置无异
   - 归档空间清理新现象（跨主机）：展开归档区后，worker 派发空间仍开着的
     归档卡行 2 有「🧹 清理空间」——点击出卡内确认行（逐主机列出：空间名 /
     本机或主机 / 标签数；空间正在显示 / 有代理工作中红字提醒；离线主机标
     「离线，跳过」），确认后各目标主机的派发空间一并关闭（关闭后卡片再渲染
     时入口消失，并显示「已请求关闭 N 个空间」回执；有离线主机时回执注明
     「主机 X 离线未清理（恢复后可再清）」）；「取消」无副作用；编排者所在
     空间不受影响；全部目标主机离线时不出现该入口
   - 跨主机整族退出新现象：同一编排分布在多台主机（编排目录名相同或派发
     空间名相同）时，点任一卡的 ✕ → 各主机的板一并移入归档区；归档区 ↩
     一键整族召回
   - 关闭状态跨机同步新现象：在本机 ✕ 关闭一张卡后，其它主机的看板同一编排
     卡在一轮扫描内（≤15s + 写入延迟）同样移入归档区；在另一台机 ↩ 召回，
     本机恢复显示。编排目录下会出现 `board-view.json`（看板自动维护的视图
     状态文件，编排者不需读写；见 herdr.md 同名条款）
   - 自动复活新现象：对已 ✕ 关闭的编排重新派发工作（编排者刷新账本 updated /
     overall 转 waiting-*，或派发空间出现新的 working 代理）→ 各机看板该卡
     自动回到任务清单，无需手动 ↩；done 且无新动静的卡保持归档不误弹
   - 空状态升级新现象：worker 派发空间有 live 代理但编排根无 status.json 时，
     空状态红行「⚠ 疑似未记账编排：&lt;空间名&gt; · N 个代理（M 个工作中）」，
     定位到在线编排者时带「📨 请编排者记账」（行内确认 → hc send 投递 →
     ✓ 回执）；编排者补写账本后下一轮扫描提示随空状态一起消失；该编排此前
     已关闭 / 已磁盘归档时，红行文案如实区分
   - 未就绪机器新现象：远端机器连接中但未就绪时，面板顶部出现 dim 行
     「主机 &lt;机器&gt; 未就绪——其编排账本未扫描」，恢复就绪后该行消失
   - 请编排者收尾新现象：归档卡的编排者终端在线时，行 2 出现「📨 请编排者
     收尾」——行内确认后经 hc send 投递收尾指令（关派发空间 + 账本移入
     archive/ 归档），送达后出现「✓ 已通知编排者 HH:MM」回执，投递失败
     原因行内显示、可重试；编排者不在运行时不出现该入口
   - 若顶栏只有 Files / Changes（旧版 tabs-orch 残留，或 `workspace.panels`
     共享状态被 `app.reset` 等重置）：运行下面两条命令选中看板子页并显示面板，
     触发 orch-board mod 实例化并注册按钮（注册持久，仅需执行一次）：
     `herdr-app do layout.select --stack panel-body --child orchboard`
     `herdr-app do layout.show --id panel`
8. **清理**：验收通过后，删除本包克隆所在的临时目录
   （`Remove-Item -Recurse -Force`，仅限步骤开头记录的本次克隆路径，
   **严禁**清理任何其它目录）。验收未通过时保留该目录便于排查，
   并在回报中说明保留原因。
9. **回报**（给用户）：许可确认结果（全新安装 / 升级替换 / 取消）、安装了哪些文件、
   check 输出尾部、有无冲突与备份、可选项是否安装、激活与验收结果、
   临时克隆目录的清理结果。

## 写入方式

- 本包文件一律 `Copy-Item` 字节级拷贝；需要新建文本文件时用编辑器工具写入。
- 禁止用变量间接写文件内容（`$t = "..."; Set-Content $t` 同样禁止）。
