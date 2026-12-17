# 变更日志

本项目的所有重要变更都记录在这里。

格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## 0.2.4 — 2026-12-17

### 适配 DSH 0.3.0-rc.3：chat 白名单边界与 cua / `computer-use` 技能分工

- **chat 预设工具边界**：DSH 0.3.0-rc.3 的 chat 预设用根注册表 `tool-registry-native.allow: [web_search, web_fetch]` 限制工具，`android_*` 在 chat 中不可见、调用返回 `UNKNOWN_TOOL`。更新 `README.md`、`cordis.patch.yml`、`index.js`、`lib/on-demand.mjs`、`lib/skill-content.md`：区分插件视图层 fail-open（`minimal` 等）与 chat 的根注册表过滤，说明 chat 需切到标准 / 创造 / PTC / 极简等模式。
- **与运行时 cua / 内置 `computer-use` 技能分工（模型可见）**：rc.3 起 `ui-cua` 默认开启并由原生提供方默认提供 `computer-use` 技能（只约束 cua 工具、操作运行 DSH 的本机）。更新 `lib/skill.mjs` 的 description / whenToUse、`lib/skill-content.md` 与 README：Android 应用/模拟器经 adb 用 `android_*`（AVD 管理、装包、UI 树、logcat）；非 Android 本机桌面 GUI 才用 `cua_run_code` 并按 `computer-use`；`android_*` 不是 cua 工具、不需要加载 `computer-use`；默认模拟器 headless 无可见窗口，勿用 cua GUI 点击代替 `android_ui_dump` / `android_ui_tap` / `android_logcat`。同步补测试断言。
- **验证**：`node --test` 196 pass；技能正文 5299 字符（< 8192）；`devkit_lint`、`check-plugin-locale`、`check-tool-names`、`check-plugin-release` 见提交与发版记录；本轮未安装/未重启宿主（已装仍为 rc.2），无运行时代码逻辑改动。

### 经验教训

- **现象**：插件在 `minimal` 等没有 `skill` 工具的模式下 fail-open，文档据此写成“没有 skill 工具的模式自动常驻”；rc.3 chat 同样没有 skill 工具，但它的根注册表 allow 只放行 `web_search` / `web_fetch`，`android_*` 仍不可见并返回 `UNKNOWN_TOOL`。**根因**：把 `ctx.tools.include(view)` 视图层的可见集当成了最终模型工具表，忽略 preset 自带根注册表过滤。**正确做法**：文档与测试明确区分“视图层 fail-open”与“根注册表放行”；真实 Loader 分别验证 minimal 可见与 chat 的 `UNKNOWN_TOOL`。**反例**：在 README/技能里笼统写“任何模式可用”，或在插件里为 chat 写旧版兼容分支。
- **现象**：`computer-use` 技能默认进入技能目录且强调“调用任何 cua 工具前先读”，容易让模型把它当成所有设备/界面自动化的前置，或试图用 cua GUI 点击代替 adb 操作 headless 模拟器。**根因**：两个能力操作对象与通道完全不同（cua = 本机桌面窗口；android_* = 经 adb 的 Android 设备/模拟器），但原技能文案没有点明 `android_*` 不是 cua 工具。**正确做法**：在 description / whenToUse / 正文 / README 四处同时写清 adb 通道、`android_*` 非 cua 工具、headless 无窗口与首选工具。**反例**：只在 README 里补一句，而模型实际读到的技能目录与正文仍不区分。

## 0.2.3 — 2026-12-13

### 适配 DSH 0.3.0-rc.1：按需门控改用 AgentToolRegistry 语义

