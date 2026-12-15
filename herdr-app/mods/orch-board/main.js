// orch-board — 编排看板：任务清单(steps) + 客观代理状态(hc 活数据)。
// 语义层: 本机与各远端机器的 ~/.opencode/orchestration/*/status.json，由编排
//   代理按 herdr.md「编排账本与状态视图」条款维护（先记账，后等待；派发前写
//   全计划清单；时间戳必须实取带时刻；owner 只写单一标识符——本地写地址或
//   名称均可，远端必须写带机器前缀的完整地址如 vps/t3）。
//   overall: waiting-user | waiting-worker | waiting-task | wrapping-up | done
//   steps[].state: pending | active | done | blocked（active 必带 started_at）
// 多机扫描: machines() 枚举连接的机器，仅 layout:"ready" 纳入；平台探测链
//   sh → powershell → pwsh → cmd 调 powershell(-EncodedCommand)，按机器缓存，
//   机器离线清缓存、恢复后重探；远端 board 的 tag 加机器前缀（<机器>/<目录>），
//   折叠/隐藏/首见等 localStorage 键与修剪随之按机器隔离。离线机器保留最后
//   已知 boards 并在组顶警示；单机扫描失败显示错误行，不闪空、不拖垮他机；status.json 解析失败
//   （账本损坏）的编排不再静默隐形——面板顶部报「解析失败」错误行（B13），
//   行上可一键「📨 请编排者修复」（hc send 跨机投递自修指令）或「📄 查看」
//   坏文件原文（B14）。
// 客观层: terminals() 活数据（status / state / turn / labels，含远端终端）。
//   空状态（无活动编排）只显示一行「暂无编排任务」；编排相关代理（worker 派发
//   空间：shared 权威集 ∪ -agents 命名约定，与 spaces-orch 同口径）默认折叠为
//   「另有 N 个编排相关代理在跑」计数行，普通会话不进看板。
// 时长口径: 每个编排显示"从该任务开始的墙钟时长"（并行步骤不相加）；
//   waiting-user / wrapping-up / 失联标记视为暂停——时长冻结到「最后动静」，
//   不再随墙钟跳动；分组按工作空间（worker 派发空间），组头不跨编排求和。
// 卡头两行: 行 1 = 状态 chip + 任务名 + ⚠N(red 告警数) + ✕/↩ + ▾（折叠态只
//   此行）；行 2 = 项目 · 步 N/M · 已进行 · 更新 [受阻 K] [失联]，hover 出位置
//   全文 tooltip；done 步骤默认折叠为「✓ 已完成 N 步 ▸」（内存态，B4）。
// 告警两级: red（⚠ 加粗）= 负责人终端消失 / 已超升级时限 / 失联；amber（•）=
//   已超 ETA。owner idle 不再告警——步骤行 2 显示灰色「空闲 Xm」提示（B7）。
// 汇总面板: 顶部固定可折叠，只统计未退出 boards；头行告警计数优先
//   （⚠ 需关注 / 进行中 / 等用户），每空间 1 行（归属 · 空间名 主机 bar D/T ⚠N）。
// 退出机制: 视图层隐藏（mod 不删不移磁盘文件）——done >48h / 失联(未 done)
//   >48h 标记、>14 天退出，✕ 手动退出（done / 失联 / waiting-user / wrapping-up 卡有 ✕，
//   waiting-user 豁免失联标记、wrapping-up 不等 48h 线，均可手动了结）；
//   归档区可召回。最后动静取值链:
//   updated → 组内最晚 finished_at → 文件 mtime → boardSeen 首见。
// 跨主机家族: 同一编排跨机分布（交叉管理 / 跨机派发）按「编排目录名 ∪ worker
//   派发空间名」关联成族（relatedBoards）——✕/↩ 整族隐藏召回；归档卡
//   「🧹 清理空间」一次关闭族内 b.space 在全部机器上的派发空间（含
//   <space>-N 换名变体；离线主机跳过并回执，恢复后可再清）；「📨 请编排者
//   收尾」经 hc send（跨机地址原生支持）请编排者自行关空间并把账本移入
//   archive/ 归档（mod 不删不移磁盘文件）。
// 空间排序: 含未 done 任务的空间恒在最前，档内按加入锚点(taskStart 三级降级，
//   生命周期内恒定)倒序；组内 boards 顺序维持现状。
// 视图状态同步(C6): ✕/↩ 的关闭状态写入编排目录共享文件 board-view.json
//   （{"op":"hide"|"unhide","at":毫秒,"by":设备}），各机看板扫描时随行读取、
//   按 LWW（较新操作胜）收敛——关闭状态从「设备偏好」变成「任务属性」，跨机
//   统一显示。本地 localStorage(orchboard.hidden) 为 overlay 兜底离线写入；
//   旧格式 1 向后兼容为 {hide, at:0}（时刻未知：不自动复活、只提示）。
// 复活召回(C0): 被关闭的编排一旦①账本复活（隐藏后 updated 又刷新且非 done）
//   或②代理复活（派发空间出现新面孔 working/blocked 代理，覆盖「先派发后
//   记账」违约场景；同一批代理持续工作不重复触发，新 tab 重派才再触发）→
//   整族自动解除关闭回任务清单并写回共享文件；done 且无新代理不受影响。
// 空状态升级(C1/C4): 代理在跑但无账本时红行提示「疑似未记账编排」并给一键
//   「📨 请编排者记账」（worker 终端 parent 反推编排者，hc send 跨机投递）；
//   归档卡交叉提示「已关闭/已归档但仍有代理在跑」。
// 未就绪机器(C2): 连接着但 layout 非 ready 的机器，顶部 dim 行提示其账本未
//   扫描（此前静默跳过，远端账本缺失无从察觉）；磁盘 archive/ 名单随扫描
//   带回（C5），供空状态区分「未记账」与「已磁盘归档」。

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base"; // ScrollHandle 构造器在 gpui-base 模块（d.ts declare module "gpui-base" 内）
import { exec, hc, home, readTextFile, watchFolder, props, terminals, agents, spaces, machines, theme, run, shared, setShared, openOverlay } from "herdr";

// owner idle 超过 20 分钟视为可疑空闲：步骤行 2 的「空闲 Xm」提示加挂 tooltip
// 说明；若其子终端正在干活则不提示（子代理在跑，负责人只是没翻账本）。
const STALE_MS = 20 * 60 * 1000;
// 退出机制阈值（距"最后动静"）：未 done >48h 失联标记；done >48h 退出；未 done >14 天退出。
const LOST_MARK_MS = 48 * 3600000;
const EXIT_MS = 48 * 3600000;
const LOST_EXIT_MS = 14 * 24 * 3600000;

const OVERALL = {
  "waiting-user": { label: "⏸ 等用户决定", key: "ansi3" },
  "waiting-worker": { label: "⏳ 等 worker", key: "working" },
  "waiting-task": { label: "⏳ 等长任务", key: "working" },
  "wrapping-up": { label: "收尾中", key: "idle" },
  "done": { label: "✓ 已完成", key: "done" },
};
const PRIO = { "waiting-user": 4, "waiting-worker": 3, "waiting-task": 3, "wrapping-up": 2, "done": 1 };
const STEP_STATES = ["pending", "active", "done", "blocked"];

// ---- 远端机器扫描 ----
// Windows 扫描脚本：本地与远端共用（root 由 $HOME 解析——远端落到那台机器的
// 家目录，本地同路径）。输出 {root, dirs, rows:[{dir, json, mtime, docs}]}；
// docs = 该编排目录第一层 *.md 清单（契约/账本，看板「📄 文档」弹窗的数据源）。
const PS_SCAN = "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); " +
  "$root = Join-Path (Join-Path $HOME '.opencode') 'orchestration'; " +
  "$r = Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue | ForEach-Object { " +
  "$f = Join-Path $_.FullName 'status.json'; if (Test-Path -LiteralPath $f) { " +
  "$ds = Get-ChildItem -LiteralPath $_.FullName -File -Filter *.md -ErrorAction SilentlyContinue | ForEach-Object { @{ name = $_.Name; mtime = [int64](($_.LastWriteTimeUtc) - [datetime]'1970-01-01').TotalMilliseconds; size = $_.Length } }; " +
  "$vp = Join-Path $_.FullName 'board-view.json'; $view = $null; if (Test-Path -LiteralPath $vp) { $view = [IO.File]::ReadAllText($vp) }; " +
  "@{ dir = $_.Name; json = [IO.File]::ReadAllText($f); mtime = [int64](($_.LastWriteTimeUtc) - [datetime]'1970-01-01').TotalMilliseconds; docs = @($ds); view = $view } } }; " +
  "$dirs = (Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue).Name; " +
  "$arch = Join-Path $root 'archive'; $archDirs = @(); if (Test-Path -LiteralPath $arch) { $archDirs = @(Get-ChildItem -LiteralPath $arch -Directory -ErrorAction SilentlyContinue | ForEach-Object { $_.Name }) }; " +
  "@{ root = $root; dirs = @($dirs); rows = @($r); archDirs = @($archDirs) } | ConvertTo-Json -Depth 4 -Compress";
// POSIX 扫描脚本：输出与 PS 同构的 {root, dirs, rows}。status.json 内容 base64
// 编码（字母表即 JSON 安全字符，免转义；macOS/BusyBox base64 默认折行 → tr 除
// 换行；无 base64 命令时回退 openssl；mtime 秒 → 毫秒）。目录名与文档名剥离
// 引号/反斜杠，防止破坏 JSON 结构。docs = 目录第一层 *.md 清单。
const SH_SCAN = `root="$HOME/.opencode/orchestration"
[ -d "$root" ] || { printf '{"root":"","dirs":[],"rows":[]}'; exit 0; }
printf '{"root":"%s","dirs":[' "$root"
sep=1
for e in "$root"/*; do
  [ -d "$e" ] || continue
  n=$(basename "$e" | tr -d '"\\\\')
  if [ "$sep" = 1 ]; then sep=0; else printf ','; fi
  printf '"%s"' "$n"
done
printf '],"rows":['
sep=1
for e in "$root"/*; do
  [ -d "$e" ] || continue
  f="$e/status.json"
  [ -f "$f" ] || continue
  n=$(basename "$e" | tr -d '"\\\\')
  m=$(stat -c %Y "$f" 2>/dev/null || stat -f %m "$f" 2>/dev/null || echo 0)
  m=$((m * 1000))
  if command -v base64 >/dev/null 2>&1; then b=$(base64 "$f" | tr -d "\\n")
  elif command -v openssl >/dev/null 2>&1; then b=$(openssl base64 -A < "$f")
  else b=""; fi
  v=""
  vf="$e/board-view.json"
  if [ -f "$vf" ]; then
    if command -v base64 >/dev/null 2>&1; then v=$(base64 "$vf" | tr -d "\\n")
    elif command -v openssl >/dev/null 2>&1; then v=$(openssl base64 -A < "$vf")
    else v=""; fi
  fi
  if [ "$sep" = 1 ]; then sep=0; else printf ','; fi
  printf '{"dir":"%s","json":"%s","mtime":%s,"view":"%s","docs":[' "$n" "$b" "$m" "$v"
  sep2=1
  for g in "$e"/*.md; do
    [ -f "$g" ] || continue
    dn=$(basename "$g" | tr -d '"\\\\')
    dm=$(stat -c %Y "$g" 2>/dev/null || stat -f %m "$g" 2>/dev/null || echo 0)
    dm=$((dm * 1000))
    ds=$(wc -c < "$g" | tr -d ' ')
    if [ "$sep2" = 1 ]; then sep2=0; else printf ','; fi
    printf '{"name":"%s","mtime":%s,"size":%s}' "$dn" "$dm" "$ds"
  done
  printf ']}'
done
printf '],"archDirs":['
sep3=1
for e in "$root"/archive/*; do
  [ -d "$e" ] || continue
  n=$(basename "$e" | tr -d '"\\\\')
  if [ "$sep3" = 1 ]; then sep3=0; else printf ','; fi
  printf '"%s"' "$n"
done
printf ']}\n'`;
// UTF-16LE base64：PowerShell -EncodedCommand 投递用（经 cmd 入口时避开其
// 引号/^/%/& 转义解析，cmd 只看到一个无特殊字符的 token）。
const B64T = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function b64Utf16(s) {
  const bytes = [];
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    bytes.push(c & 0xff, (c >> 8) & 0xff);
  }
  let out = "", buf = 0, bits = 0;
  for (const b of bytes) {
    buf = (buf << 8) | b; bits += 8;
    while (bits >= 6) { out += B64T[(buf >> (bits - 6)) & 63]; bits -= 6; }
  }
  if (bits > 0) out += B64T[(buf << (6 - bits)) & 63];
  while (out.length % 4) out += "="; // 标准 padding：-EncodedCommand 底层 Convert.FromBase64String 要求补齐
  return out;
}
// base64 → 字节 → UTF-8 解码（POSIX 扫描输出的 json 字段）。手写实现，
// 不依赖引擎内建 atob / TextDecoder（内嵌引擎可用性不确定）。
function b64Utf8(s) {
  const t = String(s ?? "").replace(/[^A-Za-z0-9+/=]/g, "");
  const bytes = [];
  let buf = 0, bits = 0;
  for (const ch of t) {
    if (ch === "=") break;
    const v = B64T.indexOf(ch);
    if (v < 0) continue;
    buf = (buf << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; bytes.push((buf >> bits) & 0xff); }
  }
  let out = "", i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    let cp, n;
    if (b < 0x80) { cp = b; n = 1; }
    else if (b < 0xe0) { cp = b & 0x1f; n = 2; }
    else if (b < 0xf0) { cp = b & 0x0f; n = 3; }
    else { cp = b & 0x07; n = 4; }
    for (let k = 1; k < n && i + k < bytes.length; k++) cp = (cp << 6) | (bytes[i + k] & 0x3f);
    i += n;
    if (cp > 0xffff) {
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    } else out += String.fromCharCode(cp);
  }
  return out;
}

const stripBom = (s) => String(s ?? "").replace(/^\uFEFF/, "");
const hm = (d) => {
  if (!d) return "—";
  const p = (n) => String(n).padStart(2, "0");
  return p(d.getHours()) + ":" + p(d.getMinutes());
};
// 时刻短显示（Date）：当天 HH:mm，跨天 M-d HH:mm。
function whenShortDate(d) {
  const now = new Date();
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  return sameDay ? hm(d) : (d.getMonth() + 1) + "-" + d.getDate() + " " + hm(d);
}
// 时间戳短格式：当天显示 HH:mm，跨天显示 M-d HH:mm（完整 ISO 串在窄面板太长）。
// 解析失败原样返回（不虚构时刻）。
function whenShort(s) {
  const d = parseWhen(s);
  if (!d) return String(s ?? "");
  return whenShortDate(d);
}
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").trim();
function dur(ms) {
  if (ms < 0) ms = 0;
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  const h = Math.floor(m / 60);
  if (h < 1) return m + "m";
  return h + "h" + String(m % 60).padStart(2, "0") + "m";
}
function parseWhen(s) {
  if (s == null) return null;
  const str = String(s).trim();
  if (!str) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return null; // 日期级精度不足（且会被按 UTC 解析出 8h 假差），不用于算时长
  const hm2 = /^(\d{1,2}):(\d{2})$/.exec(str);
  if (hm2) {
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), +hm2[1], +hm2[2], 0);
    if (now - d > 12 * 3600000) d.setTime(d.getTime() + 86400000); // 已过近一整天 → 算明天
    return d;
  }
  // 手工解析本地时间（内嵌引擎对无时区 ISO 串的 Date.parse 行为不一致）
  const iso = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(str);
  if (iso) return new Date(+iso[1], +iso[2] - 1, +iso[3], +iso[4], +iso[5], +(iso[6] ?? 0));
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}
// owner 允许单一标识符（地址或名称）；容错解析 "名称 (地址)" 混排串。
function ownerCandidates(owner) {
  const str = String(owner ?? "").trim();
  if (!str) return [];
  const out = [str];
  const paren = /\(([^)]+)\)/.exec(str);
  if (paren && paren[1].trim()) out.push(paren[1].trim());
  const first = str.split(/\s+/)[0];
  if (first && first !== str) out.push(first);
  return out;
}
function resolveOwner(owner, byAny) {
  for (const c of ownerCandidates(owner)) {
    const hit = byAny.get(c);
    if (hit) return hit;
  }
  return null;
}
// 终端所在空间名：labels["herdr.space"] 是空间 ID，需经 spaces() 查名。
// 远端终端 labels 里的空间 ID 不带机器前缀，而 spaces() 的远端空间 ID 带前缀
// ——按终端地址的机器前缀拼出第二种形态容错匹配。
function spaceNameOf(term, spaceList) {
  const sid = term?.labels?.["herdr.space"];
  if (!sid || !Array.isArray(spaceList)) return null;
  const hit = (id) => spaceList.find((sp) => sp.id === id);
  let s = hit(sid);
  if (!s) {
    const addr = String(term?.address ?? "");
    const i = addr.indexOf("/");
    if (i > 0) s = hit(addr.slice(0, i + 1) + sid);
  }
  return s ? (s.name || null) : null;
}

