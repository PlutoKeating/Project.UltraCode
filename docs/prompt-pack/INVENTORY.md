# 提示词清单：现状、去向与理由

本表覆盖 UltraCode 运行时会送给模型的全部文本，以及与之直接相关的规范文件。每一行都回答三件事：现在在哪里、最终去哪里、为什么这样处理。

动作含义：

- **搬运**：内容不改，只换位置。
- **改路径**：内容不变，只替换路径或占位符。
- **改写**：内容按理由重写，文本已写入 `texts/`。
- **新增**：当前不存在，本次新写。
- **留在代码**：不进提示词包，理由写在表里。
- **外部**：不属于 UltraCode 的产品范围，不处理。

## A. 全局规范与项目规范

| 编号 | 现位置 | 类型 | 去向 | 动作 | 为什么 |
|---|---|---|---|---|---|
| P01 | `Project.Projects/AGENTS.md`（12268 B） | 全局规范正本 | `texts/kernel/AGENTS.md`（内核）+ 六个 skill | 改写（含修订 1 的 §0.1、修订 2 的九条、修订 3 的技术栈指引） | 原文约 5K 字，每步都付费。内核只保留每次都要的条款，目标约 3K 字。§5、§8、§11、§12 的细节移到 skill，内核留指针。章节号保持 §0–§14 不变，playbook 里的「`AGENTS.md` §5」引用仍然有效。 |
| P02 | `UltraCode/.agents/AGENTS.md`（11002 B，内嵌进二进制）与 `~/.config/opencode/.agents/AGENTS.md`（同版本） | 旧快照副本 | 删除 | 删除 | 同一规范有三个副本，会话里会加载两份且版本不同。唯一来源改为规范包，经 `instructions` 加载内核。 |
| P03 | `~/AGENTS.md`、`~/.agents`、`~/.config/opencode/AGENTS.md`（指向 Project.Projects） | 家目录入口 | 删除 | 删除 | 决定 4：UltraCode 是闭包产品，不依赖其他位置。外部工具的入口改由 `ultracode prompts export` 生成独立文件。 |
| P04 | `UltraCode/AGENTS.md`（仓库开发规范，9929 B） | 仓库开发者的项目卡 | 原文保留，改两处 | 改路径 | 它面向开发 UltraCode 本身的 agent，不是运行时产品提示词。只改两处：第一行与目录表里的 `.agents/` 行。替换内容见 `README.md` 的「仓库根 AGENTS.md 的两处替换」一节。其余内容属于仓库治理，不在本轮处理。 |
| P05 | `Project.Projects/templates/AGENTS.project.md` | 项目卡模板 | `texts/templates/AGENTS.project.md` | 改路径 | 第一行指针改为「由 UltraCode 加载，未加载时读 `.agents/AGENTS.md`」。避免项目里的副本与内核重复加载。 |
| P06 | `Project.Projects/SKILL.md`（project-constitution） | 项目接入技能 | `texts/skills/project-constitution/SKILL.md` | 改写（含修订 3 的技术栈步骤） | 旧版从 GitHub 克隆 Project.Projects，违反闭包原则。新版从本地规范包复制。项目里的 `.agents/` 不再复制 `SKILL.md`，因为它是 UltraCode 的技能，不是项目规范。 |
| P07 | `Project.Projects/playbooks/design-research.md` | 按需流程 | `texts/skills/design-research/SKILL.md` | 改路径（加 frontmatter；修订 2 补跨领域与反方校验；修订 3 加技术栈选型） | 正文不变。加 frontmatter 后可被 skill 工具按需加载，内核不再常驻其全文。 |
| P08 | `Project.Projects/playbooks/ui-review.md` | 按需流程 | `texts/skills/ui-review/SKILL.md` | 改路径（加 frontmatter） | 同上。 |
| P09 | `Project.Projects/playbooks/office.md` | 按需流程 | `texts/skills/office/SKILL.md` | 改路径（加 frontmatter） | 同上。 |
| P10 | `Project.Projects/playbooks/solo-vs-team.md` | 按需流程 | `texts/skills/solo-vs-team/SKILL.md` | 改路径（加 frontmatter） | 同上。 |
| P11 | `Project.Projects/docs/WORKFLOW.md` | 维护者文档 | `texts/docs/WORKFLOW.md` | 改写 | 旧版描述「会克隆正本」，已过时。新版描述规范包与 `.agents/` 副本的关系。 |
| P12 | `Project.Projects/docs/PROJECT_LAYOUT.md` | 目录规范 | `texts/docs/PROJECT_LAYOUT.md` | 搬运 | 它不是模型提示词，但与项目接入相关，随包一起归档。内容不改。 |
| P13 | `Project.Projects/reports/`、`research_notes/`、`docs/design/` | 研究与设计记录 | `prompts/archive/`（随 subtree 进入，运行时不读取） | 搬运（不加载） | 不加载进会话，只作为历史资料。subtree 会整体带入 `prompts/`，因此归档位于 `prompts/` 之下，并由运行时约定忽略。 |
| P14 | `Project.Projects/README.md`、`LICENSE`（Apache-2.0）、`NOTICE`、`assets/` | 仓库元数据 | `prompts/LICENSE`、`prompts/NOTICE`（随 subtree）；README、assets 随 subtree，运行时不读取 | 搬运 | 决定 7：合入文件保留 Apache-2.0 与署名。UltraCode 根 LICENSE 保持 MIT。Apache-2.0 只作用于 `prompts/` 之下的文件。 |
| P15 | `Project.Projects/CLAUDE.md`、`GEMINI.md`（软链） | 外部工具入口 | 删除 | 删除 | 决定 4。外部入口改由导出命令生成。 |