- DSH 0.3.0 的 `tool-registry-roots` 升级移除了 `ctx.tools.register(def, { when })`
  （以及 `resolve()` / `executable()` / `definitions()` / `schemas()`）：
  - 新增 `lib/on-demand.mjs`：鸭子类型实现 `get()` / `getAll(scope)` 的「按 Agent 可见」层
    （`ctx.tools.include(view)` 挂一层），在 `agent/created`、`tools/result`（skill 加载）、
    `session/event`（斜杠调用 / 切换 preset）上重算并写回该 Agent 的可见集；
    不 import `@deepseek-ai/*`（第三方插件解析不到）。
  - 判定只在**事件回调**里求值：运行时 `ToolsService.callRoot()` 禁止根注册表（及其 include 的
    注册表）在读期间回调 `ctx.tools`，所以 fail-open 判据必须提前算好缓存。
  - 语义与旧 `when` 一致：skill 加载 / 斜杠调用 / resume 请求头兜底 → 放行；
    看不到 `skill` 工具的模式 fail-open 常驻；`onDemand: false` 直接常驻注册。
- 测试同步改写（旧 `when` 断言改为视图可见性断言，不删用例）：196 pass。
- README「按需加载」改写为新机制，不留旧 API 描述。
- 真实 Loader 验证（0.3.0-rc.1 headless 沙箱）：加载 skill 前 `android_status` 不在工具表，
  加载后下一步真实执行并返回环境结论。

## 0.2.2 — 2026-11-26

### 文档：README 整理为只描述当前版本 + 补清单仓库字段

- README 去掉版本史（改名 / 适配 / 按需门控的实施过程）、验证记录、实测日期与「某版本起」
  叙述，只保留「当前是什么 / 前置条件 / 怎么装 / 15 个工具怎么用 / 配置 / 多会话隔离 /
  限制 / 错误码」；能力清单按当前版本重写（15 个工具、11 个配置字段、错误码枚举、
  技能触发方式一个不漏），并保留「加载方式」标记行；
- `package.json` 补 `repository` / `homepage` / `bugs` 三件套（指向本仓库），
  满足 conventions §12.2「About 信息必须跟着包走」。

无代码改动。

## 0.2.1 — 2026-11-25

### 文档：README 补「加载方式」标记（devkit 约定 §10.0）

纯文档改动，无行为变化：README 顶部新增「加载方式」一节，写明 按需（skill 门控）；
并补上 skill 入口与 `onDemand: false` 退路（或常驻理由）。标记行原文：

```text
加载方式：按需（skill: `android-emulator`；入口：`skill` 工具 / `/android-emulator`；关闭：该行 config 设 `onDemand: false`）
```


## [0.2.0] - 2026-11-24

### 变更（**默认行为变化**：工具改为按需加载）

- **15 个 `android_*` 工具改为「按需门控」**：平时**不进**模型工具表（每请求省下整包 schema），
  模型用 `skill` 工具加载本插件自带的 `android-emulator` 技能后，从**下一个模型步**开始出现；
  用户也可以 `/android-emulator` 斜杠调用触发。这是 `dsh-desktop-control` 0.8.0 已验证模式
  的同一份实现（`createToolGate`），没有第二种模式。
- **新增随插件的 runtime skill `android-emulator`**（`lib/skill.mjs` + `lib/skill-content.md`，
  `ctx.skills.register` 注册）：写明「`android_status` 先探环境 → 会话专属 AVD 与
  `maxInstances`/磁盘预算 → 装包（ABI 预检、`translated` 不要用耗时判性能）→ 启动/停止 →
  UI 树 + 点击/滑动/输入/按键/等待 → 截图 → logcat 定位崩溃」，并明确「工具是按需的，
  加载本技能后从下一步出现」。
- **新增配置 `onDemand`（默认 `true`）**：设 `false` 恢复 1.2.x 的常驻行为（工具永远可见）。
  没有 `skill` 工具的模式（`minimal` 等）**fail-open** 自动保持常驻——判据是该 agent 自己
  scope 里 `ctx.tools.get('skill', agent)` 是否可见，不用 `ctx.get('skills')`
  （宿主平面看不到 preset 内注册的 skill 服务，那样会永远 fail-open 等于没门控）。
- `resume` / `fork` 兜底：会话历史请求头里已声明过本插件工具时直接放行（内存标记会丢，
  历史声明不会）。`agent/disposed` 时清掉该 agent 的内存标记。