// ---- 空状态「编排相关代理」判定（与 spaces-orch 的代理空间识别同口径）----
// mods 之间不能 import：spaces-orch/main.js 有一份同构的 workerSets/isAgentSpace，
// 两边判据（AGENT_NAME 正则、named 语义）必须保持一致，改一处务必同步另一处。
// 契约命名：<task>-agents，重名换名 <task>-agents-2（optional/herdr.md）。
const AGENT_NAME = /-(agents)(-\d+)?$/;
// shared("orchboard.workerSpaces")（本 mod render 内发布，this.boards 含归档，已
// 全部归档的编排的 agent 空间仍在集内）→ Map(机器名或 null → Set<空间名>)。键是
// machine ?? ""（空串 = 本机），这里还原成 null 与 SpaceInfo.machine 形态对齐；
// 键不存在（从未发布，如全新机器）→ 空 Map，仅靠命名约定兜底。
function sharedWorkerSets() {
  const raw = shared("orchboard.workerSpaces");
  const out = new Map();
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw)) {
      if (!Array.isArray(v) || !v.length) continue;
      out.set(k === "" ? null : k, new Set(v.map(String)));
    }
  }
  return out;
}
// 终端 → 所属空间对象（复用 spaceNameOf 的双形态 id 容错，但返回 SpaceInfo 而
// 非名字）→ 代理空间判定：权威集命中（任何命名状态）∨ 命名约定命中（须 sp.named
// ——未命名空间的名字随首终端漂移，恰好在名为 xxx-agents 的仓库里的普通空间不该
// 被卷走）。非编排相关返回 null。
function agentSpaceOf(term, spaceList, workers) {
  const sid = term?.labels?.["herdr.space"];
  if (!sid || !Array.isArray(spaceList)) return null;
  const hit = (id) => spaceList.find((sp) => sp.id === id);
  let sp = hit(sid);
  if (!sp) {
    const addr = String(term?.address ?? "");
    const i = addr.indexOf("/");
    if (i > 0) sp = hit(addr.slice(0, i + 1) + sid);
  }
  if (!sp) return null;
  const inWorkers = workers.get(sp.machine ?? null)?.has(sp.name) ?? false;
  return (inWorkers || (sp.named === true && AGENT_NAME.test(sp.name))) ? sp : null;
}

// machines() 已知机器名单（渲染/推导时现取，免缓存陈旧）。
function knownMachines() {
  return new Set(machines().map((m) => m.name).filter(Boolean));
}
// 地址的机器前缀："vps/t3" → "vps"。须命中已知机器名单，防把普通字符串误判成机器。
function addressMachine(addr, known) {
  const s = String(addr ?? "");
  const i = s.indexOf("/");
  if (i <= 0) return null;
  const m = s.slice(0, i);
  return known.has(m) ? m : null;
}
// board 的机器归属（分组/横幅显示用，三级降级）：扫描来源机器（远端编排）→
// 步骤 owner 地址前缀 → 空间反查 SpaceInfo.machine；皆无 → null（本机）。
function boardMachine(b, known, spaceList) {
  if (b.machine) return b.machine;
  for (const s of b.steps) {
    const m = addressMachine(s.owner, known);
    if (m) return m;
  }
  const sp = spaceList.find((x) => x.name === b.space);
  return sp && sp.machine ? sp.machine : null;
}
// tag 的编排目录名：本地 tag = 目录名，远端 = 机器 + "/" + 目录。目录名不含
// "/"（Windows/POSIX 均然），首个 "/" 必是机器分隔——与 pruneStorage 的
// 来源判定同一约定。
function dirOf(tag) {
  const s = String(tag);
  const i = s.indexOf("/");
  return i >= 0 ? s.slice(i + 1) : s;
}
// 空间名匹配：精确名 ∪ 契约换名变体（重名换 <space>-2/-3…，optional/herdr.md
// 「worker 派发空间」条款）——跨机清理时他机因重名换名的派发空间不漏关。
function spaceNameMatches(name, space) {
  if (!name || !space) return false;
  if (name === space) return true;
  return name.startsWith(space) && /^-\d+$/.test(name.slice(space.length));
}
// 任务的主空间归属（仓库维度）。只信两条证据：status.json 自报的 repo，或
// 「用户亲手命名（named）、folder 精确等于 repo、且不是任何编排的 worker 派发
// 空间」的同机空间；任何父子路径包含关系一律不作依据（防父目录空间吞掉子
// 仓库、agent 空间反向吞主空间）。repo 为空 → null。
// 返回 { name, verified } | null：verified=true = 命名空间精确匹配（正常 chip）；
// false = repo 末段兜底（推导值，dim 灰字无底色，与确证值视觉可辨）。
// 第 3 参 workerByMachine（render 构建传入）：机器 → 同机所有 board 的 b.space
// 集合——一个空间只要是任何编排的 worker 派发空间，就不是任何编排的主空间。
function mainSpaceOf(b, spaceList, workerByMachine) {
  const repo = String(b.repo ?? "").trim();
  if (!repo) return null;
  // 统一斜杠再比对：手写 status.json 用 "/"、空间 folder 用 "\" 时精确匹配才可靠。
  const norm = (p) => String(p).replace(/[\\/]+$/, "").replace(/\\/g, "/").toLowerCase();
  const r = norm(repo);
  const known = knownMachines();
  const m = boardMachine(b, known, spaceList); // 归属必须同机
  const worker = workerByMachine.get(m ?? "");
  const hit = spaceList.find((sp) =>
    sp.named === true && !(worker && worker.has(sp.name)) &&
    (sp.machine ?? null) === (m ?? null) && norm(sp.folder) === r);
  if (hit && hit.name) return { name: hit.name, verified: true };
  const base = repo.split(/[\\/]/).filter(Boolean).pop();
  return base ? { name: base, verified: false } : null;
}

// ---- 视图状态跨机同步（C6）/ 复活（C0）辅助 ----
// 共享文件 board-view.json 的合法形态：{"op":"hide"|"unhide","at":毫秒,"by":设备}。
// 解析失败 / 结构不符 → null（视作无状态，文件内容损坏不致误隐藏）。
function normFileView(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const at = Number(v.at);
  if ((v.op !== "hide" && v.op !== "unhide") || !Number.isFinite(at) || at < 0) return null;
  return { op: v.op, at, by: String(v.by ?? "") };
}

export default class OrchBoard extends View {
  init(_props, cx) {
    this.boards = [];
    this.scanErr = null;
    this.scanning = false;
    this.folded = new Set();
    this.autoFolded = new Set();
    try { this.changed = JSON.parse(localStorage.getItem("orchboard.changed") ?? "{}"); } catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object") this.changed = {};
    try { this.stepSeen = JSON.parse(localStorage.getItem("orchboard.stepseen") ?? "{}"); } catch { this.stepSeen = {}; }
    if (!this.stepSeen || typeof this.stepSeen !== "object") this.stepSeen = {};
    try { this.boardSeen = JSON.parse(localStorage.getItem("orchboard.boardseen") ?? "{}"); } catch { this.boardSeen = {}; }
    if (!this.boardSeen || typeof this.boardSeen !== "object") this.boardSeen = {};
    try { this.hidden = JSON.parse(localStorage.getItem("orchboard.hidden") ?? "{}"); } catch { this.hidden = {}; }
    if (!this.hidden || typeof this.hidden !== "object") this.hidden = {};
    try { this.summaryOpen = JSON.parse(localStorage.getItem("orchboard.summaryopen") ?? "false") === true; } catch { this.summaryOpen = false; }
    try { this.showArchived = JSON.parse(localStorage.getItem("orchboard.showarchived") ?? "false") === true; } catch { this.showArchived = false; }
    // 远端机器状态：remoteBoards 机器名 → 该机 boards（tag 已带机器前缀，扫描
    // 失败时保留旧值不闪空）；machineShell 平台探测缓存（sh | powershell | pwsh |
    // ps-cmd）；machineErr 机器名 → 最近一次扫描错误。
    this.remoteBoards = new Map();
    this.machineShell = new Map();
    this.machineErr = new Map();
    // status.json 解析失败目录（B13）：键 "local" | 机器名 → 目录名数组。
    // 语义对齐 remoteBoards：来源本轮成功扫描才覆盖（成功且无坏文件则删键），
    // 扫描失败/离线保留旧值；机器从连接消失时连键清除（scanRemote）。
    this.parseErrs = new Map();
    // 坏账本「📨 请编排者修复」（B14）：fixAsk 确认框开（tag 集）、fixSent
    // tag → 送达时刻（HH:MM）、fixErr tag → 最近一次投递失败原因、fixBusy
    // 发送中防连点——全部内存态，不持久化。
    this.fixAsk = new Set();
    this.fixSent = new Map();
    this.fixErr = new Map();
    this.fixBusy = new Set();
    // 文档弹窗辅助：machineRoots 机器 → 远端编排根绝对路径（扫描带回，弹窗
    // 拼文档路径用）；docListOpen 卡片上展开的「📄 文档」列表（内存态，不持久化）。
    this.machineRoots = new Map();
    this.docListOpen = new Set();
    // 空间清理确认态（方案 D）：tag 集，内存态——归档卡点「🧹 清理空间」后
    // 卡内出确认行，确认才 space.close。
    this.cleanAsk = new Set();
    // 跨主机清理回执：tag → 回执文案（已请求数 + 离线跳过主机），内存态——
    // 执行 space.close 后显示，目标空间清空（spaces() 刷新）即撤下。
    this.cleanResult = new Map();
    // 「📨 请编排者收尾」：wrapAsk 确认框开（tag 集）、wrapSent tag → 送达时刻
    // （HH:MM）、wrapErr tag → 最近一次投递失败原因、wrapBusy 发送中防连点
    // ——与 B14 fix* 同模式的内存态，不持久化。
    this.wrapAsk = new Set();
    this.wrapSent = new Map();
    this.wrapErr = new Map();
    this.wrapBusy = new Set();
    // workerByMachine 的发布缓存（spaces-orch 消费）：JSON 串不变不重写 shared。
    this.workerPublished = null;
    // done 步骤折叠展开态（B4）：内存态不持久化，默认全部收起。
    this.doneOpen = new Set();
    // 空状态「编排相关代理」折叠态：内存态不持久化，默认收起（与 doneOpen 同模式）。
    this.fallbackAgentsOpen = false;
    // 设备标识（C6）：共享视图状态 board-view.json 的 by 字段，本机随机生成一次。
    try { this.deviceId = localStorage.getItem("orchboard.device") ?? ""; } catch { this.deviceId = ""; }
    if (!this.deviceId) {
      this.deviceId = "d" + Math.random().toString(36).slice(2, 10);
      try { localStorage.setItem("orchboard.device", this.deviceId); } catch {}
    }
    // 视图状态跨机同步（C6）：viewPending tag → 待补写的共享状态（离线/失败暂存，
    // 机器恢复 ready 后随扫描补写）；viewInFlight 在途防重复投递。overlay 即
    // this.hidden（旧格式 1 → {hide, at:0}，normLocalView 兼容）。
    this.viewPending = new Map();
    this.viewInFlight = new Set();
    // 磁盘 archive/ 目录名名单（C5）："local" | 机器 → 名单，来源本轮成功扫描才覆盖。
    this.archDirs = new Map();
    // 本轮连接着但 layout 非 ready 的机器（C2 顶部提示行，每轮 scanRemote 重算）。
    this.pendingMachines = [];
    // 代理复活标记（C0）：tag → 上次复活时的工作代理地址集。同一批代理持续工作
    // 不重复触发（防 ✕ 后立即弹回），新 tab 重派（新地址）才再次复活。内存态。
    this.agentRevive = {};
    // 空状态「请编排者记账」（C1）：ask/sent/err/busy 四件套，键 = 空间组键，
    // 与 B14 fix* 同构的内存态。
    this.nudgeAsk = new Set();
    this.nudgeSent = new Map();
    this.nudgeErr = new Map();
    this.nudgeBusy = new Set();
    // 汇总行跳转（汇总面板行 → 编排卡）：scrollHandle 挂 board-scroll 容器；
    // sectionIndex 记录 tag → board-scroll 直接子元素索引（render 每轮重建）；
    // highlightTag/highlightUntil 跳转高亮窗口（2 秒，内存态）。
    // ScrollHandle 是宿主包装对象（{ new: () => ScrollHandle }），用 .new() 工厂创建。
    this.scrollHandle = ScrollHandle.new();
    this.sectionIndex = new Map();
    this.highlightTag = null;
    this.highlightUntil = 0;
    // 第 0 步探测（B7 / P1-12，纯观测不改行为，内存态不落盘）：since 数值性、
    // 渲染恢复（面板隐藏 ≥5 分钟后 render 是否被调用）、隐藏窗口内 timer 触发数。
    this.probe = { sinceNum: 0, sinceNull: 0, sinceSeen: false, ticks: 0,
      ticksAtRender: 0, lastRender: 0, gapSeen: false, gapTicks: null };
    // 注册标题栏"看板"面板按钮（tabs-orch 按 workspace.panels 渲染 Files/Changes/看板）。
    try {
      const panels = shared("workspace.panels");
      const list = Array.isArray(panels) ? panels : ["files", "changes"];
      if (!list.includes("orchboard")) setShared("workspace.panels", list.concat(["orchboard"]));
    } catch {}
    cx.spawn(async (cx) => {
      for (;;) {
        await this.scan().catch(() => {});
        cx.notify();
        try { await watchFolder(home() + "/.opencode/orchestration"); } catch { return; }
      }
    });
    cx.timer.every(15000, (cx) => {
      this.probe.ticks++; // 探测 ③：timer 回调计数（面板隐藏期间是否仍在触发）
      this.track(Date.now()); // B7：采样不依赖渲染（与 render 内调用幂等）
      this.scan().then(() => cx.notify()).catch(() => {});
    });
  }

  safeParse(s) {
    try { return JSON.parse(stripBom(s)); } catch { return null; }
  }

  normalize(data, tag, mtime, machine) {
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    const steps = (Array.isArray(data.steps) ? data.steps : []).map((s, i) => ({
      id: s && s.id != null ? String(s.id) : String(i + 1),
      title: s && s.title != null ? String(s.title) : "(未命名步骤)",
      owner: s && s.owner != null ? String(s.owner) : null,
      owner_role: s && s.owner_role != null ? String(s.owner_role) : "worker",
      state: s && STEP_STATES.includes(s.state) ? s.state : "pending",
      started_at: s && s.started_at != null ? String(s.started_at) : null,
      finished_at: s && s.finished_at != null ? String(s.finished_at) : null,
      eta: s && s.eta != null ? String(s.eta) : null,
      note: s && s.note != null ? String(s.note) : "",
      contract: s && s.contract != null ? String(s.contract) : null,
    }));
    const agentsList = (Array.isArray(data.agents) ? data.agents : []).filter((a) => a && a.address).map((a) => ({
      address: String(a.address),
      role: a.role != null ? String(a.role) : "worker",
    }));
    return {
      tag: tag ?? "",
      machine: machine ?? null,
      task: data.task != null ? String(data.task) : tag ?? "未命名编排",
      repo: data.repo != null ? String(data.repo) : "",
      space: data.space != null ? String(data.space) : "",
      orchestrator: data.orchestrator != null ? String(data.orchestrator) : "",
      started_at: data.started_at != null ? String(data.started_at) : null,
      updated: data.updated != null ? String(data.updated) : "",
      overall: data.overall != null ? String(data.overall) : "none",
      overall_text: data.overall_text != null ? String(data.overall_text) : "",
      escalate_at: data.escalate_at != null ? String(data.escalate_at) : null,
      mtime: Number.isFinite(mtime) && mtime > 0 ? mtime : null,
      steps,
      agents: agentsList,
    };
  }