## B. 角色提示词（会话与子代理）

| 编号 | 现位置 | 类型 | 去向 | 动作 | 为什么 |
|---|---|---|---|---|---|
| P16 | `packages/config/opencode/agents/orchestrator.md`（安装为 `agents/UltraBuild.md`，3478 B） | 默认主 agent | `texts/roles/UltraBuild.md` | 改写（含修订 1 的推理姿态、修订 2 的九条中的 3/4） | 现有正文是英文，夹着一段旧的中文需求模板，还有两条重复的条款。改写后只保留编排规则，全局规则靠内核。与内核重复的文字全部删除，主 agent 每一步都不再重复付费。 |
| P17 | `packages/config/opencode/agents/planner.md`（安装为 `agents/UltraPlan.md`，1897 B） | 规划 agent | `texts/roles/UltraPlan.md` | 小改（修订 1、2） | 正文已经合理，且限定了写入范围，不改。 |
| P18 | `agents/architect.md`（安装为 `agents/ultracode/architect.md`，965 B） | 子代理 | `texts/roles/ultracode/architect.md` | 小改（修订 2 的九条中的 1/4/7/8；修订 3 加技术栈标准） | 只读分析角色，正文已合理。 |
| P19 | `agents/implementer.md`（1053 B） | 子代理 | `texts/roles/ultracode/implementer.md` | 小改（修订 1） | 正文已合理。派遣时的五段 brief 写在 UltraBuild 中，实施者的验收规则在此。 |
| P20 | `agents/librarian.md`（719 B） | 子代理 | `texts/roles/ultracode/librarian.md` | 搬运 | 正文已合理，要求出处与日期。 |
| P21 | `agents/reviewer.md`（1091 B） | 子代理 | `texts/roles/ultracode/reviewer.md` | 小改（修订 1、2 的九条中的 4/8） | 正文已合理，独立审查的立场不改。 |
| P22 | `agents/visual-evaluator.md`（2005 B） | 子代理 | `texts/roles/ultracode/visual-evaluator.md` | 改路径 | 唯一改动：UI_RUBRIC 的绝对路径改为 `{{OPENCODE_CONFIG_DIR}}`，安装时替换。`ultracode_playwright_*` 字面量保持不变，仍由现有代码替换。 |
| P23 | 内置 `explore`（OpenCode 默认提示） | 子代理 | `texts/roles/explore.md` | 新增（覆盖） | 决定 8。同 ID 覆盖内置 agent，子代理行为统一。权限写清只读。 |
| P24 | 内置 `general`（OpenCode 默认提示） | 子代理 | `texts/roles/general.md` | 新增（覆盖） | 决定 8。禁止再派生子代理，与内置行为一致，但正文明确了输出结构。 |

## C. 运行时字符串（插件与命令）