### 升级须知

- **升级后模型默认看不到 `android_*` 工具**，这是预期行为：任务涉及安卓设备时让它先
  `skill({ name: "android-emulator" })`，或用户输入 `/android-emulator`。
- 不想要按需（例如某些自动化脚本直接依赖工具常驻）：`config.onDemand: false`。
- 升级不需要改 AVD/设备状态，与 v1.2 的多会话隔离、磁盘预算完全兼容。

### 验证

- 单测：`node --check index.js` / `lib/skill.mjs` / `test/on-demand.test.mjs` 全过；
  `node --test "test/**/*.test.mjs"` → **194 pass / 0 fail**（原 184 条一条未红，新增 10 条）。
- 新增 `test/on-demand.test.mjs` 覆盖：默认门控（15 个工具全部带 `when`）/ skill 注册与
  kebab-case 名 / 加载后放行 / 别的 skill 不放行 / 失败调用不放行 / 斜杠调用 /
  resume 兜底 / fail-open / `onDemand:false` / `normalizeConfig` 默认值 /
  `agent` 缺失与 `requestHeader()` 抛错与 dispose 清标记。
- **真实 Loader 沙箱回归**（devkit headless `ondemand-android-emulator`）：

  | 步 | 原始结果 |
  |---|---|
  | `devkit_sandbox_create`（headless） | 成功，退出码 0 |
  | `devkit_sandbox_install`（本包） | `dsh-android-emulator 0.2.0 <- E:\dsh-plugins\dsh-android-emulator` |
  | `devkit_sandbox_compose { grep: "android-emulator" }` | 合成树出现 `# == dsh-android-emulator` / `- id: android-emulator` / `name: dsh-android-emulator` |
  | `devkit_sandbox_run` 第 1 步（不加载技能直接调 `android_status`） | `Error: unknown tool "android_status"` ✅ 门控生效 |
  | 第 2 步（`skill` 加载 `android-emulator`） | `<skill_content name="android-emulator">`（外加 `<skill_resources>` / `<skill_instructions>`） |
  | 第 3 步（再调 `android_status`） | 工具**真的执行**并返回环境原文：`Android SDK：C:\Users\<用户>\Android\Sdk`、`AVD：（无）`、`实例：0/2 台在线`、`硬件加速：可用（whpx）`；无 `unknown tool`、无 `tool returned invalid output` |
  | `devkit_sandbox_destroy` | 已删除，零残留 |

  沙箱回归只验证**工具可见性与注册**，全程未启动任何 Android 模拟器（第 3 步 `android_status`
  只探测 SDK 与设备列表）。

## [0.1.6] - 2026-11-12

### 文档

修正 0.1.5 提交里 `test/e2e-real.mjs` 头部注释的格式笔误（新增说明与原有「为什么单独放一个
文件」之间漏了一个 `*` 空行，渲染成 `* * 为什么…`）。纯注释改动，行为不变。

单测：`node --test "test/**/*.test.mjs"` → 184 pass / 0 fail；裸跑 `node --test` → 188 pass / 0 fail。

## [0.1.5] - 2026-11-12

### 修复

裸跑 `node --test`（不带 glob）时误报 1 个单测失败：Node 22 的测试运行器会把 `test/` 下
**所有** `.mjs` 当测试文件执行，手动 e2e 脚本 `test/e2e-real.mjs` 也被加载；本机有 SDK
但没有运行中的模拟器，其关键步骤 `android_ui_dump` 返回 `DEVICE_NOT_RUNNING`，脚本按设计
退出 1，被测试运行器报成 `test\e2e-real.mjs` 失败。

- `test/e2e-real.mjs` 检测测试运行器上下文（`NODE_TEST_CONTEXT`）时自行跳过并打印提示；
  手动执行（`node test/e2e-real.mjs`）行为不变。