  async scan() {
    if (this.scanning) return;
    this.scanning = true;
    try {
      const file = props()?.file;
      if (file) {
        const txt = (await readTextFile(file).catch(() => null)) ?? "";
        const b = this.normalize(this.safeParse(txt), file, undefined, null);
        this.boards = b ? [b] : [];
        this.scanErr = b ? null : "status.json 不存在或不是 JSON 对象: " + file;
        this.autoFold();
        return;
      }
      // 本地编排根（PowerShell，root 由脚本内 $HOME 解析，与远端共用同一脚本）。
      let localBoards = [];
      const liveBySource = new Map(); // 来源("local" | 机器名) → 活 tag 集；仅本轮成功且自洽的来源收录
      const r = await exec("powershell", ["-NoProfile", "-Command", PS_SCAN]).catch(() => null);
      if (!r || r.code !== 0) {
        this.scanErr = r ? (r.stderr || "扫描失败") : "exec 不可用";
      } else {
        this.scanErr = null;
        const parsed = this.parseRows(r.stdout, null);
        localBoards = parsed.boards;
        // 修剪守卫：dirs 数组缺失（null）跳过；目录清空却仍读到 status.json 行
        // （枚举自相矛盾 = 瞬时失败，如 dirs=[null]）跳过。真空根（全删）正常清。
        if (parsed.dirNames !== null && !(parsed.dirNames.length === 0 && parsed.hasJson))
          liveBySource.set("local", new Set(parsed.dirNames));
        if (parsed.badDirs.length) this.parseErrs.set("local", parsed.badDirs);
        else this.parseErrs.delete("local");
        if (parsed.archDirs) this.archDirs.set("local", parsed.archDirs);
      }
      // 远端机器并行扫描（单机失败记 machineErr，不影响本地与他机）。
      await this.scanRemote(liveBySource);
      const remote = [];
      for (const list of this.remoteBoards.values()) remote.push(...list);
      this.boards = [...localBoards, ...remote].sort((a, b) =>
        (PRIO[b.overall] ?? 0) - (PRIO[a.overall] ?? 0) ||
        String(b.updated).localeCompare(String(a.updated)));
      // 视图状态 LWW 调解（C6）：文件与本地 overlay 取较新操作；本地较新补写
      // 共享文件（含旧格式迁移），文件较新采纳——✕/↩ 在多机之间 ≤ 一轮扫描收敛。
      this.reconcileViews();
      // 补写离线期间积压的视图状态：仅当来源机器 ready（local 恒试）；目录已
      // 消失且无隐藏键的积压直接丢弃。
      const readyNow = new Set(machines().filter((m) => m.layout === "ready").map((m) => m.name).filter(Boolean));
      for (const [ptag, pst] of [...this.viewPending]) {
        const pi = ptag.indexOf("/");
        const pmachine = pi >= 0 ? ptag.slice(0, pi) : null;
        if (pmachine && !readyNow.has(pmachine)) continue;
        if (!this.boards.some((b) => b.tag === ptag) && !this.hidden[ptag]) { this.viewPending.delete(ptag); continue; }
        this.pushViewSafe(ptag, pst).catch(() => {});
      }
      // localStorage 修剪：只动「本轮成功扫描且枚举自洽」来源的键，未扫来源不动。
      if (liveBySource.size > 0) this.pruneStorage(liveBySource);
      this.autoFold();
    } finally { this.scanning = false; }
  }

  // 扫描输出 → boards：{dirs, rows} JSON（PS 原生 / POSIX base64 行格式共用）。
  // dirNames null = 未确认拿到 dirs 数组（解析失败/旧形态）；hasJson 供修剪守卫。
  // 远端 board 的 tag 加机器前缀（<机器>/<目录>）→ localStorage 键按机器隔离。
  parseRows(out, machine, b64json) {
    let rows = [];
    let dirNames = null;
    let v = null;
    try {
      v = this.safeParse(out || "{}");
      if (v && !Array.isArray(v) && typeof v === "object" && Array.isArray(v.dirs)) {
        dirNames = v.dirs.filter((x) => x != null && x !== "").map(String);
        rows = Array.isArray(v.rows) ? v.rows : v.rows ? [v.rows] : [];
      } else {
        rows = Array.isArray(v) ? v : v ? [v] : [];
      }
    } catch { rows = []; }
    const hasJson = rows.some((x) => x && x.json);
    const tag = (d) => (machine ? machine + "/" + d : String(d));
    // badDirs（B13/B14）：status.json 存在但 safeParse/normalize 失败的目录
    // （JSON 语法断裂 / 不是对象）。此前静默丢弃 → 编排整卡隐形；现收集
    // {dir, orch, task}——orch/task 用宽松正则从坏文本里抠（断点通常在 steps
    // 深处，头部字段完好），供错误行「📨 请编排者修复」定位投递目标。坏目录
    // 仍在 dirNames 名单里——修剪守卫以扫描枚举为准，localStorage 键照常存活。
    const badDirs = [];
    const pick = (raw, key) => {
      const m = new RegExp('"' + key + '"\\s*:\\s*"([^"]*)"').exec(raw);
      return m ? m[1].trim() : null;
    };
    const boards = rows.filter((x) => x && x.json)
      .map((x) => {
        const raw = b64json ? b64Utf8(x.json) : String(x.json ?? "");
        const b = this.normalize(this.safeParse(raw), tag(x.dir), x.mtime, machine ?? null);
        if (!b) {
          badDirs.push({ dir: String(x.dir), orch: pick(raw, "orchestrator"), task: pick(raw, "task") });
          return null;
        }
        b.docs = Array.isArray(x.docs) ? x.docs : [];
        // 共享视图状态（C6）：POSIX 扫描 base64 携带，PS 原生字符串；损坏 → null。
        const viewRaw = x.view ? (b64json ? b64Utf8(x.view) : String(x.view)) : null;
        b.view = viewRaw ? this.normFileView(this.safeParse(viewRaw)) : null;
        return b;
      })
      .filter(Boolean);
    const archDirs = Array.isArray(v && v.archDirs)
      ? v.archDirs.filter((x) => x != null && x !== "").map(String)
      : null;
    return { boards, dirNames, hasJson, badDirs, root: v && typeof v.root === "string" ? v.root : null, archDirs };
  }

  // 远端扫描调度：machines() 枚举，仅 layout:"ready" 纳入；离线/加载中的机器
  // 清平台探测缓存（恢复 ready 后重探）并保留旧 boards（渲染按离线警示）；
  // 机器从连接消失则其 boards 与错误一并清除。
  async scanRemote(liveBySource) {
    const ms = machines();
    const listed = new Set(ms.map((m) => m.name).filter(Boolean));
    this.pendingMachines = [];
    for (const k of [...this.remoteBoards.keys()]) if (!listed.has(k)) this.remoteBoards.delete(k);
    for (const k of [...this.machineErr.keys()]) if (!listed.has(k)) this.machineErr.delete(k);
    for (const k of [...this.parseErrs.keys()]) if (k !== "local" && !listed.has(k)) this.parseErrs.delete(k);
    for (const k of [...this.archDirs.keys()]) if (k !== "local" && !listed.has(k)) this.archDirs.delete(k);
    const jobs = [];
    for (const m of ms) {
      if (!m.name) continue;
      // 非 ready：清缓存保留旧 boards，记入 pendingMachines（C2 顶部提示行——
      // 此前静默跳过，远端账本缺失无从察觉）。
      if (m.layout !== "ready") { this.machineShell.delete(m.name); this.machineErr.delete(m.name); this.pendingMachines.push(m.name); continue; }
      jobs.push(this.scanMachine(m.name, liveBySource));
    }
    if (jobs.length) await Promise.allSettled(jobs);
  }

  async scanMachine(name, liveBySource) {
    try {
      let shell = this.machineShell.get(name);
      if (!shell) {
        shell = await this.probeMachine(name);
        if (!shell) { this.machineErr.set(name, "无可用执行入口（sh / powershell / pwsh / cmd 均失败）"); return; }
        this.machineShell.set(name, shell);
      }
      const opts = { on: name, timeout: 20000 };
      let r = null;
      if (shell === "sh") r = await exec("sh", ["-c", SH_SCAN], opts).catch(() => null);
      else if (shell === "ps-cmd") r = await exec("cmd", ["/c", "powershell", "-NoProfile", "-EncodedCommand", b64Utf16(PS_SCAN)], opts).catch(() => null);
      else r = await exec(shell, ["-NoProfile", "-Command", PS_SCAN], opts).catch(() => null);
      if (!r || r.code !== 0) {
        this.machineErr.set(name, r ? (r.stderr || "exit " + r.code) : "exec 失败（不可达或超时）");
        return;
      }
      const parsed = this.parseRows(r.stdout, name, shell === "sh");
      // 修剪守卫同本地：dirs 缺失跳过；目录清空却仍读到行（自相矛盾）跳过。
      if (parsed.dirNames !== null && !(parsed.dirNames.length === 0 && parsed.hasJson))
        liveBySource.set(name, new Set(parsed.dirNames.map((d) => name + "/" + d)));
      if (parsed.root) this.machineRoots.set(name, parsed.root); // 弹窗读远端文档用
      if (parsed.archDirs) this.archDirs.set(name, parsed.archDirs); // C5 磁盘归档名单
      this.remoteBoards.set(name, parsed.boards);
      if (parsed.badDirs.length) this.parseErrs.set(name, parsed.badDirs);
      else this.parseErrs.delete(name);
      this.machineErr.delete(name);
    } catch (e) {
      this.machineErr.set(name, String((e && e.message) || e));
    }
  }

  // 平台探测：sh（POSIX 必有）→ powershell / pwsh（Windows 直接入口）→
  // cmd /c powershell -EncodedCommand（PowerShell 存在但直接入口失败，
  // 如 exec 经 cmd 转发的环境）。全失败返回 null（该机记扫描错误）。
  async probeMachine(name) {
    const tries = [
      ["sh", ["-c", "uname"]],
      ["powershell", ["-NoProfile", "-Command", "1"]],
      ["pwsh", ["-NoProfile", "-Command", "1"]],
    ];
    for (const [cmd, args] of tries) {
      try {
        const r = await exec(cmd, args, { on: name, timeout: 10000 });
        if (r.code === 0) return cmd;
      } catch {}
    }
    try {
      const r = await exec("cmd", ["/c", "powershell", "-NoProfile", "-EncodedCommand", b64Utf16("1")], { on: name, timeout: 10000 });
      if (r.code === 0) return "ps-cmd";
    } catch {}
    return null;
  }

  autoFold() {
    for (const b of this.boards) {
      if (b.overall === "done" && !this.autoFolded.has(b.tag)) {
        this.autoFolded.add(b.tag);
        this.folded.add(b.tag);
      }
    }
  }

  // localStorage 修剪：按「本轮成功扫描来源的活 tag 集」清理（scan 成功后调用，
  // liveBySource: "local" | 机器名 → 活 tag 集；本地 tag = 目录名，远端 = 机器/目录）。
  // 本地目录名不含 "/"，远端 tag 恰含一个 "/" → 键归属来源可从键本身判定；
  // 所属来源本轮未成功扫描时键保留不动（严禁全量误删）。stepSeen 键 = tag +
  // "/" + 步骤 id → 取最后一个 "/" 之前的部分还原 tag。
  pruneStorage(liveBySource) {
    const sourceOf = (t) => (String(t).indexOf("/") >= 0 ? String(t).slice(0, String(t).indexOf("/")) : "local");
    const tagAlive = (t) => {
      const set = liveBySource.get(sourceOf(t));
      return set ? set.has(String(t)) : true;
    };
    const filt = (obj, alive) => {
      const out = {};
      let dirty = false;
      for (const [k, v] of Object.entries(obj)) {
        if (alive(k)) out[k] = v; else dirty = true;
      }
      return dirty ? out : null;
    };
    const s = filt(this.stepSeen, (k) => {
      const i = String(k).lastIndexOf("/");
      return i < 0 ? true : tagAlive(String(k).slice(0, i));
    });
    const b = filt(this.boardSeen, tagAlive);
    const h = filt(this.hidden, tagAlive);
    if (s) { this.stepSeen = s; try { localStorage.setItem("orchboard.stepseen", JSON.stringify(s)); } catch {} }
    if (b) { this.boardSeen = b; try { localStorage.setItem("orchboard.boardseen", JSON.stringify(b)); } catch {} }
    if (h) { this.hidden = h; try { localStorage.setItem("orchboard.hidden", JSON.stringify(h)); } catch {} }
  }

  // 同编排跨机家族（含归档）：编排目录名一致 ∪ worker 派发空间名一致。契约
  // 规定编排根为 <仓库>-<任务>、派发空间为 <task>-agents，同一编排跨机同名；
  // 交叉管理下同编排的账本 / 派发空间分布在多台机器，关闭与清理须整族生效。
  relatedBoards(b) {
    const dir = dirOf(b.tag);
    return this.boards.filter((x) =>
      dirOf(x.tag) === dir || (!!b.space && !!x.space && x.space === b.space));
  }

  // "最后动静"取值链：updated → 组内最晚 finished_at → 文件 mtime → boardSeen 首见。
  lastActivity(b) {
    const u = parseWhen(b.updated);
    if (u) return u.getTime();
    let latest = null;
    for (const s of b.steps) {
      const f = parseWhen(s.finished_at);
      if (f && (latest === null || f.getTime() > latest)) latest = f.getTime();
    }
    if (latest !== null) return latest;
    if (b.mtime) return b.mtime;
    const seen = this.boardSeen[b.tag];
    return seen != null ? seen : null;
  }

  // 分档（每次渲染幂等计算，不持久化）：
  //   null      正常
  //   "lost"    未 done 且 >48h —— 失联标记（灰化 + chip + 警示行，仍显示在清单）
  //   "exit"    done 且 >48h —— 退出 → 归档区
  //   "exit-lost" 未 done 且 >14 天 —— 退出 → 归档区
  // waiting-user 豁免 48h 失联标记（用户离开多日、编排者正常等待不是失联）；
  // 14 天退出线不豁免；wrapping-up 超 48h 仍标失联（收尾不该停这么久）。
  // 豁免失联标记 ≠ 不能关：waiting-user / wrapping-up 卡的 ✕ 手动退出由
  // banner 的 canHide 放开（B12，wrapping-up 不等 48h 失联线）——用户拍
  // 「了结」即隐藏进归档区，↩ 可召回。
  classify(b, now) {
    const last = this.lastActivity(b);
    if (last == null) return null;
    const since = now - last;
    if (b.overall === "done") return since > EXIT_MS ? "exit" : null;
    if (since > LOST_EXIT_MS) return "exit-lost";
    if (b.overall === "waiting-user") return null;
    if (since > LOST_MARK_MS) return "lost";
    return null;
  }

  track(now) {
    let dirty = false;
    for (const a of agents()) {
      const s = a.status === "done" ? "idle" : a.status;
      const c = this.changed[a.address];
      if (!c || c.s !== s) { this.changed[a.address] = { s, at: now }; dirty = true; }
    }
    if (dirty) { try { localStorage.setItem("orchboard.changed", JSON.stringify(this.changed)); } catch {} }
  }

  // 第 0 步探测（B7 / P1-12，只记录不改变行为；结果经 console 输出，运行期可查）：
  //   ① agents()[i].since 是否为数值（本机 + 远端，首次观测即记，此后不变）；
  //   ② 面板隐藏 ≥5 分钟后 render 是否被调用（渲染恢复即 gapSeen）；
  //   ③ 隐藏窗口内 timer 回调触发次数（期望 ≥15；0 = timer 对隐藏视图暂停）。
  probeRender(now) {
    const p = this.probe;
    try {
      if (!p.sinceSeen) {
        const list = agents();
        if (list.length) {
          let num = 0, nul = 0;
          for (const a of list) {
            const s = /** @type {Record<string, any>} */ (a).since; // 仓库 d.ts 未声明，any 读取
            if (typeof s === "number" && s > 0) num++; else nul++;
          }
          p.sinceNum = num;
          p.sinceNull = nul;
          p.sinceSeen = true;
          console.log("[orch-board 探测①] agents().since 数值 " + num + " 个 / 非数值（含 null/缺失）" + nul + " 个");
        }
      }
      if (p.lastRender > 0 && now - p.lastRender >= 300000 && !p.gapSeen) {
        p.gapSeen = true;
        p.gapTicks = p.ticks - p.ticksAtRender;
        console.log("[orch-board 探测②③] 渲染中断 " + Math.round((now - p.lastRender) / 60000) +
          " 分钟后恢复（面板曾被隐藏）；中断期间 timer 触发 " + p.gapTicks + " 次（≥15 = 隐藏期间持续采样）");
      }
    } catch {}
    p.lastRender = now;
    p.ticksAtRender = p.ticks;
  }

