# Changelog

## v1.7.0 - 2026-12-29

- [首次长按空格](VOICE.md#第一次使用)可选择本地自动准备或使用已有云端服务。本地自动下载并校验引擎及支持中文的多语模型，优先使用显卡，支持中断续传。首次准备会预热显卡，减少第一句话的等待。用 `/voice` 调整设置。
- 本机优先用独立显卡，再试集成显卡，最后才用 CPU。自动包在 Intel Mac 与 Linux ARM64 上仅支持 CPU。
- 保留原有模型和手动配置。遇到用户改动过的听写脚本时，升级会保留配套的终端入口和依赖。

## v1.6.0 - 2026-12-28

- [终端听写](VOICE.md)取消 60 秒整段超时。按住空格连续录音，边说边写入当前光标，转写前一段时继续采集。松开补齐尾句。按 Esc 停止并保留已显示文字，按 Enter 才发送。
- 本机 whisper.cpp 支持当前句预览和修订，优先独显。模型忙时优先保留完整段落，显示积压，预览失败不会中断录音。
- 升级沿用原模型。OpenCode 模式在按住期间就会分段发送音频到已选提供方，可能按段计费。用 `/voice` 选择音频去向与模型，选好即生效。
- 分开提示麦克风电平不足、转写返回空文本和提供方登录失败。已有用户运行 `ultracode upgrade` 后重启终端客户端。

## v1.5.0 - 2026-12-28

- 对齐 OpenCode 和插件 SDK 2.6.7。同步时按版本选择旧版 CJS 或 2.6+ 的桌面插件格式。2.6.6 起支持通过远程服务器和 Web 获取插件，校验六种语言的资源、RPC 和注册表。
- 终端支持[按住空格听写](VOICE.md)，松开后写入当前提示框或问答光标处。首次明确选择 OpenCode 模型或本机 whisper.cpp。本地模式默认仅允许 GPU，独显优先，CPU 需明确允许并最后尝试。
- 跨目录同步审批及提问模式时保留当前项目目标。同步和重装会保护用户修改过的语音文件。
- 已安装的用户运行 `ultracode upgrade` 后重启客户端。单独切换 OpenCode 版本后运行 `ultracode sync`。

## v1.4.1 - 2026-12-08

跨平台提示词字节稳定性补丁：

- **Windows 提示词换行**：所有 `prompts` 相关 git 操作强制 `core.autocrlf=false`，更新与回滚不再把提示词改写成 CRLF；`.gitattributes` 固定 `prompts/` 与 `docs/prompt-pack/texts/` 使用 LF。
- **CI 跨平台校验**：生成器与一致性检查统一把 CRLF 归一为 LF，Windows 上的 `bun test` 与提示词包检查恢复全绿。

## v1.4.0 - 2026-12-08

提示词包独立分发与 OpenCode 2.4.5 对齐版本（Verified on OpenCode v2.4.5）：

- **提示词脱离二进制发布**：系统提示词收敛为 `prompts/` 规范包（kernel、9 个角色、6 个技能、system/tools 模板、Ralph 模板），由 `Project.Projects` 经 git subtree 维护；`prompts-vX.Y.Z` tag 即发布，`ultracode prompts update|rollback|status|diff|export` 在本地一键升级，不再需要升级整个二进制。
- **覆盖层与离线兜底**：`~/.config/opencode/ultracode/overrides/` 文件级覆盖优先于规范包；规范包缺失或克隆失败时使用二进制内嵌副本，内核物化到 `ultracode/kernel/AGENTS.md` 并继续作为全局 instructions。
- **安全更新**：稀疏浅克隆、tag 版本排序、祖先校验拒绝非向前更新、`minRuntime` 与必需工具检查、失败保持旧状态；回滚先校验再切换。
- **三个入口**：`/ultracode-prompts`、TUI 命令面板、GUI 设置页均提供检查、升级、回滚；RPC 新增 `promptsStatus|Update|Rollback|Diff`。
- **安装依赖**：`install.sh` / `install.ps1` 预检 git 2.34+，缺失时按平台自动安装并复检；上游 superpowers 与 Ralph 改为固定 commit 的 git 拉取，删除 tarball 下载与 sha256 校验代码。
- **OpenCode `v2.4.5` 对齐**：运行时验证基线、`@opencode/plugin@2.4.5`、GUI 构建与真实宿主金丝雀全部通过；2.4.4 的 `session.http` 与 2.4.5 的 MCP 韧性、Code Mode 目录变化未触及 UltraCode 使用的插件契约。

## v1.3.0 - 2026-12-02

默认工作流规范化与 OpenCode 上游对齐版本（Verified on OpenCode v2.4.3）：

- **Project.Projects 默认内置接入**：将 `.agents/AGENTS.md`、`SKILL.md` 与 4 个 playbooks 内嵌至独立二进制，安装为 OpenCode 全局指令及 `project-constitution` skill；`UltraBuild` 默认遵循项目规则，并仅在用户要求时接入、体检或升级具体项目规范。
- **OpenCode `v2.4.3` 对齐**：更新运行时验证基线、`@opencode/plugin@2.4.3`、GUI 构建与上游探针；SDK 导出面无破坏性变化。
- **安装与卸载闭环**：新增规范文件和全局指令的清单管理、本地修改保护、幂等同步与精确卸载测试。
- **网站同步稳定性**：内容与安装脚本同步改用直接读写，避免部分文件系统环境下 `copyFile` 的覆盖权限错误。

## v1.2.0 - 2026-11-24

统一 Goal Engine 2.0、原生重叠特性可逆接管与多档模型偏好引导版本（Built with UltraCode / Verified on OpenCode v2.4.1）：

- **统一 Goal Engine 2.0 与原生重叠可逆接管**：在受管配置与运行期统一接管 `/goal`（`<objective>`、`--auto`、`pause`、`resume`、`clear`、`status`）、`/review`（强制派遣独立 `ultracode/reviewer` 与 `ultracode/visual-evaluator` 子代理而非同上下文自评）及原生 `build`/`plan` 主角色隐藏（可逆停用 `-opencode.goal`、`-opencode.plan` 并注册静默 `OpencodeGoalRpc` 空桩，消除原生桌面 Goal 胶囊重叠与 `rpc.unavailable` 重试风暴，卸载时完整还原）。
- **零 Token 工作区确定性证据门禁与压缩后目标锚定**：新增 `goal-gate.js` 与 `ultracode_task_graph` 工具，程序化校验 `.opencode/ultracode/FEATURE_LIST.json`（前置依赖、并行 `ownedFiles` 冲突检测及真实 `executedCommand` + `evidenceSummary` 证据）、`.opencode/ultracode/QA_REPORT.md` 与 `.ralph/ralph-tasks.md`，防止模型自评过早报完成；支持 `question` 提问卡挂起感知、最多 60 轮续跑、3 次无进展熔断转 `paused`、重启安全保留已暂停目标，以及对 Prompt Cache 友好的 `<ultracode_goal_anchor>` 压缩后目标重注；OpenCode Desktop `UltraCode` 胶囊与 TUI 同步支持 6 国语言一键暂停、继续与清除控制。
- **`UltraPlan` ↔ `Ralph` 契约闭环与多档模型偏好引导**：解锁 `UltraPlan` 写入 `.opencode/ultracode/**` 与 `.ralph/**` 规划与验收工件权限，100% 保留 `UltraBuild` 联网社区调研与前置多选提问卡指令；升级 `ultracode ralph run` 默认 50 轮迭代、`--max-iterations` 去重、`--worktree <name>` 自动创建/复用关联工作树与 `--init` 脚手架；新增 `ultracode setup-models` 与 `/setup-models`（及首次根会话一次性非阻塞提示），在不改动 `agents/*.md` 哈希的前提下按已配置模型池向 `opencode.jsonc` 写入可选的分角色模型偏好。

## v1.1.1 - 2026-11-24

上游基线对齐与多触点会话运行时稳定性补丁版本（Verified on OpenCode v2.4.1）：

- **OpenCode `v2.4.1` 与 Ralph `7559f26` 上游对齐**：将 `packages/config/upstream-baseline.json` 与 `packages/plugin-gui` 升级至 OpenCode `v2.4.1`（`@opencode/plugin@2.4.1`）及 `Th0rgal/open-ralph-wiggum` 最新主线提交 `7559f267b227d74d82776048697615536c2a6b2a`（支持可选 `--task-min-iterations` 等改进，完全兼容 `--agent opencode`），并通过实机隔离金丝雀校验。
- **`ultracode-conversation` 与 Desktop GUI 稳定性加固**：加固 `OpencodeGoalRpc` 事件监听与官方 `/goal` 避让逻辑、修复重复里程碑停滞状态保留，并修正 OpenCode Desktop 路由下的会话上下文识别。
- **跨平台测试修复**：修复 Windows `cmd.exe` 下重定向解析引发的测试稳定性问题。

## v1.1.0 - 2026-11-24

面向 OpenCode `v2.4.0+` 的全面对齐、持久化里程碑加固与上游看护体系版本（Built with UltraCode v1.0.0 / Verified on OpenCode v2.4.0）：

- **OpenCode `v2.4.0+` 全面对齐与异步插件就绪重试**：新增单一声明式上游基线 `packages/config/upstream-baseline.json`；`packages/plugin-gui` 升级至 `@opencode/plugin@2.4.0`；移除 `opencode.ts` 中针对 `minor > 3` 的误导性静态警告，改为基于 V2 契约底线（`>= 2.3.2` 且 `< 3.0.0`）加运行期实机契约校验；`components.ts` 针对 OpenCode `v2.4+` 后台异步加载插件机制新增有界轮询重试，消除冷启动去重竞态。
- **持久化 `ultracode_checkpoint`、官方 `/goal` 共存与桌面胶囊清除控制**：会话里程碑升级为 `ctx.storage` 持久化存储，新增进程启动围栏（`BOOT_ID` fencing）、单轮用户授权最多 25 次自动续跑与连续 3 次重复里程碑停滞熔断保护，并在检测到同一会话激活官方 `opencode.goal`（`/goal`）时自动让出续跑控制权；`UltraCodeRpc` 新增 `clearCheckpoint` 与活动里程碑映射，OpenCode Desktop 输入框上方的 `UltraCode` 胶囊在会话存在待执行里程碑时动态展示第 3 行摘要与一键清除按钮（完整覆盖联合国 6 种官方语言）。
- **零路径硬编码上游看护体系（Upstream Stewardship）**：新增 `.opencode/skills/upstream-stewardship/` 方法论技能与五维完整性门控量表，配套零 Token 确定性上游探针与隔离实机金丝雀脚本 `scripts/check-upstreams.ts`（`--verify-live`）及 `.github/workflows/upstream-canary.yml` 每日巡检工作流，通过单一去重 GitHub Issue 自动跟踪上游变更与兼容性状态（零代码写入权限、零模型调用）。

## v1.0.0 - 2026-11-23

首个正式版（Built with UltraCode v0.3.0）：

- **正式版 v1.0.0 与仓库架构收敛**：核心运行时包统一收敛至 `packages/`（`packages/installer`、`packages/plugin-gui`、`packages/config`），安装脚本归入 `scripts/`，设计规范与历史记录归入 `docs/`，根目录结构清晰直观。
- **联合国 6 大官方语言全面覆盖**：仓库根目录提供英（`README.md`）、中（`README_ZH.md`）、阿（`README_AR.md`）、法（`README_FR.md`）、俄（`README_RU.md`）、西（`README_ES.md`）6 语文档；生产官网 `https://ultracode.plutokeating.beer` 切换默认根路径 `/` 为国际通用英文，并完整覆盖 `/zh/`、`/ar/`（原生 RTL 右向排版）、`/fr/`、`/ru/`、`/es/` 首页与全部上手文档。
- **全套 SEO / AEO / GEO 搜索与生成式引擎优化**：补齐自引用 `canonical`、6 语言双向 `hreflang` + `x-default`、OpenGraph / Twitter 分享大图卡片、Schema.org `JSON-LD` 结构化实体图谱（`SoftwareApplication` / `WebSite` / `Organization` / `TechArticle` / `BreadcrumbList` / `FAQPage`）、放行主流 AI 检索爬虫的 `robots.txt`，以及构建期自动同步生成的 `/llms.txt` 与 `/llms-full.txt`。

## v0.3.0 - 2026-11-23

统一为单一命令 `ultracode` 的全平台、全触点版本：

- **单一命令与零前置安装**：全面统一为 `ultracode`（移除旧短命令与历史迁移包袱），完整透传所有 `opencode` 参数与子命令；`install.sh`、`install.ps1` 与 `ultracode upgrade` 自动检测并安装/更新官方 OpenCode V2，采用极简进度与就绪输出。
- **Windows 原生一等公民**：新增 `windows-x64` 与 `windows-arm64` 原生独立编译二进制、PowerShell 一键安装脚本 `install.ps1`、Windows 原生路径/无锁替换，以及跨平台 TypeScript 原生 `ultracode ralph run`。
- **OpenCode 全触点插件与桌面启动器**：`ultracode-conversation` 升级为 Server RPC（及面向 Web/Mobile 的零模型调用 `/approvals`、`/direction` 开关命令）+ TUI + OpenCode Desktop GUI（`./gui-experimental`，提供输入框上方 `UltraCode` 胶囊开关与独立 `Settings → UltraCode` 页面）一体化插件包，多端状态实时同步；新增 `ultracode desktop` 启动或下载官方桌面客户端。

## v0.2.2

主角色定名为 UltraBuild（默认执行与协调）和 UltraPlan（规划）。升级会迁移未修改的托管旧角色与对应的默认选择。

## v0.2.1

修复已有插件、MCP、权限及托管文件的身份与所有权冲突。安装验收读取宿主活动状态；升级后由新二进制执行同步。

## v0.2.0

普通对话支持模型自主安排里程碑、后台子任务和独立评审。TUI 提供独立的权限审批与方向询问开关。稳定包在一个 Linux runner 交叉编译四个平台并生成 SHA-256。

## v0.1.0 - 2026-11-22

First stable release.

- [Add fresh-context Ralph long-run workflow](https://github.com/PlutoKeating/Project.UltraCode/commit/0fe3bb84540c1666eaf8c090c2b746cfdc6eeae1)
- [Add native Gemini role orchestration for OpenCode](https://github.com/PlutoKeating/Project.UltraCode/commit/a5c42013e5392d201a9824d7c4a31651eada735f)
- [Add provider-neutral standalone installer and release pipeline](https://github.com/PlutoKeating/Project.UltraCode/commit/2a657a1b93526ca17d558e7d42b03f62fb45a127)
- [Complete independent visual QA and delivery validation](https://github.com/PlutoKeating/Project.UltraCode/commit/9954cb9fbdedcb1193b6195d76441890a793b68a)
- [Integrate Superpowers engineering discipline](https://github.com/PlutoKeating/Project.UltraCode/commit/3adfd1fdeff8fc777bc7960c61f16eb4c424cf36)