- 规范跑法不变：`node --test "test/**/*.test.mjs"` → 184 pass / 0 fail；裸跑
  `node --test` 现在也全绿（188 pass / 0 fail，多出的是 `test/helpers/*.mjs` 与自行跳过的 e2e 脚本）。

### 验证

- 适配 DSH `0.2.2-rc.2`：插件无代码改动需求（只用 `ctx.tools.register` + `ctx.effect`，
  rc.2 的 `Session.append` 重载 / runtime-context 提醒包装 / 附件错误码等破坏面均未涉及）。
- 真实 Loader 沙箱回归（devkit headless `a-android-emulator-regress`）：`create`/`install` exit 0 →
  `compose` 合成树出现 `- id: android-emulator` → `devkit_sandbox_run`（「调用 android_status
  （无参数）并逐字贴出原始输出」）**exit 0**，工具在真实注册表里被调用、返回值过运行时校验，
  **无 `tool returned invalid output`**。

## [0.1.4] - 2026-11-06

### 变更

适配 DSH `0.2.2-rc.1`（**无代码改动**：插件只用 `ctx.tools.register` + `ctx.effect` 这组 Cordis
公开 API，工具 schema 仍是手写严格 JSON Schema 子集，返回值校验路径未变）。

### 验证

- 真实 Loader 沙箱回归（devkit headless `android-emulator-regress`）：`create`/`install` exit 0 →
  `compose` 合成树出现 `- id: android-emulator` / `name: dsh-android-emulator` →
  `devkit_sandbox_run`（「调用 android_status（无参数）并逐字贴出原始输出」）**exit 0**，
  工具在真实注册表里被调用，返回 SDK `C:\Users\32471\Android\Sdk`、无 AVD、本会话 0 台设备、
  `whpx` 可用，**无 `tool returned invalid output`**。
- 单测：`node --test "test/**/*.test.mjs"` → **184 pass / 0 fail**。

## [0.1.3] - 2026-10-27

### 变更

- 插件图标改为手绘 SVG，对齐 dsh 官方插件图标的矢量语言（36×36、透明底、官方蓝色渐变、同一描边与留白）：
  `icon.png` → `icon.svg`，`package.json` 的 `icon` 与 `files`、`DESIGN.md` 的写作用域说明同步更新。
  纯资源与文档改动，不涉及代码逻辑。

## [0.1.2] - 2026-10-27

### 变更

- 插件图标换成 gpt-image-2.5 生成的 PNG 图标（256×256，圆角透明）：`icon.svg` → `icon.png`，
  `package.json` 的 `icon` 与 `files` 同步更新。纯资源与清单改动，不涉及代码逻辑。

## [0.1.1] - 2026-10-26

### 修复（多会话并发场景下的四个真实缺陷，均由双会话真机回归暴露）

- **`emulator_start` 并发时会认领别人的设备**：等设备出现用的是「启动后新出现的 `emulator-*`」，
  两个会话同时启动时，B 的设备可能先出现，A 会把它当成自己的。端口是自己分配的，
  所以改成**用已知 port 反推 serial**（`emulator-<port>`），彻底消除互认可能。
- **端口选择会撞车**：`taken` 集合只统计 `state === 'device'` 的设备，漏掉 **offline /
  unauthorized** 的——它们一样占着端口。实测两个会话两次都选中 `5554`。
  现在按 `adb devices` 的**全量**列表 + 进程表排重。
- **启动器退出被误报成启动失败**：Windows 上 `emulator.exe` 会拉起
  `qemu-system-*-headless.exe` 后自己先退出，旧判据只看启动器 pid，于是设备明明还在
  offline 启动中却报 `EMULATOR_START_FAILED`，agent 重试 → 撞端口 → 雪崩。
  现在加 45 s 宽限期：宽限期过了、启动器仍不在、设备也没出现，才判失败。