| 编号 | 现位置 | 类型 | 去向 | 动作 | 为什么 |
|---|---|---|---|---|---|
| P25 | `conversation/server.js` 第 59 行 `guidance` 常量 | 每次请求的系统指引 | `texts/system/guidance.md` | 小改（修订 1） | 现有文本已经是英文并被测试依赖。外移后，插件每次请求读取文件（按 mtime 缓存），更新规范包即可生效，不需要改代码。 |
| P26 | `server.js` 884–885 行（方向模式的系统指引后缀） | 系统指引 | `texts/system/direction-system-manual.md`、`texts/system/direction-system-auto.md` | 搬运 | 拆成两个文件，只按方向模式选其一。 |
| P27 | `server.js` 462–466 行（方向模式指令，goal 启动） | goal 指令 | `texts/system/direction-goal-manual.md`、`texts/system/direction-goal-auto.md` | 搬运 | 与 P26 对应，服务 goal 启动。 |
| P28 | `server.js` 891 行 `<system-update>` | 切换 agent 时的通知 | `texts/system/system-update-agent-switch.md` | 改路径（占位符） | 把 agent 名改为 `{{CURRENT_AGENT}}`，运行时填充。 |
| P29 | `server.js` 919 行 `<ultracode_onboarding_hint>` | 首次模型路由提示 | `texts/system/onboarding-hint.md` | 改路径（占位符） | 模型档位改为 `{{DEEP}}` 等占位符。 |
| P30 | `conversation/goal-gate.js` 436–447 行 `buildGoalAnchor` | goal 锚点 | `texts/system/goal-anchor.md` | 改路径（占位符） | 目标文本改为 `{{OBJECTIVE}}`。 |
| P31 | `server.js` 462–478 行（goal kickoff） | goal 启动消息 | `texts/system/goal-kickoff.md` | 改路径（占位符）+ 小改（修订 1） | 轮数与方向指令改为占位符。文字与原文一致。 |
| P32 | `server.js` 1000–1010 行（里程碑续跑，有 explicit 与 implicit 两种） | goal 续跑 | `texts/system/goal-milestone-explicit.md`、`texts/system/goal-milestone-implicit.md` | 改路径（占位符） | 两种分支拆成两个文件。 |
| P33 | `server.js` 1040–1050 行（完成门阻塞） | goal 续跑 | `texts/system/goal-gate-blocked.md` | 改路径（占位符） | 阻塞列表改为 `{{BLOCKERS}}`。 |
| P34 | `server.js` 1073 行（澄清后继续） | goal 续跑 | `texts/system/goal-clarification-answered.md` | 改路径（占位符） | 目标改为 `{{OBJECTIVE}}`。 |
| P35 | `server.js` 480–489 行（`/review` 命令模板） | 斜杠命令模板 | `texts/system/cmd-review.md` | 改路径（占位符） | 审查范围改为 `{{TARGET}}`。 |
| P36 | `server.js` 555–568 行（`/setup-models` 交互模板） | 斜杠命令模板 | `texts/system/cmd-setup-models.md` | 改路径（占位符） | 配置文件与映射行改为占位符。 |
| P37 | `server.js` 中 `/setup-models` 无配对时的一行 | 模板回退文本 | `texts/system/cmd-setup-models-no-pairing.md` | 搬运 | 从代码里的字符串移出，与其他模板统一管理。 |
| P38 | `ultracode/prompt.md`（Ralph 迭代模板，2588 B，源 `ralph/prompt.md`） | 长任务迭代 | `texts/system/ralph-iteration.md` | 搬运 | 占位符沿用现有小写名（`{{iteration}}` 等），不改名，避免破坏 Ralph 的解析。 |
| P39 | `server.js` 中 `ultracode_model` 工具描述 | 工具描述 | `texts/tools/ultracode_model.md` | 搬运 | 工具描述是模型可见的指令，统一由规范包管理。 |
| P40 | `server.js` 中 `ultracode_checkpoint` 工具描述 | 工具描述 | `texts/tools/ultracode_checkpoint.md` | 搬运 | 同上。 |
| P41 | `server.js` 中 `ultracode_task_graph` 工具描述 | 工具描述 | `texts/tools/ultracode_task_graph.md` | 搬运 | 同上。 |
| P42 | `server.js` 395–413 行的 goal 状态摘要（`UltraCode Goal [status] ...`） | 动态状态 | 留在代码 | 留在代码 | 这是运行时数据拼接，不是可编辑的指令。 |
| P43 | `goal-gate.js` 与 `server.js` 中的工具返回与错误信息（如「Cannot verify feature…」） | 工具结果 | 留在代码 | 留在代码 | 它们是校验逻辑的结果，与代码路径一一对应，测试依赖精确文本。改它们需要改测试，不属于提示词更新。 |
| P44 | `server.js` 1057 行（完成门续跑的提示） | 动态拼接 | 留在代码 | 留在代码 | 与 P33 结构相同，已在 P33 中外移，这里只是调用处。 |