  idleFor(addr, now) {
    // idle 时长优先取核心自报 since（状态最近一次变化的时刻，面板隐藏期间也
    // 真实流逝；旧核心/远端为 null）→ 回退本地 changed 表（面板可见期间采样）。
    const a = agents().find((x) => x.address === addr);
    const since = a ? /** @type {Record<string, any>} */ (a).since : null;
    if (typeof since === "number" && since > 0 && (a.status === "idle" || a.status === "done"))
      return Math.max(0, now - since);
    const c = this.changed[addr];
    return c && c.s === "idle" ? now - c.at : 0;
  }

  // owner 是否有 live 且 working 的子终端（owner 标识符经 ownerCandidates 归一化
  // 后与终端 parent 比对；本机裸 id、远端带机器名，映射不上就当不匹配——宁漏报
  // 不误报）：有则 owner 的 idle 是「派发后在等」而非停滞，不提示空闲。
  childWorking(addr) {
    const cands = ownerCandidates(addr);
    for (const x of terminals()) {
      if (x.state !== "live" || (x.status ?? null) !== "working") continue;
      const p = String(x.parent ?? "");
      if (p && cands.includes(p)) return true;
    }
    return false;
  }

  // 步骤时长：active/blocked 优先用记录的 started_at（必须含时刻）；
  // 日期级/缺失 → 本地首见观测估算（带 ~，诚实标注为估算）。
  stepElapsed(b, s, now) {
    if (s.state === "done") {
      const a = parseWhen(s.started_at), f = parseWhen(s.finished_at);
      return a && f && f >= a ? "耗时 " + dur(f - a) : "";
    }
    if (s.state !== "active" && s.state !== "blocked") return "";
    const prefix = s.state === "blocked" ? "已阻塞 " : "已执行 ";
    const start = parseWhen(s.started_at);
    if (start) {
      let diff = now - start;
      if (diff < -60000) diff += 86400000; // 跨夜：HH:mm 被解析成今天未来时刻 → 实为昨天
      return prefix + dur(diff);
    }
    const key = b.tag + "/" + s.id;
    let at = this.stepSeen[key], seeded = false;
    if (at == null) { at = now; this.stepSeen[key] = at; seeded = true; }
    if (seeded) { try { localStorage.setItem("orchboard.stepseen", JSON.stringify(this.stepSeen)); } catch {} }
    return "~" + prefix + dur(now - at);
  }

  // eta 支持：绝对时刻（HH:mm/完整时间戳）或时长式（"N 分钟" 相对 started_at 折算）。
  etaTime(s) {
    const direct = parseWhen(s.eta);
    if (direct) return direct;
    const m = /([0-9.]+)\s*(分钟|小时|h|m)/.exec(String(s.eta ?? ""));
    if (m) {
      const start = parseWhen(s.started_at);
      if (start) return new Date(start.getTime() + Number(m[1]) * (m[2] === "小时" || m[2] === "h" ? 3600000 : 60000));
    }
    return null;
  }

  // 任务墙钟起点（三级降级）：顶层 started_at（含时刻）→ 最早可解析步骤 started_at
  // → 本地首见观测（estimated=true，显示带 ~）。并行步骤永不相加。
  taskStart(b, now) {
    const direct = parseWhen(b.started_at);
    if (direct) return { start: direct, estimated: false };
    let earliest = null;
    for (const s of b.steps) {
      const t = parseWhen(s.started_at);
      if (t && (earliest === null || t < earliest)) earliest = t;
    }
    if (earliest) return { start: earliest, estimated: false };
    let seen = this.boardSeen[b.tag], seeded = false;
    if (seen == null) { seen = now; this.boardSeen[b.tag] = seen; seeded = true; }
    if (seeded) { try { localStorage.setItem("orchboard.boardseen", JSON.stringify(this.boardSeen)); } catch {} }
    return { start: new Date(seen), estimated: true };
  }

  // 汇总面板迷你进度条：56×4 圆角槽，done 比例填充；blocked 步以提示色区分剩余段。
  miniBar(t, doneN, blockedN, total) {
    const w = 56;
    const segs = [];
    if (total > 0) {
      const doneW = Math.round((doneN / total) * w);
      if (doneW > 0) segs.push(div().w(doneW).h_full().flex_none().bg(t.done ?? t.dim));
      // 组内存在 blocked 步时，done 段之后的剩余整段以 t.blocked 标红提示
      if (blockedN > 0 && doneW < w) segs.push(div().w(w - doneW).h_full().flex_none().bg(t.blocked));
    }
    return h_flex().w(w).h(4).flex_none().rounded(2).overflow_hidden().bg(t.dim + "33").children(segs);
  }

  // 任务是否处于"实际停止推进"的状态：等待用户决定 / 收尾 / 失联标记。
  // 暂停态的任务时长冻结到「最后动静」（lastActivity 取值链），不再随墙钟跳动。
  taskPaused(b, now) {
    if (b.overall === "waiting-user" || b.overall === "wrapping-up") return true;
    return this.classify(b, now) === "lost";
  }