- **`emulator_stop` 对「从未存在过」的 serial 伪造成功**：以前对任意不存在的 serial 都走幂等
  分支，报「已停止本会话 1 台模拟器」，而实际什么都没停（该过程还绕过了归属判定：
  启动超时会清掉进程记录，归属信息随之丢失）。现在区分两种情况——
  「本会话记录过但设备已消失」= 幂等成功；「从没见过这个 serial」= `DEVICE_NOT_RUNNING`。

### 验证

- 单测 184/184 全绿（新增 1 条幽灵 serial 的回归用例 + 1 条双会话命名用例）。
- 双会话真机回归（两个 `agent.id`、真实 SDK/emulator/adb）：**命名隔离、sessionKey 分区、
  跨会话拒绝（不再伪造成功）、各自 `removeAvd` 只删自己的 AVD —— 全部 PASS**。
- ⚠️ 「两台同时在线并互相操作」这一段**未能在本机完成**：回归途中本机 WHPX 进入故障态
  （`emulator -accel-check` 仍报 usable，但**模板 AVD 用纯命令行也启动不到 `boot_completed`**，
  日志停在 `WHPX ... operational`、androidboot 参数块重复 3 次）。同一台模板 AVD
  在此之前（同一天 14:16/14:22 两次沙箱回归）都只用 69–70 s 就 boot 完成，
  说明是宿主机虚拟化状态问题，不是插件缺陷。恢复需重启 Windows。

## [0.1.0] - 2026-10-26

### 变更（**默认行为变化**）

- **多会话隔离（默认开启）**：一个 Host 进程里的多个会话现在**各自拥有一台模拟器和独立的运行状态**。
  A 会话装包、点击、`android_emulator_stop` 都不再影响 B 会话。
  - 会话标识来自工具 `execute(args, exec)` 的 `exec.agent.id`（即 SessionId），
    无 agent 上下文时落到 `'shared-default'` 共享槽；
  - 所有状态（当前设备、最近安装的包、进程归属）按 `sessionKey` 分区；
  - `android_emulator_start` 会确保**本会话专属 AVD** `<avdNamePrefix|avdName>--<sessionShort>` 存在
    （`sessionShort` = sessionKey 清洗后前 8 字符），用独立端口 `5554 + 2*slot` 启动，
    返回值新增 `sessionKey` 与 `createdAvd`（是否本次新建）；
  - `android_status` 返回值新增 `sessionKey`、`instances[{sessionKey,serial,avd,pid,booted,lastPackage}]`、
    `instanceLimit{count,max}`、`avdDisk{sessionAvdCount,totalGb,freeDiskGb}`；
    `avds[].kind` 区分 `session-pinned`（会话专属）与 `template`（基础模板）。
  - 想恢复 v1.1 的共享行为：`perSession: false`（见下方「说明」）。
- **`DEVICE_BUSY` 跨会话守卫**：**绝不静默跨会话操作**。显式传了别的会话的 `serial` 时，
  所有设备类工具返回 `ok:false, code:"DEVICE_BUSY"` 并说明归属；
  同时运行的模拟器数达到 `maxInstances`（默认 2）时，`android_emulator_start` 也返回 `DEVICE_BUSY`
  并列出当前占用者与下一步。
- **`android_emulator_stop.all` 语义变化**：从「所有设备」改为「**本会话**的全部设备」。
- **会话 AVD 不带快照**：会话专属 AVD 统一以 `-no-snapshot` 启动，每台省下约 2.5 GB 的
  `snapshots/default_boot/ram.img`；代价是每次走无快照冷启动（实测 38.2 s）。

### 新增

- **三个配置项**：`perSession`（默认 `true`）、`maxInstances`（默认 `2`，钳制 1–8）、
  `avdNamePrefix`（会话 AVD 名前缀，空则用 `avdName`）。
- **`android_emulator_stop.removeAvd`**（默认 `false`）：停在设备后**删除本会话**的专属 AVD，
  释放约 4–6.5 GB 磁盘。只删自己的，不碰别人的、也不碰基础模板。
- **磁盘可视化**：`android_status.avdDisk`（`sessionAvdCount` / `totalGb` / `freeDiskGb`），
  剩余磁盘 < 8 GB 时 `suggestions[]` 会提示清理。