## D. 模板与运行时文件

| 编号 | 现位置 | 类型 | 去向 | 动作 | 为什么 |
|---|---|---|---|---|---|
| P45 | `ralph/templates/PROGRESS.md` | 进度模板 | `texts/templates/PROGRESS.md` | 搬运 | 正文已合理。 |
| P46 | `ralph/templates/HANDOFF.md` | 交接模板 | `texts/templates/HANDOFF.md` | 搬运 | 同上。 |
| P47 | `ralph/templates/SPRINT_CONTRACT.md` | 冲刺合同模板 | `texts/templates/SPRINT_CONTRACT.md` | 搬运 | 同上。 |
| P48 | `ralph/templates/QA_REPORT.md` | QA 报告模板 | `texts/templates/QA_REPORT.md` | 搬运 | 同上。 |
| P49 | `ralph/templates/UI_RUBRIC.md` | UI 评分标准 | `texts/templates/UI_RUBRIC.md` | 搬运 | 同上。 |
| P50 | `ralph/templates/FEATURE_LIST.json`、`gitignore`、`qa.gitignore` | 非提示词文件 | `texts/templates/FEATURE_LIST.json`、`texts/templates/gitignore`、`texts/templates/qa.gitignore` | 搬运 | 不含模型指令，随包搬运以保持包完整。 |
| P51 | 无 | 可选条款：长会话预算 | `texts/optional/context-budget.md` | 新增（默认关闭） | 决定 10「压缩阈值暂不改」。条款文本已写好，但未获批准，在 `PACK.json` 中为 `false`。获批时只改一个布尔值，不需要再写文字。 |
| P56 | 无 | 包描述 | `texts/PACK.json` | 新增 | 记录版本、运行时要求、必需工具、占位符说明与可选条款开关。 |
| P57 | 无 | 复盘流程 | `texts/skills/retrospective/SKILL.md` | 新增（修订 2） | 第 9 条的流程载体。按需加载，不常驻。 |

## E. 不属于本次范围

| 编号 | 现位置 | 去向 | 理由 |
|---|---|---|---|
| P52 | `gleanit` 插件（`~/.config/opencode/plugins/gleanit`）注入的「神谷薰」人格与记忆 | 外部，由 GleanIt 侧修复 | 决定 5。UltraCode 的配置面不依赖它。 |
| P53 | `superpowers` 上游技能（约 15 个） | 上游，决定 9 之后改为 git 固定 commit 拉取 | 上游内容不改写，只改获取方式。 |
| P54 | `impeccable`、`powerpresent`、`vercel-react-native-skills`（用户目录） | 外部 | 用户自己的技能，与 UltraCode 无关。 |
| P55 | 界面 i18n 字符串（如 `settings.permissions`） | 留在代码 | 界面标签，不是模型指令。 |

## 与本表对应的检查

- 每个进入 `texts/` 的文件都必须出现在上表中。
- `texts/` 中出现的占位符必须在 `PACK.json` 的 `placeholders` 中有说明。
- 搬运项的 diff 必须为空，或仅限表中列出的路径与 frontmatter 改动。

## 实施状态（2026-12-08）

| 范围 | 状态 |
|---|---|
| P01、P02、P04–P14、P16–P51、P56、P57 | 已完成。P02 的 `.agents` 快照与旧 `agents/`、`ralph/` 文本已从 UltraCode 删除；P13 归档随 subtree 位于 `prompts/archive/` |
| P03 家目录入口 | 代码侧已完成（安装器不再创建家目录入口）；删除 `~/AGENTS.md`、`~/.agents`、`~/.config/opencode/AGENTS.md` 需要用户授权 |
| P15 外部软链 | `feat/layout` 中已删除 `Project.Projects` 的 `CLAUDE.md`、`GEMINI.md` 软链；主工作区仍保留，待合并 |
| P52–P55 | 不属于本次范围 |
