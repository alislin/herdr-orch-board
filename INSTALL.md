# orch-board 编排看板安装（代理执行说明）

你是目标机器上的代理。用户要求你把本包安装到本机 herdr-app，使编排看板可用。
本说明自包含：按步骤执行即可，无需其它上下文。全部完成后按「回报」节汇报。

## 包内容

| 路径 | 作用 |
|------|------|
| `herdr-app/mods/orch-board/` | 看板 mod：任务清单 + 客观代理状态 + 汇总面板 + 退出机制 |
| `herdr-app/mods/tabs-orch/` | 顶栏"看板"按钮 + 全局面板记忆（tabs 克隆 mod） |
| `herdr-app/layouts/orch.json` | orch 编排工作区布局 |
| `optional/herdr.md` | 编排契约（可选，仅本机要跑编排时安装，见步骤 3） |

## 前置确认

1. 本机已装 herdr-app：`herdr-app commands` 能输出命令清单；不能 → 停止并如实报告。
2. 定位本机 herdr-app 目录：默认 `%USERPROFILE%\.config\herdr-app`；若设置了
   `HERDR_APP_HOME` 环境变量则以它为准。目录不存在时先创建（含 mods、layouts 子目录）。

## 安装步骤

1. **拷贝**（保持目录结构；一律 `Copy-Item -Recurse` 字节级拷贝。
   **禁止** `Get-Content | Set-Content` 管道式拷贝——PowerShell 5.1 会把 UTF-8 写成
   编码损坏文件且没有任何报错）：
   - 包内 `herdr-app/mods/orch-board` → 本机 `<herdr-app>/mods/orch-board`
   - 包内 `herdr-app/mods/tabs-orch` → 本机 `<herdr-app>/mods/tabs-orch`
   - 包内 `herdr-app/layouts/orch.json` → 本机 `<herdr-app>/layouts/orch.json`
2. **冲突处理**：目标已存在同名目录/文件（旧版残留）→ 先把已存在的重命名为
   `<名字>.bak-<yyyyMMdd-HHmmss>` 再拷入。**严禁覆盖**本机已有的
   `layouts/main.json`、`mods/tabs`、`mods/files`、`mods/changes` 等原版文件——
   本包不含它们，若发现任何会覆盖它们的情况立即停止并报告。
3. **可选安装**：仅当本机要**跑编排**（作为编排者维护 `~/.opencode/orchestration/*/status.json`）
   时，把包内 `optional/herdr.md` 拷到
   `%USERPROFILE%\.config\opencode\agents\herdr.md`（已存在则先按步骤 2 方式备份）。
   纯看板机器跳过本步。
4. **校验**：cd 到本机 herdr-app 目录后运行
   `herdr-app check mods/orch-board`（**必须带 mods/ 前缀**，短名会报 "does not exist"；
   相对路径按当前工作目录解析，**必须在 herdr-app 主目录下运行**），
   确认输出含 `check passed: mods/orch-board`。末尾可能有
   `WARN ... mod exec'd powershell` 属预期（mod 初始化真实 exec powershell）。
5. **激活**：`herdr-app do layout.switch --name orch`。
   回退通道：`herdr-app do layout.switch --name main`（原布局完好保留，随时可回）。
   注意：所有窗口控制命令必须经 `herdr-app do <command>` 执行——
   直接写 `herdr-app layout.switch ...` 会报 `unknown argument`。
6. **验收**：
   - Herdr 窗口顶栏出现 **Files / Changes / 看板** 三个按钮
   - 点"看板"，右侧 420px 面板打开，标题"编排看板"
   - 本机尚无编排（`~/.opencode/orchestration/` 下无 status.json）时显示
     live 代理 fallback 列表——属正常
   - 若顶栏只有 Files / Changes（旧版 tabs-orch 残留，或 `workspace.panels`
     共享状态被 `app.reset` 等重置）：运行下面两条命令选中看板子页并显示面板，
     触发 orch-board mod 实例化并注册按钮（注册持久，仅需执行一次）：
     `herdr-app do layout.select --stack panel-body --child orchboard`
     `herdr-app do layout.show --id panel`
7. **回报**（给用户）：安装了哪些文件、check 输出尾部、有无冲突与备份、
   可选项是否安装、激活与验收结果。

## 写入方式

- 本包文件一律 `Copy-Item` 字节级拷贝；需要新建文本文件时用编辑器工具写入。
- 禁止用变量间接写文件内容（`$t = "..."; Set-Content $t` 同样禁止）。