### 修复

- **会话专属 AVD 名会撞车（严重，本版本自身缺陷，真机回归抓到）**：真实 dsh 的 SessionId 形如
  `session-<uuid>`，旧实现直接取前 8 字符，得到的永远是通用前缀 `session-` ——
  **所有会话映射到同一个 AVD 名**，「一个会话一台模拟器」实际退化成「所有会话抢同一台」。
  现在截断点落在分隔符上时改取**可辨识段**：剥掉 `session` / `agent` 等通用词后取 UUID 第一段
  （如 `session-9e1ca070-…` → `9e1ca070`），仍拿不到则用 8 位哈希兜底。
  *升级须知*：旧版本已创建的 `dsh_android--session-.avd` 会成为孤儿（新版本用新名字），
  可用 `avdmanager delete avd -n "dsh_android--session-"` 删除，回收约 3.7 GB。
- **`android_emulator_stop { removeAvd: true }` 在设备已停止时不再是无操作**：以前早退分支
  直接返回「没有运行中的模拟器，不需要停止」，AVD 根本不删 —— 于是「先 stop、再
  `stop { removeAvd: true }`」第二步永远回收不了磁盘。现在早退分支同样执行删除，
  并在 message 里报告删除结果与释放空间。
- **分支契约补齐**：per-session 专属 AVD 创建路径新增的 `NO_AVD_MANAGER` / `NO_IMAGE` /
  `AVD_CREATE_FAILED`（`android_emulator_start`）与 `DEVICE_BUSY` / `INTERNAL`
  （`android_emulator_stop`）已写进测试分支表；fail-open 时 `instanceLimit.max`
  不再退化成 `0`（按配置兜成 1–8）。测试从 176/182 → **183/183 全绿**。
- **磁盘行的措辞不再误导**：`avdDisk.sessionAvdCount` 统计的是**跨会话**的全部插件会话 AVD
  （磁盘是共享的，预算必须按总量算），但文本行以前写作「会话 AVD N 个」，容易被读成
  「本会话还有 N 个」。现在明确标注「（跨会话，不只本会话）」，与 `schema` 里的描述一致。

### 说明

- **为什么要默认开**：v1.1 及以前状态是模块级单例，多个会话共享同一台设备——A 启动的设备会被
  B 的 screenshot/tap 直接操作、A 装的包会被 B 的 `app_launch` 默认启动、A 的 `emulator_stop`
  会停掉 B 正在用的设备。这与「一个会话一个隔离环境」的直觉相反，也是本轮修复的问题。
- **资源代价必须先算账**：每台会话模拟器实测约 **4–6.5 GB 磁盘**（含旧快照则更多）
  + **2 GB RAM** + **40–90 s 启动**。`maxInstances` 默认 2，两台就是约 8–13 GB 磁盘 + 4 GB RAM。
  磁盘紧张时调 `maxInstances: 1`，并定期用 `removeAvd: true` 清理。
- **要旧行为**：`perSession: false`。状态仍按 `sessionKey` 分区，但只有 `shared-default` 槽被使用，
  且**会话之间会互相干扰**（A 的点击/装包/停设备会作用在 B 的设备上）。只在愿意接受干扰时用。

## [0.0.1] - 2026-10-25

### 变更

- **开源（MIT）**：仓库改为 public，`license` 由 `UNLICENSED` 改为 `MIT`，新增 `LICENSE` 文件。
- **开源前脱敏**：移除本机绝对路径与用户名（改为 `%LOCALAPPDATA%` / `%USERPROFILE%` / `<插件目录>` 等占位）；
  将示例应用相关的包名与应用名替换为通用的 `com.example.demo` / 「示例应用」；去掉其它插件名引用。
  **测试 fixture 的 XML 结构完全不变**（节点数 / bounds / 中文 UTF-8 / 实体转义），135 个测试仍全绿。
- 无功能变化。

### 说明