  glyph(t, st) {
    if (st === "working") return svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900);
    if (st === "blocked") return div().size(8).mt(4).flex_none().rounded(4).bg(t.blocked);
    if (st === "done") return div().size(8).mt(4).flex_none().rounded(4).bg(t.done ?? t.dim);
    if (st === "idle") return div().size(8).mt(4).flex_none().rounded(4).border(1.5).border_color(t.idle ?? t.dim);
    return div().size(8).mt(4).flex_none().rounded(4).bg(t.dim + "55");
  }

  chip(t, text, color) {
    return div().flex_none().px(6).h(18).rounded(5).bg(color + "26").text_size(11).font_semibold()
      .text_color(color).flex().items_center().child(text);
  }

  stepGlyph(t, s) {
    if (s.state === "done") return div().size(9).mt(4).flex_none().rounded(3).bg(t.done ?? t.dim);
    if (s.state === "active") return svg("mods/workspace-chrome/spinner.svg").size(12).mt(3).flex_none().text_color(t.working).spin(900);
    if (s.state === "blocked") return div().size(9).mt(4).flex_none().rounded(3).bg(t.blocked);
    return div().size(9).mt(4).flex_none().rounded(3).border(1.5).border_color(t.dim + "88");
  }

  stepRow(t, b, s, byAny, now, ready, known) {
    const orchFallback = /^orchestrator$/i.test(s.owner ?? "") && b.orchestrator ? b.orchestrator : null;
    const term = s.owner ? (resolveOwner(s.owner, byAny) ?? (orchFallback ? byAny.get(orchFallback) : null)) : null;
    const live = term && term.state === "live";
    const ownerSt = live ? (term.status ?? "unknown") : null;
    const elapsed = this.stepElapsed(b, s, now);
    const active = s.state === "active";
    const addr = term ? (term.address ?? s.owner) : s.owner;
    const wm = addressMachine(addr, known) ?? addressMachine(s.owner, known);
    const offline = !!wm && ready && !ready.has(wm);
    // 主机离线由组头横幅统一警示（N-7 去重），步骤行不再重复「主机 X 离线」。
    const boardOffline = !!b.machine && ready && !ready.has(b.machine);

    // owner idle 提示（B7）：仅未完成步骤（复审 L3/R2：done 早已完成不存在
    // 「待记账」，展开时不得显示「空闲 Xm」；pending/blocked/active 走原逻辑，
    // blocked 的 owner 空闲恰是需关注信号）；waiting-task 的长任务在后台跑，
    // owner idle 是预期，不提示；超阈值且子终端在干活也不提示（宁漏报不误报）。
    const idleMs = live && ownerSt === "idle" && s.state !== "done" && b.overall !== "waiting-task"
      ? this.idleFor(term.address ?? s.owner, now) : 0;
    const showIdle = idleMs > 0 && !(idleMs > STALE_MS && this.childWorking(term.address ?? s.owner));
    // 状态词中文（B9）：working→🔄 工作中 / idle→空闲 Xm / blocked→受阻 /
    // done→完成 / 其余→未知；waiting-task 的 idle 不显示。
    let stWord = null;
    if (live) {
      if (ownerSt === "working") stWord = "🔄 工作中";
      else if (ownerSt === "idle") stWord = showIdle ? "空闲 " + dur(idleMs) : null;
      else if (ownerSt === "blocked") stWord = "受阻";
      else if (ownerSt === "done") stWord = "完成";
      else stWord = "未知";
    }

    // 行2: 负责人 · 角色 · 状态词 · 主机 · 时长 · 契约（flex_wrap 装不下即折行，
    // 不再溢出裁切）；turn N 与空闲说明、完整 owner 地址合并进行 2 tooltip。
    const line2 = [];
    if (s.owner) line2.push("负责人: " + s.owner);
    else line2.push("待派发");
    line2.push(s.owner_role || "worker"); // role 去 chip，行内灰字（B4/B9）
    if (wm && live && !String(s.owner).startsWith(wm + "/")) line2.push("主机 " + wm);
    if (!live && s.owner && (active || s.state === "blocked") && !boardOffline)
      line2.push("负责人终端未找到");
    const line2Parts = [
      div().flex_none().text_size(11).text_color(!s.owner || !term ? t.dim : t.muted).child(line2.join(" · ")),
      // 空闲提示（B7）：灰色短词，完整说明并入行 2 tooltip。
      ...(stWord ? [div().flex_none().text_size(11).text_color(t.dim).child(stWord)] : []),
      ...(elapsed ? [div().flex_none().text_size(11).text_color(active ? t.working : t.muted).child(elapsed)] : []),
      ...(s.contract ? [h_flex().flex_none().items_center().rounded(4).px(4)
        .id("ct-" + b.tag + "-" + s.id)
        .on_mouse_down("left", (e, cx) => cx.stop_propagation())
        .on_click((_e, ccx) => this.openDoc(b, s.contract))
        .hover((el) => el.bg(t.hover))
        .child(div().text_size(11).text_color(t.muted).child("📄 契约"))] : []),
    ];
    // 行 2 tooltip（r-2）：合并 B4/B6/B7 三项——turn N · 空闲时长与说明 · 完整 owner 地址。
    const tipBits = [];
    if (term && typeof term.turn === "number") tipBits.push("turn " + term.turn);
    if (showIdle) tipBits.push("负责人空闲 " + dur(idleMs) + (idleMs > STALE_MS ? "，可能已完成待记账" : ""));
    if (s.owner && addr) tipBits.push(String(addr));
    const tip = tipBits.join(" · ");
    let el2 = line2Parts.length > 1
      ? h_flex().flex_1().min_w(0).gap(6).flex_wrap().children(line2Parts)
      : line2Parts[0];
    if (el2 && tip) el2 = el2.tooltip(tip);

    // 行3: ETA（超时红标）+ note（折行）
    const etaTime = active || s.state === "blocked" ? this.etaTime(s) : null;
    const over = etaTime && now > etaTime;
    const bits = [];
    if (s.eta) bits.push(over ? "已超 ETA " + dur(now - etaTime) : "ETA " + s.eta);
    if (s.note) bits.push(s.note);

    return v_flex()
      .id("step-" + b.tag + "-" + s.id)
      .w_full().px(10).pt(5).pb(5).gap(2).rounded(8)
      .when(active, (el) => el.bg(t.working + "14"))
      .hover((el) => el.bg(t.hover))
      .on_click(() => { if (term && !offline) run("terminal.peek", { terminal: addr }); })
      .children([
        h_flex().gap(8).children([
          this.stepGlyph(t, s),
          // 标题单行截断（B4）；role chip 移除，角色在行 2 行内灰字。
          div().flex_1().min_w(0).text_size(12).text_color(active ? t.foreground : t.muted).truncate()
            .when(active, (el) => el.font_semibold().text_color(t.foreground))
            .child(s.id + ". " + s.title),
        ]),
        el2,
        ...(bits.length ? [div().flex_1().text_size(11).text_color(over ? t.blocked : t.muted).child(bits.join(" · "))] : []),
      ]);
  }

  banner(t, b, byAny, spaceList, now, cx, opts = {}) {
    const ro = opts.readonly === true; // 归档区只读横幅：无折叠交互
    const lost = opts.cls === "lost";  // 失联标记：chip + 灰化
    const alertCount = opts.alertCount ?? 0; // red 告警条数（折叠态 ⚠ N 仍显示）
    const hint = opts.hint ?? null; // 归档只读卡的交叉提示（C4：已关闭/已归档但仍有动静）
    const manuallyHidden = !!this.hidden[b.tag];
    const o = OVERALL[b.overall];
    const label = o ? o.label : b.overall === "none" ? "无语义状态" : b.overall;
    const c = ro ? t.dim : o ? (t[o.key] ?? t.dim) : t.dim;
    const total = b.steps.length;
    const doneN = b.steps.filter((s) => s.state === "done").length;
    const blockedN = b.steps.filter((s) => s.state === "blocked").length;
    const orch = b.orchestrator ? byAny.get(b.orchestrator) : null;
    const orchAgent = b.orchestrator ? agents().find((a) => a.address === b.orchestrator) : null;
    const orchSpace = spaceNameOf(orch, spaceList) ?? (orchAgent ? orchAgent.space_name : null);
    // 任务墙钟时长（从该任务开始；并行步骤不相加）。暂停态（等用户/收尾/失联）
    // 冻结到「最后动静」，不再随墙钟跳动。
    const ts = this.taskStart(b, now);
    let taskDur;
    if (b.overall === "done") {
      let end = null;
      for (const s of b.steps) {
        const f = parseWhen(s.finished_at);
        if (f && (end === null || f > end)) end = f;
      }
      taskDur = end ? (ts.estimated ? "~任务耗时 " : "任务耗时 ") + dur(end - ts.start)
                    : "~任务已进行 " + dur(now - ts.start) + "（已完成）";
    } else if (this.taskPaused(b, now)) {
      const end = this.lastActivity(b);
      taskDur = (ts.estimated ? "~已进行 " : "已进行 ") + dur((end ?? now) - ts.start);
    } else {
      taskDur = (ts.estimated ? "~任务已进行 " : "任务已进行 ") + dur(now - ts.start);
    }
    // 位置信息（B3）：全文（repo 完整路径 · 主机 · 编排者 · worker 空间）挂
    // 卡头行 2 的 tooltip；展开态的短版位置行（repo 末 1-2 段）由 section 渲染
    // 在步骤清单之后；卡头不再重复「worker 空间」（组头已有）。升级时限不再
    // 常驻显示——超限由 red 告警提示。
    const whereFull = [
      b.repo || null,
      b.machine ? "主机 " + b.machine : null,
      b.orchestrator ? "编排者 " + b.orchestrator + (orchSpace ? "（" + orchSpace + "）" : "") : null,
      b.space && b.space !== orchSpace ? "worker 空间 " + b.space : null,
    ].filter(Boolean).join(" · ");
    const folded = ro ? false : this.folded.has(b.tag);
    const titleColor = ro ? t.dim : lost ? t.muted : t.foreground;
    // 项目段（B1/B2 三态）：确证 → chip；推导（repo 末段兜底）→ dim 灰字无底色，
    // 与确证视觉可辨；repo 空 → 「未标注」dim（仅活动清单显示一次，全卡不重复；
    // 归档区 repo 空不显示——C5）。
    const mainSpace = b.mainSpace ?? null;
    const projEl = mainSpace && mainSpace.verified ? this.chip(t, mainSpace.name, ro ? t.dim : t.muted)
      : mainSpace ? div().flex_none().text_size(11).text_color(t.dim).child(mainSpace.name)
      : (!ro && !b.repo ? div().flex_none().text_size(11).text_color(t.dim).child("未标注") : null);
    // ✕ 手动退出：done / 失联标记 / waiting-user 横幅上。
    // waiting-user 豁免失联标记（classify）后原本永远拿不到 ✕，只能干等 14 天
    // 自动退出——但「等用户决定」的语义就是等用户拍板，用户可拍「了结」（B12）；
    // wrapping-up（收尾中）同理：实际已结束的概率高，不等 48h 失联线（B12）；
    // waiting-worker / waiting-task 等真在干活的 active 任务仍绝不显示。
    // ✕ 是视图层隐藏（orchboard.hidden），不动 status.json，归档区可 ↩ 召回。
    const canHide = !ro && (b.overall === "done" || lost || b.overall === "waiting-user" || b.overall === "wrapping-up");
    const hideBtn = canHide ? [div().flex_none().px(6).h(18).rounded(5).text_size(11).font_semibold()
      .text_color(t.dim).flex().items_center()
      .hover((el) => el.bg(t.hover)).child("✕")
      .tooltip("手动退出：同编排各主机的板一并移入归档（状态跨机同步）；新一轮工作开始会自动召回，也可在归档区 ↩ 手动召回")
      .id("hide-" + b.tag)
      .on_click((_e, icx) => {
        icx.stop_propagation();
        // 家族化：同编排跨机的板一并隐藏（交叉管理下他机的账本不再留在
        // 活动清单）。写时间戳 overlay + 共享文件 board-view.json（C6）——
        // 关闭状态跨机同步，新一轮活动由 C0 自动召回。
        const at = Date.now();
        const fam = this.relatedBoards(b);
        for (const x of fam) this.hidden[x.tag] = { op: "hide", at, by: this.deviceId };
        this.persistHidden();
        for (const x of fam) this.pushViewSafe(x.tag, { op: "hide", at, by: this.deviceId }).catch(() => {});
        icx.notify();
      })] : [];
    // ↩ 召回：归档区中被 ✕ 手动隐藏的行，点击清除手动隐藏（恢复按规则计算）。
    const unhideBtn = ro && manuallyHidden ? [div().flex_none().px(6).h(18).rounded(5).text_size(11).font_semibold()
      .text_color(t.muted).flex().items_center()
      .hover((el) => el.bg(t.hover)).child("↩")
      .tooltip("召回：清除手动关闭（状态跨机同步，其它主机也会恢复显示）")
      .id("unhide-" + b.tag)
      .on_click((_e, icx) => {
        icx.stop_propagation();
        const at = Date.now();
        const fam = this.relatedBoards(b);
        for (const x of fam) delete this.hidden[x.tag];
        this.persistHidden();
        for (const x of fam) this.pushViewSafe(x.tag, { op: "unhide", at, by: this.deviceId }).catch(() => {});
        icx.notify();
      })] : [];
    // 🧹 清理空间（方案 D / 跨主机化）：归档卡一键关闭该编排的 worker 派发空间。
    // 目标 = 家族各族板的 b.space 在全部机器 spaces() 中的命中（精确名 ∪ 契约
    // 换名变体 <space>-N）——跨机派发建在其它主机的派发空间一并关闭；只动
    // 派发空间，编排者所在空间绝不碰。确认行先出在卡内（cleanAsk 内存态），
    // 逐主机列出目标（标签数 / 显示中 / 代理工作中红字 / 离线跳过），确认才对
    // ready 机器逐个 space.close；全部目标机离线时按钮不画（对不可达机器必败）。
    const readySet = opts.ready instanceof Set ? opts.ready : null;
    const family = ro ? this.relatedBoards(b) : [];
    const cleanSpaces = ro && b.space
      ? spaceList.filter((sp) => family.some((x) => spaceNameMatches(sp.name, x.space)))
      : [];
    if (ro && !cleanSpaces.length) this.cleanResult.delete(b.tag); // 目标已关完 → 回执撤下
    const cleanByM = new Map(); // machine ?? null → SpaceInfo[]（每机同名至多一个）
    for (const sp of cleanSpaces) {
      const k = sp.machine ?? null;
      if (!cleanByM.has(k)) cleanByM.set(k, []);
      cleanByM.get(k).push(sp);
    }
    const cleanAnyOn = [...cleanByM.keys()].some((m) => !m || !readySet || readySet.has(m));
    const cleanLines = [];
    for (const [m, sps] of cleanByM) {
      const off = !!m && readySet && !readySet.has(m);
      for (const sp of sps) {
        const warn = [sp.active ? "正在显示" : null,
          sp.status === "working" ? "有代理正在工作" : null].filter(Boolean).join("，");
        cleanLines.push({
          text: "· " + sp.name + "（" + (m ? "主机 " + m : "本机") + "）· " + (sp.tabs?.length ?? 0) + " 个标签" +
            (off ? " · 离线，跳过" : "") + (warn ? " ⚠ " + warn : ""),
          color: warn ? t.blocked : off ? t.dim : t.muted,
        });
      }
    }
    const cleanN = [...cleanByM.entries()]
      .filter(([m]) => !m || !readySet || readySet.has(m))
      .reduce((n, [, sps]) => n + sps.length, 0);
    const cleanBtn = ro && cleanSpaces.length && cleanAnyOn ? [div().flex_none().px(6).h(18).rounded(5).text_size(11)
      .text_color(t.muted).flex().items_center()
      .hover((el) => el.bg(t.hover)).child("🧹 清理空间")
      .id("clean-" + b.tag)
      .on_click((_e, icx) => {
        icx.stop_propagation();
        this.cleanAsk.add(b.tag);
        icx.notify();
      })] : [];
    const cleanRow = ro && cleanSpaces.length && this.cleanAsk.has(b.tag) ? [v_flex().w_full().gap(3).px(6).py(2).rounded(6).bg(t.chrome)
      .id("clean-ask-" + b.tag)
      .on_mouse_down("left", (e, icx) => icx.stop_propagation())
      .children([
        ...cleanLines.map((line) => div().w_full().text_size(11).text_color(line.color).child(line.text)),
        h_flex().gap(8).items_center().children([
          div().flex_none().px(6).h(18).rounded(5).text_size(11).font_semibold()
            .text_color(t.blocked).flex().items_center()
            .hover((el) => el.bg(t.hover)).child("关闭" + (cleanN > 1 ? " " + cleanN : ""))
            .id("clean-yes-" + b.tag)
            .on_click((_e, icx) => {
              icx.stop_propagation();
              this.cleanAsk.delete(b.tag);
              this.doClean(b, cleanByM, readySet, icx);
            }),
          div().flex_none().px(6).h(18).rounded(5).text_size(11).text_color(t.dim).flex().items_center()
            .hover((el) => el.bg(t.hover)).child("取消")
            .id("clean-no-" + b.tag)
            .on_click((_e, icx) => {
              icx.stop_propagation();
              this.cleanAsk.delete(b.tag);
              icx.notify();
            }),
        ]),
      ])] : [];
    const cleanResultRow = ro && this.cleanResult.has(b.tag)
      ? [div().w_full().px(6).text_size(11).text_color(t.done ?? t.muted).child(this.cleanResult.get(b.tag))]
      : [];
    // 📨 请编排者收尾：归档卡经 hc send（跨机地址原生支持）请编排者自行收尾
    // ——关全部 worker 派发空间 + 账本移入 archive/ 归档（mod 不删不移磁盘
    // 文件，账本收尾是编排者的职权）。仅编排者终端 live 时画（不 live 无法
    // 送达）；交互与 B14 请编排者修复同模式（wrap* 内存态）。
    const wrapLive = !!(orch && orch.state === "live");
    const wrapDir = dirOf(b.tag);
    const wrapMsg = "「看板」请收尾编排 " + wrapDir + "：1) 确认 status.json 的 overall=done、updated 实取当前时刻；" +
      "2) 关闭该编排派发的全部 worker 空间（herdr-app do space.close，含各远端主机上的派发空间，编排者所在空间不动）；" +
      "3) 将编排目录 ~/.opencode/orchestration/" + wrapDir + " 移入编排根下 archive/ 子目录归档" +
      "（~/.opencode/orchestration/archive/" + wrapDir + "）。";
    const wrapBtn = ro && b.orchestrator && wrapLive ? [div().flex_none().px(6).h(18).rounded(5).text_size(11)
      .text_color(t.muted).flex().items_center()
      .hover((el) => el.bg(t.hover))
      .child(this.wrapBusy.has(b.tag) ? "发送中…" : "📨 请编排者收尾")
      .id("wrap-" + b.tag)
      .on_click((_e, icx) => {
        icx.stop_propagation();
        if (this.wrapBusy.has(b.tag)) return;
        if (this.wrapAsk.has(b.tag)) this.wrapAsk.delete(b.tag); else this.wrapAsk.add(b.tag);
        icx.notify();
      })] : [];
    const wrapRow = ro && this.wrapAsk.has(b.tag) ? [v_flex().w_full().gap(3).px(6).py(2).rounded(6).bg(t.chrome)
      .id("wrap-ask-" + b.tag)
      .on_mouse_down("left", (e, icx) => icx.stop_propagation())
      .children([
        div().w_full().text_size(11).text_color(t.muted).child("投递到 " + b.orchestrator + "（hc send，粘贴并回车）· 消息："),
        div().w_full().text_size(11).text_color(t.dim).child(wrapMsg),
        h_flex().gap(8).items_center().children([
          div().flex_none().px(6).h(18).rounded(5).text_size(11).font_semibold()
            .text_color(t.blocked).flex().items_center()
            .hover((el) => el.bg(t.hover)).child(this.wrapBusy.has(b.tag) ? "发送中…" : "发送")
            .id("wrap-send-" + b.tag)
            .on_click((_e, icx) => { icx.stop_propagation(); this.sendWrap(b.tag, b.orchestrator, wrapMsg, icx); }),
          div().flex_none().px(6).h(18).rounded(5).text_size(11).text_color(t.dim).flex().items_center()
            .hover((el) => el.bg(t.hover)).child("取消")
            .id("wrap-cancel-" + b.tag)
            .on_click((_e, icx) => { icx.stop_propagation(); this.wrapAsk.delete(b.tag); icx.notify(); }),
          ...(this.wrapErr.has(b.tag) ? [div().flex_none().text_size(11).text_color(t.blocked)
            .child("投递失败: " + this.wrapErr.get(b.tag))] : []),
        ]),
      ])] : [];
    const wrapReceipt = ro && this.wrapSent.has(b.tag)
      ? [div().w_full().px(6).text_size(11).text_color(t.done ?? t.muted)
          .child("✓ 已通知编排者 " + this.wrapSent.get(b.tag) + "（未收尾可再发）")]
      : [];
    // 行 1：[状态 chip] 任务名(flex_1) [⚠ N] [✕/↩] [▾]。折叠态只显示本行，
    // ⚠ N（red 告警条数，0 不显示）仍可见（N-5：折叠不丢告警）。
    const headRow = h_flex().gap(8).items_center()
      .when(!ro, (el) => el.id("fold-" + b.tag)
        .on_click((_e, ccx) => { if (folded) this.folded.delete(b.tag); else this.folded.add(b.tag); ccx.notify(); })
        .hover((el) => el.bg(t.hover)))
      .rounded(6).px(2).py(1)
      .children([
        this.chip(t, label, c),
        div().flex_1().min_w(0).text_size(13).font_bold().text_color(titleColor).truncate().child(b.task),
        ...(!ro && alertCount > 0 ? [div().flex_none().text_size(12).font_semibold().text_color(t.blocked).child("⚠ " + alertCount)] : []),
        ...unhideBtn,
        ...hideBtn,
        ...(!ro ? [div().flex_none().text_size(11).text_color(t.dim).child(folded ? "▸" : "▾")] : []),
      ]);
    // 行 2：项目 · 步 N/M · 已进行 · 更新 [受阻 K 红字] [失联 红字]；hover 出
    // 位置全文 tooltip（B3）。归档区只读行同样显示（归属一律 dim——C5）。
    // flex_wrap 折行保护（复审 M1）：子段全部 flex_none，420px 装不下即折行
    // 而非溢出画出卡片边界——与步骤行 2 的保护强度对齐。
    const metaColor = ro || lost ? t.dim : t.muted;
    const metaRow = h_flex().gap(6).items_center().min_w(0).flex_wrap()
      .when(whereFull, (el) => el.tooltip(whereFull))
      .children([
        ...(projEl ? [projEl] : []),
        ...(total ? [div().flex_none().text_size(11).text_color(metaColor).child(doneN + "/" + total + " 步")] : []),
        div().flex_none().text_size(11).text_color(metaColor).child(taskDur),
        ...(b.updated ? [div().flex_none().text_size(11).text_color(metaColor).child("更新 " + whenShort(b.updated))] : []),
        ...cleanBtn,
        ...wrapBtn,
        ...(blockedN && !ro ? [div().flex_none().text_size(11).font_semibold().text_color(t.blocked).child("受阻 " + blockedN)] : []),
        ...(lost && !ro ? [div().flex_none().text_size(11).font_semibold().text_color(t.blocked).child("失联")] : []),
      ]);
    return v_flex().w_full().gap(2).children([headRow, metaRow,
      ...(hint ? [div().w_full().pt(2).text_size(11).font_semibold().text_color(t.blocked).child("⚠ " + hint)] : []),
      ...cleanRow, ...wrapRow, ...cleanResultRow, ...wrapReceipt]);
  }

  // 告警行，返回 { level: "red" | "amber", text }[]（B6 结构化）：
  //   red   = 负责人终端消失 / 已超升级时限（渲染为红色加粗 ⚠）；
  //   amber = 已超 ETA（渲染为 ansi3 常规字重 •）。
  // owner idle「疑似停滞」行移出告警区（B7 改为步骤行 2 的「空闲 Xm」提示）。
  // 主机离线时不再输出「终端消失」行——组头横幅已覆盖同一事实（N-7 去重）。
  warnRows(t, b, byAny, now, ready, known) {
    const rows = [];
    const boardOffline = !!b.machine && ready && !ready.has(b.machine);
    const activeSteps = b.steps.filter((s) => s.state === "active");
    for (const s of activeSteps) {
      const orchFallback = /^orchestrator$/i.test(s.owner ?? "") && b.orchestrator ? b.orchestrator : null;
      const term = s.owner ? (resolveOwner(s.owner, byAny) ?? (orchFallback ? byAny.get(orchFallback) : null)) : null;
      const wm = addressMachine(s.owner, known);
      // 取舍（复审 L2，不改行为）：b.machine 离线时「终端消失」行整类抑制——
      // 跨机派发 owner 所在在线机器上终端真消失的告警也被一并吞掉，属宁缺勿滥：
      // 组头横幅已覆盖「主机离线」主事实，逐卡逐步重复即 N-7 的 1+2N 噪音。
      if (s.owner && !term && !boardOffline) {
        // 负责人自身的机器离线且并非组内主机（罕见跨机派发）才保留离线文案。
        const wmOffline = !!wm && ready && !ready.has(wm) && wm !== b.machine;
        rows.push({ level: "red", text: "第 " + s.id + " 步「" + s.title + "」负责人 " + s.owner +
          (wmOffline ? " 所在主机 " + wm + " 离线——终端实况不可用" : " 终端已结束或消失") });
      }
      const etaTime = this.etaTime(s);
      if (etaTime && now > etaTime) rows.push({ level: "amber", text: "第 " + s.id + " 步「" + s.title + "」已超 ETA " + dur(now - etaTime) + " → 核验进度或调整计划" });
    }
    const escs = [b.escalate_at].concat(activeSteps.map((s) => s.escalate_at)).map(parseWhen).filter(Boolean).sort((x, y) => y - x);
    if (b.overall !== "done" && escs.length && now > escs[0]) rows.push({ level: "red", text: "已超升级时限 " + hm(escs[0]) + " → 按契约应升级用户" });
    return rows;
  }

  // 打开契约/账本文档弹窗：本地路径 = home 拼；远端 = 扫描带回的机器编排根拼
  // （readTextFile 经机器通道读）。name 校验为纯文件名防路径注入。同一编排用
  // 同一 key → 弹窗替换不叠加、位置记忆。
  openDoc(b, name) {
    const tag = String(b.tag ?? "");
    const i = tag.indexOf("/");
    const machine = b.machine ?? null;
    const dir = i >= 0 ? tag.slice(i + 1) : tag;
    if (!name || /[\\/]/.test(name) || name === "." || name === "..") return;
    let path = null;
    if (machine) {
      const root = this.machineRoots.get(machine);
      if (!root) return;
      path = root.replace(/[\\/]+$/, "") + "/" + dir + "/" + name;
    } else {
      path = home().replace(/[\\/]+$/, "") + "/.opencode/orchestration/" + dir + "/" + name;
    }
    openOverlay({ mod: "doc-view", kind: "window", width: 780, height: 0.9,
      key: "doc-" + tag + "/" + name,
      props: { path, on: machine, title: name, machine } });
  }

  // 「📄 文档」入口 + 紧凑文件列表（status.md 账本置顶；点文件名经 openDoc
  // 弹窗查看——内容不在看板内展开，布局不受文档影响）。列表展开为内存态。
  docBlock(t, b) {
    const docs = [...(b.docs ?? [])].sort((x, y) =>
      ((y.name === "status.md") - (x.name === "status.md")) || ((y.mtime ?? 0) - (x.mtime ?? 0)));
    const open = this.docListOpen.has(b.tag);
    const head = h_flex().gap(6).items_center().pt(2)
      .id("docs-" + b.tag)
      .on_click((_e, ccx) => { if (open) this.docListOpen.delete(b.tag); else this.docListOpen.add(b.tag); ccx.notify(); })
      .hover((el) => el.bg(t.hover)).rounded(6).px(2).py(1)
      .children([
        div().flex_none().text_size(11).font_semibold().text_color(t.muted).child("📄 文档 " + docs.length),
        div().flex_none().text_size(11).text_color(t.dim).child(open ? "收起 ▾" : "展开 ▸"),
      ]);
    const rows = open ? docs.map((d, i) => h_flex().gap(8).items_center().w_full().px(6).py(1).rounded(6)
        .id("doc-" + b.tag + "-" + i)
        .on_mouse_down("left", (e, cx) => cx.stop_propagation())
        .on_click((_e, ccx) => this.openDoc(b, d.name))
        .hover((el) => el.bg(t.hover))
        .children([
          div().flex_1().min_w(0).text_size(11).text_color(t.foreground).truncate()
            .child((d.name === "status.md" ? "📋 " : "📄 ") + d.name),
          div().flex_none().text_size(11).text_color(t.dim).child(d.mtime > 0 ? whenShortDate(new Date(d.mtime)) : "—"),
          ...(d.size > 0 ? [div().flex_none().text_size(11).text_color(t.dim).child(Math.max(1, Math.round(d.size / 1024)) + " KB")] : []),
        ])) : [];
    return [head, ...rows];
  }

  // 位置行小字（B3，展开态）：repo 只显示末 1-2 段，repo 空时省略该段（不在
  // 此重复行 2 的「未标注」）；全文（完整路径 · 主机 · 编排者 · worker 空间）
  // 在卡头行 2 的 tooltip；worker 空间组头已有，不再在此重复。
  whereFoot(t, b, byAny, spaceList) {
    const orch = b.orchestrator ? byAny.get(b.orchestrator) : null;
    const orchAgent = b.orchestrator ? agents().find((a) => a.address === b.orchestrator) : null;
    const orchSpace = spaceNameOf(orch, spaceList) ?? (orchAgent ? orchAgent.space_name : null);
    const segs = String(b.repo ?? "").split(/[\\/]/).filter(Boolean);
    const repoShort = segs.length > 2 ? segs.slice(-2).join("/") : segs.join("/");
    const bits = [];
    if (repoShort) bits.push(repoShort);
    if (b.machine) bits.push("主机 " + b.machine);
    if (b.orchestrator) bits.push("编排者 " + b.orchestrator + (orchSpace ? "（" + orchSpace + "）" : ""));
    if (!bits.length) return [];
    return [div().flex_1().min_w(0).text_size(11).text_color(t.dim).truncate().child(bits.join(" · "))];
  }

  section(t, b, byAny, spaceList, now, cx, ready, known) {
    const folded = this.folded.has(b.tag);
    const cls = b.cls != null ? b.cls : this.classify(b, now);
    // 告警（B5）：render 已统一计算挂 b.warns（warnRows + 失联行），这里只读
    // ——折叠只隐藏不重算；banner 的 ⚠ N 用全量 red 条数（折叠态也可见）。
    const warns = folded ? [] : (b.warns ?? []);
    const redN = (b.warns ?? []).filter((w) => w.level === "red").length;
    // 告警区紧贴卡头之下（B6 上移）：red = t.blocked 加粗 ⚠；amber = t.ansi3 常规字重 •。
    const warnEls = warns.map((w) => w.level === "red"
      ? div().w_full().pt(2).text_size(11).font_semibold().text_color(t.blocked).child("⚠ " + w.text)
      : div().w_full().pt(2).text_size(11).text_color(t.ansi3).child("• " + w.text));
    // done 步骤折叠（B4）：默认只显示一行「✓ 已完成 N 步 ▸」，点开才渲染 done
    // 步骤（内存态，不持久化）；清单主体只渲染 pending/active/blocked。
    const doneSteps = folded ? [] : b.steps.filter((s) => s.state === "done");
    const openSteps = folded ? [] : b.steps.filter((s) => s.state !== "done");
    const doneOpen = this.doneOpen.has(b.tag);
    // 跳转高亮（汇总行点击后 2 秒窗口）：卡片描边提示落点。
    const hl = this.highlightTag === b.tag && Date.now() < this.highlightUntil;
    const doneFold = (!folded && doneSteps.length) ? [h_flex().gap(6).items_center()
      .id("donefold-" + b.tag)
      .on_click((_e, ccx) => { if (doneOpen) this.doneOpen.delete(b.tag); else this.doneOpen.add(b.tag); ccx.notify(); })
      .hover((el) => el.bg(t.hover)).rounded(6).px(2).py(1)
      .child(div().flex_none().text_size(11).font_semibold().text_color(t.done ?? t.dim)
        .child(doneOpen ? "✓ 已完成 " + doneSteps.length + " 步 ▾" : "✓ 已完成 " + doneSteps.length + " 步 ▸"))] : [];
    return v_flex().w_full().p(10).gap(5).rounded(10).bg(t.popover)
      .when(hl, (el) => el.border(1).border_color(t.ansi3))
      .children([
      this.banner(t, b, byAny, spaceList, now, cx, { cls, alertCount: redN }),
      ...warnEls,
      // 编排者状态说明（原卡头描述行移入卡体；单行截断不再撑高——V-6）。
      ...(!folded && b.overall_text ? [div().flex_1().min_w(0).text_size(11).text_color(cls === "lost" ? t.dim : t.muted).truncate().child(b.overall_text)] : []),
      ...doneFold,
      ...(doneOpen ? doneSteps.map((s) => this.stepRow(t, b, s, byAny, now, ready, known)) : []),
      ...openSteps.map((s) => this.stepRow(t, b, s, byAny, now, ready, known)),
      // 位置行小字（B3）：步骤清单之后、文档行之前。
      ...(!folded ? this.whereFoot(t, b, byAny, spaceList) : []),
      // 文档入口（B8）：移到卡片底部单行；折叠态不渲染。
      ...(!folded && b.docs && b.docs.length ? this.docBlock(t, b) : []),
    ]);
  }

  groupHeader(t, gname, boards, machine) {
    return h_flex().w_full().gap(6).items_center().pt(4).children([
      div().flex_none().text_size(11).font_semibold().text_color(t.muted).child("空间 "),
      div().flex_1().min_w(0).text_size(11).font_semibold().text_color(t.muted).truncate()
        .child(gname + (machine ? " · 主机 " + machine : "")),
      div().flex_none().text_size(11).text_color(t.dim).child(boards.length + " 个编排"),
    ]);
  }

  // 汇总面板（B5 告警优先）：头行「⚠ 需关注 N · 进行中 N · 等用户 N」（需关注
  // = 含 ≥1 条 red 告警的编排数；不再显示「步进行中」）；展开后每空间 1 行：
  // 归属 · 空间名 主机（纯文本） [bar] D/T [⚠N]，不再显示「已进行」时长。
  // 折叠状态 localStorage orchboard.summaryopen，默认收起。计数只统计未退出 boards。
  summaryPanel(t, groupList, now, cx) {
    let tasks = 0, activeTasks = 0, waitUser = 0, focusN = 0;
    for (const g of groupList) {
      for (const b of g.boards) {
        tasks++;
        if (b.overall !== "done") activeTasks++;
        if (b.overall === "waiting-user") waitUser++;
        if ((b.warns ?? []).some((w) => w.level === "red")) focusN++;
      }
    }
    const head = h_flex().gap(8).items_center().w_full()
      .id("summary-toggle")
      .on_click((_e, ccx) => {
        this.summaryOpen = !this.summaryOpen;
        try { localStorage.setItem("orchboard.summaryopen", JSON.stringify(this.summaryOpen)); } catch {}
        ccx.notify();
      })
      .hover((el) => el.bg(t.hover)).rounded(6).px(4).py(1)
      .children([
        div().flex_none().text_size(12).font_semibold().text_color(t.foreground)
          .child("📊 " + groupList.length + " 个空间 · ⚠ 需关注 " + focusN + " · 进行中 " + activeTasks + " · 等用户 " + waitUser),
        div().flex_1(),
        div().flex_none().text_size(11).text_color(t.dim).child(this.summaryOpen ? "收起 ▾" : "展开 ▸"),
      ]);
    // 展开时每空间 1 行（B5）：空间名（flex_1 truncate，永不折行）+ 主机纯文本
    // + miniBar + D/T + ⚠N（组 red 条数，0 不显示）。done 空间整行灰化。
    const rows = this.summaryOpen ? groupList.map((g) => {
      let doneN = 0, totalN = 0, blockedN = 0;
      for (const b of g.boards) {
        for (const s of b.steps) {
          totalN++;
          if (s.state === "done") doneN++;
          else if (s.state === "blocked") blockedN++;
        }
      }
      const dimmed = g.tier === 1;
      const ms = g.mainSpace;
      const base = dimmed ? t.dim : t.muted;
      return h_flex().gap(6).items_center().w_full()
        .id("sum-" + (g.machine ? g.machine + "/" : "") + g.gname)
        .px(4).py(1).rounded(6)
        // 汇总行点击 → 滚动定位到该空间第一个编排卡；索引缺失（无编排卡/
        // fallback 态）不动作（契约：一组多编排跳第一个）。
        .on_click((_e, ccx) => {
          const tag = g.boards.length ? g.boards[0].tag : null;
          const idx = tag != null ? this.sectionIndex.get(tag) : undefined;
          if (idx == null) return;
          if (this.folded.has(tag)) this.folded.delete(tag); // 折叠则展开，保证可见反馈
          this.highlightTag = tag;
          this.highlightUntil = Date.now() + 2000;
          this.scrollHandle.scroll_to_item(idx);
          ccx.notify();
        })
        .hover((el) => el.bg(t.hover))
        .children([
          // 归属 · 空间名（C4/B5 两态着色：确证 muted，推导 dim，无 → base）。
          div().flex_1().min_w(0).text_size(11)
            .text_color(ms ? (ms.verified ? t.muted : t.dim) : base).truncate()
            .child(ms ? ms.name + " · " + g.gname : g.gname),
          // 主机为纯文本（P2-13，不再用 chip）。
          ...(g.machine ? [div().flex_none().text_size(11).text_color(t.dim).child(g.machine)] : []),
          ...(totalN > 0 ? [
            this.miniBar(t, doneN, blockedN, totalN),
            div().flex_none().text_size(11).text_color(dimmed ? t.dim : t.muted).child(doneN + "/" + totalN),
          ] : []),
          ...(g.alerts && g.alerts.red > 0 ? [div().flex_none().text_size(11).font_semibold().text_color(t.blocked).child("⚠ " + g.alerts.red)] : []),
        ]);
    }) : [];
    return v_flex().w_full().p(10).gap(4).rounded(10).bg(t.popover).children([head, ...rows]);
  }

  // 归档只读卡的交叉提示（C4）：手动关闭但账本又有动静（旧格式 at=0 无法判定
  // 时刻 → 非 done 即提示）/ 账本已完结或超时归档但派发空间仍有代理在跑。
  // 提示为红行；↩（手动关闭）/ 📨 请编排者收尾（编排者在线）按钮照常由 banner 画。
  archivedHint(b, workingBySpace) {
    const h = this.normLocalView(this.hidden[b.tag]);
    if (h) {
      if (h.at === 0 && b.overall !== "done")
        return "已手动关闭且账本未完结（旧记录无时刻，无法自动召回）——若已接续工作请 ↩ 召回";
      const last = this.lastActivity(b);
      if (h.at > 0 && last != null && last > h.at && b.overall !== "done")
        return "账本在隐藏之后又有动静——若已接续工作请 ↩ 召回";
      if (b.overall === "done" && this.spaceHasWorking(b, workingBySpace))
        return "账本已完结且已关闭，但派发空间仍有代理在跑——可 📨 请编排者核对收尾";
      return null;
    }
    if ((b.cls === "exit" || b.cls === "exit-lost") && this.spaceHasWorking(b, workingBySpace))
      return "账本已完结/超时归档，但派发空间仍有代理在跑——可 📨 请编排者核对收尾";
    return null;
  }

  // 归档区（B）：固定在所有组之后，不参与排序。开关 localStorage
  // orchboard.showarchived 默认关；开启后展示灰化只读横幅（只 banner 不渲染
  // 步骤与警示）；被 ✕ 手动隐藏的行额外带 ↩ 召回（banner 内实现）。
  // ready（机器 → layout ready 集合）透传给 banner：主机离线的归档卡不画
  // 「🧹 清理空间」（space.close 对不可达机器必败）；workingBySpace 供 C4 交叉提示。
  archivedBlock(t, archived, byAny, spaceList, now, cx, ready, workingBySpace) {
    if (!archived.length) return [];
    const head = h_flex().w_full().gap(6).items_center().pt(4)
      .id("arch-toggle")
      .on_click((_e, ccx) => {
        this.showArchived = !this.showArchived;
        try { localStorage.setItem("orchboard.showarchived", JSON.stringify(this.showArchived)); } catch {}
        ccx.notify();
      })
      .hover((el) => el.bg(t.hover)).rounded(6).px(2).py(1)
      .children([
        div().flex_none().text_size(11).font_semibold().text_color(t.dim).child("已归档 " + archived.length),
        div().flex_none().text_size(11).text_color(t.dim).child(this.showArchived ? "收起 ▾" : "展开 ▸"),
        div().flex_1().border_t(1).border_color(t.border),
      ]);
    const rows = this.showArchived
      ? archived.map((b) => v_flex().w_full().p(10).gap(5).rounded(10).bg(t.popover)
          .children([this.banner(t, b, byAny, spaceList, now, cx,
            { readonly: true, ready, hint: this.archivedHint(b, workingBySpace) })]))
      : [];
    return [head, ...rows];
  }

  // 坏账本可操作行（B13/B14）：status.json 解析失败的编排不再静默隐形。
  // 每行 = 错误文案 · 任务名 · [📨 请编排者修复] · [📄 查看坏文件] · 送达回执。
  // 投递用 hc(["send", orch, 消息])——hc send 原生支持 machine/t 跨机地址与
  // 名称，本机核直投，无需 exec 到远端。编排者抠不出或终端不在实况 → 只提示
  // 手工修复。fixAsk（行内确认）/ fixSent（送达时刻）/ fixErr（失败原因）/
  // fixBusy（发送中）全内存态。
  badLedgerRows(t, byAny) {
    const rows = [];
    for (const [src, dirs] of [...this.parseErrs.entries()]) {
      for (const bad of (dirs ?? [])) {
        const tag = (src === "local" ? "" : src + "/") + bad.dir;
        const machine = src === "local" ? null : src;
        const orch = bad.orch ? String(bad.orch) : null;
        const term = orch ? (byAny.get(orch) ?? null) : null;
        const live = !!(term && term.state === "live");
        const canSend = !!orch && live;
        const sent = this.fixSent.get(tag);
        const busy = this.fixBusy.has(tag);
        const ask = this.fixAsk.has(tag);
        const err = this.fixErr.get(tag);
        const msg = "「看板」你的编排账本 ~/.opencode/orchestration/" + bad.dir +
          "/status.json 解析失败（JSON 损坏），看板无法显示该编排。请立即用 write 工具按账本原意整文件重写为合法 JSON" +
          "（修复断裂语法；steps[].state 仅 pending/active/done/blocked；updated 实取时刻；overall 按实际，若已完成写 done），写完自查可解析。";
        const head = h_flex().gap(8).items_center().flex_wrap().w_full().children([
          div().flex_none().text_size(11).text_color(t.blocked)
            .child("⚠ status.json 解析失败: " + tag + " —— 账本损坏无法显示该编排"),
          ...(bad.task ? [div().flex_none().max_w(200).truncate().text_size(11).text_color(t.muted).child(bad.task)] : []),
          ...(canSend ? [div().flex_none().px(6).h(18).rounded(5).text_size(11).font_semibold()
            .text_color(busy ? t.dim : t.muted).flex().items_center()
            .hover((el) => el.bg(t.hover)).child(busy ? "发送中…" : "📨 请编排者修复")
            .id("fix-" + tag)
            .on_click((_e, icx) => {
              icx.stop_propagation();
              if (this.fixBusy.has(tag)) return;
              if (this.fixAsk.has(tag)) this.fixAsk.delete(tag); else this.fixAsk.add(tag);
              icx.notify();
            })] : []),
          ...(orch && !live ? [div().flex_none().text_size(11).text_color(t.dim)
            .child("编排者 " + orch + " 未在运行——无法自动通知，请手工修复")] : []),
          ...(!orch ? [div().flex_none().text_size(11).text_color(t.dim)
            .child("账本未写编排者——请手工修复")] : []),
          div().flex_none().px(6).h(18).rounded(5).text_size(11).text_color(t.muted).flex().items_center()
            .hover((el) => el.bg(t.hover)).child("📄 查看")
            .id("fix-view-" + tag)
            .on_click((_e, icx) => { icx.stop_propagation(); this.openBroken(src, bad.dir); }),
          ...(sent ? [div().flex_none().text_size(11).text_color(t.done ?? t.muted).child("✓ 已通知 " + sent + "（未修复可再发）")] : []),
        ]);
        const askRow = ask ? [v_flex().w_full().gap(3).px(6).py(2).rounded(6).bg(t.chrome)
          .id("fix-ask-" + tag)
          .on_mouse_down("left", (e, icx) => icx.stop_propagation())
          .children([
            div().w_full().text_size(11).text_color(t.muted).child("投递到 " + orch + "（hc send，粘贴并回车）· 消息："),
            div().w_full().text_size(11).text_color(t.dim).child(msg),
            h_flex().gap(8).items_center().children([
              div().flex_none().px(6).h(18).rounded(5).text_size(11).font_semibold()
                .text_color(t.blocked).flex().items_center()
                .hover((el) => el.bg(t.hover)).child(busy ? "发送中…" : "发送")
                .id("fix-send-" + tag)
                .on_click((_e, icx) => { icx.stop_propagation(); this.sendFix(tag, orch, msg, icx); }),
              div().flex_none().px(6).h(18).rounded(5).text_size(11).text_color(t.dim).flex().items_center()
                .hover((el) => el.bg(t.hover)).child("取消")
                .id("fix-cancel-" + tag)
                .on_click((_e, icx) => { icx.stop_propagation(); this.fixAsk.delete(tag); icx.notify(); }),
              ...(err ? [div().flex_none().text_size(11).text_color(t.blocked).child("投递失败: " + err)] : []),
            ]),
          ])] : [];
        rows.push(v_flex().w_full().gap(2).children([head, ...askRow]));
      }
    }
    return rows;
  }

  // 坏账本查看（B14）：doc-view 弹窗读 status.json 原文——readTextFile 不做
  // JSON 解析，损坏文件照常显示；远端经机器通道读（on: machine）。
  openBroken(src, dir) {
    const machine = src === "local" ? null : src;
    let path = null;
    if (machine) {
      const root = this.machineRoots.get(machine);
      if (!root) return;
      path = root.replace(/[\\/]+$/, "") + "/" + dir + "/status.json";
    } else {
      path = home().replace(/[\\/]+$/, "") + "/.opencode/orchestration/" + dir + "/status.json";
    }
    openOverlay({ mod: "doc-view", kind: "window", width: 780, height: 0.9,
      key: "doc-broken-" + (machine ? machine + "/" : "") + dir + "/status.json",
      props: { path, on: machine, title: dir + "/status.json", machine } });
  }

  // 请编排者修复（B14）：hc send 粘贴消息进编排者 TUI 并回车；投递目标可以是
  // machine/t 跨机地址或名称。成功记 fixSent（HH:MM）并收起确认框，失败记
  // fixErr 供行内重试；修复成功后下一轮扫描错误行与回执一并消失。
  sendFix(tag, orch, msg, cx) {
    if (this.fixBusy.has(tag)) return;
    if (!orch) return;
    this.fixBusy.add(tag);
    this.fixErr.delete(tag);
    cx.notify();
    cx.spawn(async (ccx) => {
      let err = null;
      try {
        const r = await hc(["send", orch, msg]);
        if (r.code !== 0) err = String(r.stderr || r.stdout || "exit " + r.code).trim();
      } catch (e) { err = String((e && e.message) || e); }
      this.fixBusy.delete(tag);
      if (err) this.fixErr.set(tag, err);
      else {
        this.fixSent.set(tag, hm(new Date()));
        this.fixAsk.delete(tag);
      }
      ccx.notify();
    });
  }

  // 跨主机空间清理执行：对 ready 机器上的目标逐个 space.close（run 无返回值，
  // 失败由宿主 toast），离线主机跳过并记入回执；关闭后 spaces() 变化驱动
  // 重渲染，已关空间自动从目标清单消失，目标清空时回执一并撤下（banner）。
  doClean(b, cleanByM, ready, cx) {
    const targets = [];
    const offMachines = [];
    for (const [m, sps] of cleanByM) {
      if (!!m && ready && !ready.has(m)) { offMachines.push(m); continue; }
      for (const sp of sps) targets.push(sp);
    }
    if (!targets.length) return;
    for (const sp of targets) { try { run("space.close", { id: sp.id }); } catch {} }
    this.cleanResult.set(b.tag, "已请求关闭 " + targets.length + " 个空间" +
      (offMachines.length ? "；主机 " + offMachines.join("、") + " 离线未清理（恢复后可再清）" : ""));
    cx.notify();
  }

  // 请编排者收尾：hc send 投递收尾指令（关全部 worker 派发空间 + 账本移入
  // archive/ 归档）到编排者终端——地址可以是跨机形式（hc send 原生支持）。
  // 成功记 wrapSent（HH:MM）并收起确认框，失败记 wrapErr 供行内重试；交互
  // 与 B14 sendFix 同模式。
  sendWrap(tag, orchAddr, msg, cx) {
    if (this.wrapBusy.has(tag)) return;
    if (!orchAddr) return;
    this.wrapBusy.add(tag);
    this.wrapErr.delete(tag);
    cx.notify();
    cx.spawn(async (ccx) => {
      let err = null;
      try {
        const r = await hc(["send", orchAddr, msg]);
        if (r.code !== 0) err = String(r.stderr || r.stdout || "exit " + r.code).trim();
      } catch (e) { err = String((e && e.message) || e); }
      this.wrapBusy.delete(tag);
      if (err) this.wrapErr.set(tag, err);
      else {
        this.wrapSent.set(tag, hm(new Date()));
        this.wrapAsk.delete(tag);
      }
      ccx.notify();
    });
  }

  // ---- 视图状态跨机同步（C6）----
  // 本地 overlay 形态归一：旧格式 1 → {hide, at:0}（时刻未知：不自动复活，
  // 只出 C4 提示；对共享文件的补写用 at:0，他机任何更新的操作都胜出）。
  normLocalView(v) {
    if (v === 1 || v === true) return { op: "hide", at: 0, by: "" };
    return normFileView(v);
  }
  persistHidden() {
    try { localStorage.setItem("orchboard.hidden", JSON.stringify(this.hidden)); } catch {}
  }
  // 单条视图状态写共享文件 <编排目录>/board-view.json。失败抛出，调用方记
  // viewPending。本地与远端共用同一 exec 形态（扫描已证明 powershell 链路
  // 可用；远端按 machineShell 平台缓存选 sh / powershell / pwsh / ps-cmd）。
  async pushView(tag, state) {
    const s = String(tag);
    const i = s.indexOf("/");
    const machine = i >= 0 ? s.slice(0, i) : null;
    const dir = i >= 0 ? s.slice(i + 1) : s;
    if (!dir || dir === "." || dir === ".." || /[\\/"']/.test(dir)) return;
    const json = JSON.stringify(state);
    const dirEsc = dir.replace(/'/g, "''");
    const jsonEsc = json.replace(/'/g, "''");
    const opts = machine ? { on: machine, timeout: 15000 } : {};
    let r = null;
    const shell = machine ? this.machineShell.get(machine) : "powershell";
    if (machine && shell === "sh") {
      const dirSh = dir.replace(/'/g, "'\\''");
      const jsonSh = json.replace(/'/g, "'\\''");
      r = await exec("sh", ["-c", 'd="$HOME/.opencode/orchestration/' + dirSh +
        '/"; printf \'%s\' \'' + jsonSh + '\' > "$d/board-view.json"'], opts);
    } else {
      const script = "$d = Join-Path (Join-Path $HOME '.opencode') 'orchestration'; " +
        "$p = Join-Path $d '" + dirEsc + "'; " +
        "[IO.File]::WriteAllText((Join-Path $p 'board-view.json'), '" + jsonEsc +
        "', [Text.UTF8Encoding]::new($false))";
      if (machine && shell === "ps-cmd")
        r = await exec("cmd", ["/c", "powershell", "-NoProfile", "-EncodedCommand", b64Utf16(script)], opts);
      else if (machine && shell === "pwsh")
        r = await exec("pwsh", ["-NoProfile", "-Command", script], opts);
      else
        r = await exec("powershell", ["-NoProfile", "-Command", script], opts);
    }
    if (!r || r.code !== 0) throw new Error(r ? (r.stderr || "exit " + r.code) : (machine ? "exec 失败" : "exec 不可用"));
  }
  // 带防重/暂存的写入口：在途时最新状态直接入 pending（下轮扫描补写，避免
  // 直写丢失）；失败也记 pending（机器恢复 ready 后随扫描补写）。
  async pushViewSafe(tag, state) {
    if (!this.viewInFlight) this.viewInFlight = new Set();
    if (this.viewInFlight.has(tag)) { this.viewPending.set(tag, state); return; }
    this.viewInFlight.add(tag);
    try {
      await this.pushView(tag, state);
      this.viewPending.delete(tag);
    } catch {
      this.viewPending.set(tag, state);
    } finally {
      this.viewInFlight.delete(tag);
    }
  }
  // LWW 调解（scan 组装 boards 后调用）：共享文件与本地 overlay 取较新操作。
  // 文件较新 → 采纳（他机 ✕/↩ 收敛到本机）；本地较新/文件缺失 → 补写文件
  // （含旧格式迁移与离线期间的本地操作）。
  reconcileViews() {
    let dirty = false;
    const pushes = [];
    for (const b of this.boards) {
      const f = normFileView(b.view);
      const l = this.normLocalView(this.hidden[b.tag]);
      if (f && l) {
        if ((f.at || 0) > (l.at || 0)) {
          if (f.op === "hide") this.hidden[b.tag] = f; else delete this.hidden[b.tag];
          dirty = true;
        } else if ((l.at || 0) > (f.at || 0)) {
          pushes.push({ tag: b.tag, state: l });
        }
      } else if (f && !l) {
        if (f.op === "hide") { this.hidden[b.tag] = f; dirty = true; }
      } else if (l && !f) {
        pushes.push({ tag: b.tag, state: l });
      }
    }
    if (dirty) this.persistHidden();
    for (const p of pushes) this.pushViewSafe(p.tag, p.state).catch(() => {});
  }

  // ---- 复活召回（C0，仅对 hidden 命中的板调用）----
  // ① 账本复活：隐藏之后账本又有动静（lastActivity > 隐藏时刻）且非 done；
  //    旧格式（at=0 时刻未知）不自动复活 → C4 归档行提示兜底。
  // ② 代理复活：派发空间出现「新面孔」工作代理（地址不在上次复活标记里）——
  //    覆盖「先派发后记账」违约场景；同一批代理持续工作不重复触发（防 ✕ 后
  //    立即弹回的抖动），新 tab 重派（新地址）才再次复活。
  viewRevived(b, now, workingBySpace) {
    const h = this.normLocalView(this.hidden[b.tag]);
    if (!h) return false;
    const last = this.lastActivity(b);
    if (h.at > 0 && last != null && last > h.at && b.overall !== "done") return true;
    if (!b.space) return false;
    const cur = new Set();
    for (const [nm, addrs] of workingBySpace) {
      if (!spaceNameMatches(nm, b.space)) continue;
      for (const a of addrs) cur.add(a);
    }
    if (!cur.size) return false;
    const mark = this.agentRevive[b.tag];
    if (mark && [...cur].every((a) => mark.addrs.includes(a))) return false;
    this.agentRevive[b.tag] = { addrs: [...cur] };
    return true;
  }
  // 派发空间是否还有工作代理（C4 归档提示用；含全部 working/blocked 地址）。
  spaceHasWorking(b, workingBySpace) {
    if (!b.space) return false;
    for (const [nm, addrs] of workingBySpace) if (spaceNameMatches(nm, b.space)) return true;
    return false;
  }

  // 空状态「请编排者记账」（C1）：hc send 投递补账指令（sendFix 同构，键 =
  // 空间组键，内存态四件套）。地址可以是跨机形式。
  sendNudge(key, orch, msg, cx) {
    if (this.nudgeBusy.has(key)) return;
    if (!orch) return;
    this.nudgeBusy.add(key);
    this.nudgeErr.delete(key);
    cx.notify();
    cx.spawn(async (ccx) => {
      let err = null;
      try {
        const r = await hc(["send", orch, msg]);
        if (r.code !== 0) err = String(r.stderr || r.stdout || "exit " + r.code).trim();
      } catch (e) { err = String((e && e.message) || e); }
      this.nudgeBusy.delete(key);
      if (err) this.nudgeErr.set(key, err);
      else {
        this.nudgeSent.set(key, hm(new Date()));
        this.nudgeAsk.delete(key);
      }
      ccx.notify();
    });
  }

  // 空状态（无活动编排时渲染）：恒显一行「暂无编排任务」；归档区非空时补一行
  // 入口提示（C3，防「任务看起来丢了」）；「编排相关代理」（worker 派发空间里
  // 的 live 代理，判定见 agentSpaceOf）按空间分组交叉比对（C1/C4）——已关闭/
  // 已磁盘归档 → 提示实情，无任何账本痕迹 → 红行「疑似未记账编排」并给一键
  // 「📨 请编排者记账」（worker 终端 parent 反推编排者，hc send 跨机投递）；
  // 最后保留默认折叠的计数行与展开实况（普通会话仍不进看板）。折叠态内存态。
  fallback(t, spaceList, now, known, archived, archDirNames) {
    const workers = sharedWorkerSets();
    const orch = terminals().filter((x) =>
      x.state === "live" && (x.status || x.agent) && agentSpaceOf(x, spaceList, workers));
    const rows = [div().w_full().text_size(12).text_color(t.muted)
      .child("暂无编排任务 —— 编排代理按 herdr.md「编排账本与状态视图」条款维护 status.json 后，这里显示任务清单")];
    if (archived.length) {
      rows.push(div().w_full().text_size(11).text_color(t.dim)
        .child("另有 " + archived.length + " 个已归档编排 —— 底部「已归档 N」可展开（↩ 可召回手动关闭的卡）"));
    }
    if (orch.length) {
      // 按派发空间分组，交叉比对归档档位与磁盘 archive/ 名单（C1/C4）。
      const byAny = new Map();
      for (const x of terminals()) { byAny.set(x.address, x); if (x.name) byAny.set(x.name, x); }
      const groups = new Map();
      for (const x of orch) {
        const sp = agentSpaceOf(x, spaceList, workers);
        if (!sp) continue;
        const k = (sp.machine ?? "") + "\x00" + sp.name;
        if (!groups.has(k)) groups.set(k, { sp, terms: [] });
        groups.get(k).terms.push(x);
      }
      for (const g of groups.values()) {
        const label = g.sp.name + (g.sp.machine ? "（主机 " + g.sp.machine + "）" : "");
        const workingN = g.terms.filter((x) => (x.status ?? "") === "working").length;
        const taskBase = g.sp.name.replace(/-(agents)(-\d+)?$/, "");
        const closed = archived.find((b) =>
          (!!b.space && spaceNameMatches(g.sp.name, b.space)) ||
          (!!taskBase && dirOf(b.tag).endsWith(taskBase)));
        const diskArch = [...archDirNames].some((d) => !!taskBase && d.endsWith(taskBase));
        const why = closed
          ? "此编排此前已手动关闭，但仍有代理在跑——若已接续工作请在归档区 ↩ 召回（新一轮活动会自动召回）"
          : diskArch
          ? "该任务的账本已磁盘归档（archive/），但仍有代理在跑"
          : "疑似未记账编排——代理已派发但未见 status.json（herdr.md「先记账、后等待」）";
        rows.push(div().w_full().text_size(11).font_semibold().text_color(t.blocked)
          .child("⚠ " + why + "：" + label + " · " + g.terms.length + " 个代理（" + workingN + " 个工作中）"));
        // 编排者推断：worker 终端 parent 反查 live 终端（本机裸 id / 远端带机器
        // 前缀，hc send 原生支持），给一键「📨 请编排者记账」。
        let orchAddr = null;
        for (const x of g.terms) {
          const p = String(x.parent ?? "");
          const pt = p ? byAny.get(p) : null;
          if (pt && pt.state === "live") { orchAddr = p; break; }
        }
        const key = (g.sp.machine ?? "") + "\x00" + g.sp.name;
        if (orchAddr) {
          const busy = this.nudgeBusy.has(key);
          const sent = this.nudgeSent.get(key);
          const err = this.nudgeErr.get(key);
          const ask = this.nudgeAsk.has(key);
          const msg = "「看板」你的编排（派发空间 " + g.sp.name + "）仍有代理在跑，但编排根下找不到对应 status.json 账本，看板无法显示该任务。" +
            "请立即按 herdr.md「编排账本与状态视图」条款补记账本：用 write 工具创建 ~/.opencode/orchestration/<仓库>-<任务>/status.json，" +
            "写全 task / repo / space / orchestrator / started_at / updated / overall 与 steps 全计划清单" +
            "（时间戳用 Get-Date -Format \"yyyy-MM-ddTHH:mm:ss\" 实取带时刻），写完自查 JSON 可解析。";
          rows.push(h_flex().gap(6).items_center().flex_wrap().w_full().children([
            div().flex_none().px(6).h(18).rounded(5).text_size(11).font_semibold()
              .text_color(busy ? t.dim : t.muted).flex().items_center()
              .hover((el) => el.bg(t.hover)).child(busy ? "发送中…" : "📨 请编排者记账")
              .id("nudge-" + key)
              .on_click((_e, icx) => {
                icx.stop_propagation();
                if (this.nudgeBusy.has(key)) return;
                if (this.nudgeAsk.has(key)) this.nudgeAsk.delete(key); else this.nudgeAsk.add(key);
                icx.notify();
              }),
            ...(sent ? [div().flex_none().text_size(11).text_color(t.done ?? t.muted).child("✓ 已通知 " + sent + "（未记账可再发）")] : []),
            ...(err ? [div().flex_none().text_size(11).text_color(t.blocked).child("投递失败: " + err)] : []),
          ]));
          if (ask) {
            rows.push(v_flex().w_full().gap(3).px(6).py(2).rounded(6).bg(t.chrome)
              .id("nudge-ask-" + key)
              .on_mouse_down("left", (e, icx) => icx.stop_propagation())
              .children([
                div().w_full().text_size(11).text_color(t.muted).child("投递到 " + orchAddr + "（hc send，粘贴并回车）· 消息："),
                div().w_full().text_size(11).text_color(t.dim).child(msg),
                h_flex().gap(8).items_center().children([
                  div().flex_none().px(6).h(18).rounded(5).text_size(11).font_semibold()
                    .text_color(t.blocked).flex().items_center()
                    .hover((el) => el.bg(t.hover)).child(this.nudgeBusy.has(key) ? "发送中…" : "发送")
                    .id("nudge-send-" + key)
                    .on_click((_e, icx) => { icx.stop_propagation(); this.sendNudge(key, orchAddr, msg, icx); }),
                  div().flex_none().px(6).h(18).rounded(5).text_size(11).text_color(t.dim).flex().items_center()
                    .hover((el) => el.bg(t.hover)).child("取消")
                    .id("nudge-cancel-" + key)
                    .on_click((_e, icx) => { icx.stop_propagation(); this.nudgeAsk.delete(key); icx.notify(); }),
                ]),
              ]));
          }
        } else {
          rows.push(div().w_full().text_size(11).text_color(t.dim)
            .child("无法定位编排者（worker 终端无 parent 映射）——请人工核对并补记账本"));
        }
      }
      const open = this.fallbackAgentsOpen;
      rows.push(h_flex().gap(6).items_center()
        .id("fallback-agents")
        .on_click((_e, ccx) => { this.fallbackAgentsOpen = !open; ccx.notify(); })
        .hover((el) => el.bg(t.hover)).rounded(6).px(2).py(1)
        .children([
          div().flex_none().text_size(11).font_semibold().text_color(t.muted)
            .child("另有 " + orch.length + " 个编排相关代理在跑"),
          div().flex_none().text_size(11).text_color(t.dim).child(open ? "收起 ▾" : "展开 ▸"),
        ]));
      if (open) {
        rows.push(div().w_full().text_size(11).text_color(t.dim).child("代理实况 · 非任务"));
        for (const x of orch) rows.push(this.objectiveRow(t, x, now, known));
      }
    }
    return [v_flex().w_full().p(10).gap(5).rounded(10).bg(t.popover).children(rows)];
  }

  objectiveRow(t, x, now, known) {
    const live = x.state === "live";
    const st = live ? (x.status ?? "unknown") : null;
    const wm = addressMachine(x.address, known);
    const bits = [];
    if (live && st === "idle" && this.idleFor(x.address, now) > 0) bits.push("idle " + dur(this.idleFor(x.address, now)));
    if (typeof x.turn === "number") bits.push("turn " + x.turn);
    if (x.where) bits.push(x.where);
    return h_flex()
      .id("obj-" + x.address)
      .w_full().px(10).pt(5).pb(5).gap(8).rounded(8)
      .hover((el) => el.bg(t.hover))
      .on_click(() => { if (live) run("terminal.peek", { terminal: x.address }); })
      .children([
        this.glyph(t, st),
        v_flex().flex_1().gap(2).children([
          h_flex().gap(6).items_center().children([
            this.chip(t, x.agent ?? x.program?.name ?? "agent", t.working),
            ...(wm ? [this.chip(t, wm, t.dim)] : []),
            div().flex_1().text_size(12).font_semibold().text_color(t.foreground)
              .child(x.address + (x.name ? " · " + clean(x.name) : "")),
          ]),
          div().flex_1().min_w(0).text_size(11).text_color(t.muted).truncate()
            .child(bits.join(" · ") || "—"),
        ]),
      ]);
  }

  render(cx) {
    const t = theme();
    const now = Date.now();
    const all = terminals();
    const spaceList = spaces();
    this.track(now);
    this.probeRender(now); // 第 0 步探测（P1-12，只记录不改变行为）
    const byAny = new Map();
    for (const x of all) {
      byAny.set(x.address, x);
      if (x.name) byAny.set(x.name, x);
    }
    // 机器维度：已知机器名单与 ready 集合渲染时现取，免缓存陈旧。
    const known = knownMachines();
    // worker 派发空间排除集（B1 / 评审 R2 N-M1）：同机所有 board 的 b.space
    // （this.boards 含归档，覆盖面最全）按机器分键——一个空间只要是任何编排的
    // worker 派发空间，就不是任何编排的主空间，兄弟 agent 空间不再能冒充主空间。
    const workerByMachine = new Map();
    for (const x of this.boards) {
      if (!x.space) continue;
      const k = boardMachine(x, known, spaceList) ?? "";
      if (!workerByMachine.has(k)) workerByMachine.set(k, new Set());
      workerByMachine.get(k).add(x.space);
    }
    // 发布权威派发空间集（方案 A / spaces-orch 消费）：机器 → b.space 名单进
    // shared（持久化，spaces-orch 用它 + 命名约定并集做侧栏「代理空间」分区）。
    // 内容不变不写，避免每轮渲染触碰磁盘。键与集合语义见 spaces-orch/main.js。
    try {
      const pub = {};
      for (const [k, v] of workerByMachine) pub[k] = [...v];
      const s = JSON.stringify(pub);
      if (s !== this.workerPublished) {
        this.workerPublished = s;
        setShared("orchboard.workerSpaces", pub);
      }
    } catch {}
    // 派发空间 → 工作中代理地址集（C0 代理复活信号 + C4 归档提示）：只认
    // working/blocked——收尾三档下长期存活、闲置待命的 worker 不得触发复活。
    const workingBySpace = new Map();
    {
      const workersSet = sharedWorkerSets();
      for (const x of all) {
        if (x.state !== "live") continue;
        const st = x.status ?? null;
        if (st !== "working" && st !== "blocked") continue;
        const sp = agentSpaceOf(x, spaceList, workersSet);
        if (!sp) continue;
        if (!workingBySpace.has(sp.name)) workingBySpace.set(sp.name, new Set());
        workingBySpace.get(sp.name).add(String(x.address));
      }
    }
    // 退出机制分档：未退出 → 清单与汇总；done>48h / 失联>14 天 / ✕ 手动隐藏 → 归档区。
    // 手动隐藏的板先过 C0 复活判定：账本复活 / 派发空间出现新工作代理 → 整族
    // 解除关闭回任务清单，并写回共享文件（三端同步恢复）。
    const activeBoards = [];
    const archivedBoards = [];
    const unhideTags = [];
    let hiddenDirty = false;
    for (const b of this.boards) {
      b.mainSpace = mainSpaceOf(b, spaceList, workerByMachine); // 唯一调用点（含归档，与 b.docs 同模式）
      b.cls = this.classify(b, now); // 分档结果挂板，section / warn 计算复用
      if (this.hidden[b.tag] && this.viewRevived(b, now, workingBySpace)) {
        for (const x of this.relatedBoards(b)) {
          if (this.hidden[x.tag] !== undefined) { delete this.hidden[x.tag]; hiddenDirty = true; unhideTags.push(x.tag); }
        }
      }
      if (this.hidden[b.tag] || b.cls === "exit" || b.cls === "exit-lost") archivedBoards.push(b);
      else activeBoards.push(b);
    }
    if (hiddenDirty) this.persistHidden();
    for (const tag of unhideTags) this.pushViewSafe(tag, { op: "unhide", at: now, by: this.deviceId }).catch(() => {});
    const ready = new Set(machines().filter((m) => m.layout === "ready").map((m) => m.name).filter(Boolean));
    // 告警统一计算（B5）：对每个未退出 board 算 b.warns（warnRows + 失联行），
    // section / 汇总面板只读——折叠隐藏时不重算，面板与卡片口径一致。
    for (const b of activeBoards) {
      const ws = this.warnRows(t, b, byAny, now, ready, known);
      if (b.cls === "lost") {
        const last = this.lastActivity(b);
        ws.push({ level: "red", text: "距最后动静已 " + dur(now - last) + "（最后更新 " + (b.updated || "时间未知") + "）且编排未完成 → 编排者可能已失联，请人工核验，或 ✕ 手动退出" });
      }
      b.warns = ws;
    }
    // 按工作空间分组（worker 派发空间 → 回退编排者实况空间 → 未标注），
    // 分组键 = 机器 × 空间（不同机器的同名空间不合并），只由未退出 boards
    // 构建；组间不跨空间求和；组内编排顺序沿用 boards 排序。
    const groups = new Map();
    for (const b of activeBoards) {
      const orch = b.orchestrator ? byAny.get(b.orchestrator) : null;
      const gname = b.space || spaceNameOf(orch, spaceList) || "未标注空间";
      const machine = boardMachine(b, known, spaceList);
      const key = (machine ?? "") + "\x00" + gname;
      if (!groups.has(key)) groups.set(key, { machine, gname, boards: [] });
      groups.get(key).boards.push(b);
    }
    // 空间排序：第一档（组内含未 done 任务）恒在最前 → 档内按加入锚点倒序
    // （新加入的空间在上）。锚点 = 组内最早 taskStart 三级降级返回值（任务
    // 生命周期内恒定，列表不跳动；禁止用 updated/mtime 等易变值排序）。
    const groupList = [];
    for (const g of groups.values()) {
      const tier = g.boards.some((b) => b.overall !== "done") ? 0 : 1;
      let anchor = null;
      for (const b of g.boards) {
        const ms = this.taskStart(b, now).start.getTime();
        if (anchor === null || ms < anchor) anchor = ms;
      }
      // 组级主空间归属（C3）：任一未归属 → 无前缀；归属名不全同 → 无前缀（混合
      // 仓库的组不标注，防误导）；全同名 → { name, verified = 全部确证才 true }。
      const owners = g.boards.map((x) => x.mainSpace);
      let gMain = null;
      if (!owners.some((o) => !o) && new Set(owners.map((o) => o.name)).size === 1)
        gMain = { name: owners[0].name, verified: owners.every((o) => o.verified) };
      // 组级告警计数（B5）：red / amber 条数，汇总面板「⚠ N」与「需关注」用。
      let redN = 0, amberN = 0;
      for (const x of g.boards) for (const w of (x.warns ?? [])) { if (w.level === "red") redN++; else amberN++; }
      groupList.push({ machine: g.machine, gname: g.gname, mainSpace: gMain, alerts: { red: redN, amber: amberN }, boards: g.boards, tier, anchor: anchor ?? 0 });
    }
    groupList.sort((x, y) => (x.tier - y.tier) || (y.anchor - x.anchor));
    const sections = [];
    const sectionPos = new Map(); // tag → sections 内位置（汇总行跳转用）
    for (const g of groupList) {
      sections.push(this.groupHeader(t, g.gname, g.boards, g.machine));
      if (g.machine && !ready.has(g.machine))
        sections.push(div().w_full().px(2).text_size(11).font_semibold().text_color(t.blocked)
          .child("⚠ 主机 " + g.machine + " 离线——以下为最后已知状态，可能过期"));
      for (const b of g.boards) {
        sectionPos.set(b.tag, sections.length); // push 前的 length 即真实位置
        sections.push(this.section(t, b, byAny, spaceList, now, cx, ready, known));
      }
    }
    // 汇总面板：scanErr 或无未退出空间（全零行无意义）时整个不渲染。
    const showSummary = !this.scanErr && groupList.length > 0;
    // 磁盘 archive/ 目录名名单（C5，各机扫描带回的并集）：空状态区分「未记账」
    // 与「账本已磁盘归档」。
    const archDirNames = new Set();
    for (const v of this.archDirs.values()) for (const d of v) archDirNames.add(d);
    const machineErrRows = [...this.machineErr.entries()].map(([m, e]) =>
      div().w_full().text_size(11).text_color(t.blocked).child("主机 " + m + " 扫描失败: " + (e || "未知错误")));
    // 非 ready 机器提示行（C2）：连接着但未就绪 → 其账本轮内未扫描，远端编排
    // 可能因此缺失——此前完全静默，是「找不到编排任务」的盲区之一。
    const pendingRows = (this.pendingMachines ?? []).map((m) =>
      div().w_full().text_size(11).text_color(t.dim).child("主机 " + m + " 未就绪——其编排账本未扫描（连接恢复后自动纳入）"));
    const body = [];
    if (this.scanErr) body.push(div().w_full().text_size(11).text_color(t.blocked).child("扫描失败: " + this.scanErr));
    body.push(...machineErrRows);
    body.push(...pendingRows);
    body.push(...this.badLedgerRows(t, byAny));
    const secOffset = body.length; // sections 在 body 中的起始索引 = 真实前缀长度（错误行/扫描失败行均占位）
    if (sections.length) body.push(...sections);
    else body.push(...this.fallback(t, spaceList, now, known, archivedBoards, archDirNames));
    body.push(...this.archivedBlock(t, archivedBoards, byAny, spaceList, now, cx, ready, workingBySpace));
    // tag → board-scroll 直接子元素索引（汇总行跳转）：body 每轮重建，索引同步
    // 每轮重算；scroll_to_item 点击时消费的是最近一轮布局。
    this.sectionIndex = new Map();
    for (const [tag, i] of sectionPos) this.sectionIndex.set(tag, secOffset + i);
    return v_flex().w_full().h_full().min_h(0).p(12).gap(10).bg(t.canvas).children([
      h_flex().gap(8).items_center().children([
        div().flex_none().text_size(12).font_bold().text_color(t.foreground).child("编排看板"),
        div().flex_1().min_w(0).text_size(11).text_color(t.dim).truncate()
          .child("清单: 各机 ~/.opencode/orchestration/*/status.json · 客观: hc 实时 · 点步骤跳负责人终端"),
      ]),
      ...(showSummary ? [this.summaryPanel(t, groupList, now, cx)] : []),
      v_flex().id("board-scroll").flex_1().min_h(0).overflow_y_scrollbar()
        .track_scroll(this.scrollHandle).gap(10).children(body),
    ]);
  }
}