- 公开仓库包含完整的 v1.1.1 功能代码。为彻底移除历史中的本机路径与真实邮箱，开源时把提交历史
  重建为单个初始提交；版本演进记录见本文件的各版本条目。
- README 中的真机实测数据（截图字节数、节点数、耗时）保留，它们是本机实测原始值。

## [1.1.1] - 2026-10-24

### 测试

- 补 4 条 `tool-output` 契约守护测试（186 行）：`translation` 在**每个工具的每个 code 分支**
  都必须是完整 8 字段（非 `{}`、非 `undefined`、`kind` ∈ `ndk-translation/houdini/native/none`）；
  成功分支是非空真实形态、失败分支是合法空值；`translation` 可无损 JSON 往返。
  防的是 `additionalProperties:false` 下最容易复发的坑——把嵌套字段写成可选、或失败分支忘了填，
  运行时才表现为 `tool returned invalid output`。
- 测试总数 131 → **135**。无行为变化。

## [1.1.0] - 2026-10-24

### 新增

- **ARM 转译层探测**：`android_status` 与 `android_emulator_start` 新增
  `translation{bridge, version, enabled, kind, arm64, arm32, abilist64[], abilist32[]}`。
  `kind` 区分 `ndk-translation`（Google `libndk_translation`）/ `houdini` / `native`（ARM 真机）/
  `none`；`arm64` / `arm32` 表示设备**能否运行**该位宽的 ARM 库（原生或转译）。
  探测失败不影响主流程（返回 `kind:"none"` 的空对象并在 `message` 里注明），
  具体原因（例如 adb 不可用）另见 `sdk.problems`。
- **`abiKind` 区分**：`android_apk_install` 新增 `abiKind`（`"native"` / `"translated"` / `"none"`）
  与 `translation`——一眼看出这次安装是原生执行、**通过 ARM 转译执行**，还是纯 Java 无关 ABI。
- **32 位 ARM 的明确诊断**：`armeabi-v7a`-only 的 APK 会在安装前返回 `ABI_MISMATCH`，`message`
  说明「官方 Android Emulator 已无 32 位 ARM 转译层/镜像（`abilist32` 为空），32 位 ARM APK 无法在
  官方模拟器运行」，并给出「改用含 `arm64-v8a` / `x86_64` 的包」等替代方案——
  不再笼统只说"重建 x86_64"。

### 说明

- **转译层不可由插件控制**：实测 `emulator -prop ro.dalvik.vm.native.bridge=0` 会被忽略
  （`unexpected '-prop' value (...), only 'qemu.*' properties are supported`），启动后属性与不传时
  完全一致。所以 `android_emulator_start` / `android_status` / `android_apk_install` 只**探测并报告**
  `translation`，不提供开关参数；要改变转译能力只能换系统镜像。

### 变更

- **修正 v1.0.0 的错误结论**：v1.0.0 断言「arm-only 的 APK 在 x86_64 模拟器上装不了」，实测是**错的**。
  Android 11+ 的 `google_apis` x86_64 镜像自带 Google `libndk_translation`（0.2.3），
  原始 82 MB arm-only APK 能装（2.6 s）、能启动、能截图。`ABI_MISMATCH` 的判定与措辞随之重做，
  分「含 arm64 但设备无 arm64 能力」/「只有 32 位 ARM」/「其它」三种情况给出针对性建议。
- 通过 ARM 转译安装时，`message` 与 `tips` 附带性能提醒：
  「功能可用，但性能低于原生；**不要用转译下的耗时判断真机性能**，大计算（如 ONNX 推理）可能明显变慢」。

### 文档

- README 新增 **「测试 ARM 的 APK」** 专节：结论先行表、本机实测数据（bridge/version/abilist/
  安装 2.6 s / `primaryCpuAbi=arm64-v8a` / 截图 613,952 B / logcat `nativeloader … lib/arm64-v8a`）、
  `translation` 与 `abiKind` 读法、转译性能警告、32 位 ARM 不支持的替代方案，
  以及「为什么不能关掉转译」的实测记录（`-prop ro.*` 不被支持）。
- README 工具表同步 `android_status.translation`、`android_emulator_start.translation`、
  `android_apk_install.abiKind` + `translation`。
- 移除「x86 主机上必须用 x86_64 的 APK」这一过时警告，改为按 ABI 能测/不能测的对照表。

## [1.0.0] - 2026-10-24

### 新增

- **15 个 `android_*` 工具**，让 agent 在安卓应用开发中自己完成「装包 → 操作 → 断言」闭环：
  - 环境与设备：`android_status`、`android_avd_create`、`android_emulator_start`、
    `android_emulator_stop`
  - 应用生命周期：`android_apk_install`、`android_app_launch`、`android_app_stop`
  - 界面交互：`android_ui_dump`、`android_ui_tap`、`android_ui_swipe`、`android_ui_input`、
    `android_ui_key`、`android_ui_wait`
  - 观测：`android_screenshot`、`android_logcat`
- **Android SDK 自动发现**：`config.sdkPath` → `ANDROID_HOME` → `ANDROID_SDK_ROOT` →
  `%LOCALAPPDATA%\Android\Sdk` → `%USERPROFILE%\AppData\Local\Android\Sdk` → `C:\Android\Sdk`，
  取第一个含 `platform-tools\adb.exe` 的目录。
- **统一结果契约**：每个工具的输出以 `ok` / `code` / `message` 三件套开头；失败返回
  `ok:false` + 机器可读 `code`（26 个枚举值）+ 人话 `message`，不抛异常，agent 可据此决定下一步。
- **安装前 ABI 预检**：设备 ABI 与 APK 内 `lib/<abi>/` 无交集时直接返回 `ABI_MISMATCH`，
  不浪费一次必然失败的 `adb install`；`message` 给出重建 APK 的下一步建议。
- **无 UI 树解析**：`uiautomator dump` 的 XML → 结构化节点（bounds、中心点、文本反转义），
  支持按 `text` / `resourceId` / `contentDesc` 定位后按元素中心点击。
- **截图落盘**：`exec-out screencap -p` 取 PNG Buffer，按 IHDR 解析宽高，写入绝对路径供
  `read_image` 直接消费；写盘后回读 PNG magic 再确认一次（防编码层污染）。
- **首屏等待**：`android_app_launch` 启动成功后默认等 1400 ms（`settleMs` 可调）再返回——
  WebView/Capacitor 冷启动要 3–5 秒才渲染首屏，立刻截图会得到白屏。
- **WebView 页面优雅降级**：真机实测 WebView 首页的 DOM 对 uiautomator 不可见（只能 dump 到
  7 个容器节点、`text` 全空）。`android_ui_dump` 会主动提示、`android_ui_tap` 的
  `ELEMENT_NOT_FOUND` 会给出「用 `android_screenshot` + 坐标点击」的降级路径，而不是让 agent
  反复试文本定位。
- **优雅降级**：没有 SDK / 没有可用设备时，所有工具返回结构化失败
  （`NO_SDK` / `NO_ADB` / `DEVICE_NOT_RUNNING` 等）而不是抛异常或挂死。
- **零运行时依赖**：不 import `@deepseek-ai/*`、不需要 `node_modules`，安装后立即可用，
  `install_bundle` 不会产生 pendingBuilds。

[0.2.0]: https://github.com/lldwb/dsh-android-emulator/releases/tag/v0.2.0
[0.1.0]: https://github.com/lldwb/dsh-android-emulator/releases/tag/v0.1.0
[0.0.1]: https://github.com/lldwb/dsh-android-emulator/releases/tag/v0.0.1
[1.1.1]: https://github.com/lldwb/dsh-android-emulator/releases/tag/v1.1.1
[1.1.0]: https://github.com/lldwb/dsh-android-emulator/releases/tag/v1.1.0
[1.0.0]: https://github.com/lldwb/dsh-android-emulator/releases/tag/v1.0.0
