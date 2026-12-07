# 提示词包：撰写完成的文本与落位说明

本目录是 UltraCode 提示词包的最终文本。目标是：实施阶段只做机械搬运，不再撰写或修改任何提示词。

## 目录

| 路径 | 内容 |
|---|---|
| `INVENTORY.md` | 全部提示词的现状、去向、动作与理由，共 57 项 |
| `texts/` | 最终文本，目录结构即规范包在 `prompts/` 下的结构，49 个文件 |
| `texts/PACK.json` | 包的版本、运行时要求、占位符说明、可选条款开关 |
| `../superpowers/specs/2026-12-08-prompt-pack-git-distribution-design.md` | 分发与更新的设计文档 |

## 冻结规则

1. `texts/` 中的文件是最终版本。实施阶段只能把它们原样复制到 `prompts/`，并替换占位符（占位符的替换由运行时完成，复制时不替换）。
2. 任何文本修改都要回到本目录，并经过用户确认。不允许在实施过程中直接改 `prompts/` 里的提示词。
3. 新增提示词必须先在 `INVENTORY.md` 登记，再写入 `texts/`。
4. 「搬运」类文件的 diff 必须为空，或只包含 `INVENTORY.md` 登记过的改动（路径、frontmatter、占位符）。
5. 「改写」类文件的 diff 以本目录为准。

## 可选条款（默认关闭）

`texts/optional/context-budget.md` 是长会话预算条款，尚未获批。获批时只把 `PACK.json` 的 `optional.context-budget` 改为 `true`，不需要改文字。

## 假设（需要确认）

- `minRuntime` 设为 `1.4.0`。运行时需要读取规范包中的系统模板，因此需要新版本。具体版本号待发版时确认。
- 角色正文的生效时机待实施时验证。内核（`instructions`）预计下一条消息生效；角色正文预计新会话生效。
- 内置 `explore`、`general` 的覆盖依据是 OpenCode 文档的「同 ID 覆盖内置 agent」规则。

## 仓库根 AGENTS.md 的两处替换

仓库根的 `AGENTS.md` 面向开发 UltraCode 的 agent，不属于运行时包。只替换以下两处，其余内容不动。

第一行，替换前：

```text
> 全局规范见 `.agents/AGENTS.md`。开工前先读它，再读本文件。
```

替换后：

```text
> 全局规范是 `prompts/kernel/AGENTS.md`，由 UltraCode 发布。开工前先读它，再读本文件。
```

目录表里的 `.agents/` 行，替换前：

```text
| `.agents/` | 全局协作规范与 playbooks | 长期 |
```

替换后：

```text
| `prompts/` | UltraCode 提示词包（git subtree，来自 Project.Projects） | 长期 |
```

## 校验（实施前后都要做）

```bash
# 占位符都有说明
grep -rhoE '\{\{[A-Za-z_]+\}\}' texts | sort -u

# 每个文本文件都在清单中登记
find texts -type f | sed 's#^texts/##' | sort > /tmp/opencode/texts-files.txt
grep -oE 'texts/[^`|]*' INVENTORY.md | sed 's#^texts/##' | sort -u > /tmp/opencode/inventory-files.txt
diff <(grep -v '^$' /tmp/opencode/texts-files.txt) <(grep -v '^$' /tmp/opencode/inventory-files.txt) || true
```

清单与文件的差异需要逐条解释。

## 修订记录

### 修订 1（2026-12-08）：激发推理与野心

依据：用户检查全部提示词后提出。目标是在第一性原理下，让模型充分推理，并对即将开展的工作保持富有野心、清醒、热忱的姿态。

改动范围仅限以下文件，其余文本不变：

| 文件 | 改动 | 理由 |
|---|---|---|
| `texts/kernel/AGENTS.md` | 新增 §0.1「思考方式与野心」，含定调语「让我们从第一性原理出发，先想清楚本质，再瞄准最有野心、又能被证据证明的结果，然后全力推进」 | 内核每次都加载，作用面最大；把推理方法与野心标准固定下来 |
| `texts/roles/UltraBuild.md` | 新增「Reasoning posture」一节，三问拆解与「先推理、后交付结论」的约束 | 编排角色决定全局方向，需要最强的推理姿态 |
| `texts/roles/UltraPlan.md` | 第一段后新增一段第一性原理与可测验收标准 | 计划质量取决于对本质与约束的拆解 |
| `texts/roles/ultracode/implementer.md` | 新增一段：先用一句话复述目标，再选择完整满足它的改动；范围限制做多少，不限制做得多好 | 避免实施者把「范围内」理解为「凑合」 |
| `texts/roles/ultracode/reviewer.md` | 新增一段：从改动必须保证什么出发；野心体现在要求证据，而不是堆砌意见 | 审查保持清醒与怀疑，不因野心放宽标准 |
| `texts/system/guidance.md` | 开头加入一句第一性原理与最有野心的可证明结果 | 每次请求都会注入，作为全局推理的底色 |
| `texts/system/goal-kickoff.md` | 新增一条：第一性原理，追求世界一流团队会交付的结果，用证据证明每项要求 | goal 启动时的定调 |

未改动：角色的权限、工具名、占位符、验收与证据要求、所有拆分与占位逻辑。

校验：修订后仍需通过本 README「校验」一节的全部检查。

### 修订 2（2026-12-08）：九条通用提示词

依据：用户从互联网收集的 9 条提示词，没有绑定具体场景，要求放到最合适的位置。放置原则：每次都用的进内核，角色专用的进对应角色，流程性的进按需 skill。

| 条 | 原文要点 | 落位 | 理由 |
|---|---|---|---|
| 1 | 从第一性原理出发，找到最本质原因，再进行修复 | 内核 §0.1（原句）；architect 的根因条款 | 修复类行为每次都适用，且与调试角色直接相关 |
| 2 | 信息模糊先提问对齐，再输出 3 版方案 | 内核 §4 | 这是决策动作，属于每次任务的通用规则；补了一句「确实只有一种合理方案时说明理由」，避免凑数 |
| 3 | 不默认问题定义正确，识别症状/原因、手段/目标 | 内核 §0.1；UltraBuild 的 Reasoning posture；UltraPlan | 发生在任务开始时，编排与规划角色都需要 |
| 4 | 推演二阶、三阶连锁影响 | 内核 §4；UltraBuild；architect；reviewer | 评估改动时使用，主会话与两类审查角色都需要 |
| 5 | 跨领域类比寻找更优解 | skill `design-research` §三 | 属于设计调研流程，按需加载即可，不值得常驻 |
| 6 | 反方校验，假设最优方案是错的 | 内核 §4（一句话）；skill `design-research` §五（完整步骤） | 常驻一句话保证会用；完整方法放在设计流程里 |
| 7 | 分析 Git 历史、PR、架构演变，识别可安全移除的包袱 | architect | 只读分析角色的职责，其他角色不需要 |
| 8 | 评估新接手工程师的认知成本，提出简化方案 | architect；reviewer | 架构评估与审查各需要一次，视角不同 |
| 9 | 不只统计现象，找共同根因，沉淀为规则/自动化/skill | 内核 §9（一句话）；新增 skill `retrospective` | 常驻的是姿态，完整复盘流程按需加载 |

新增文件：`texts/skills/retrospective/SKILL.md`。

新增条目：`INVENTORY.md` 的 P57。

未改动：权限、工具名、占位符、验收与证据要求、九条以外的文本。

### 修订 3（2026-12-08）：技术栈选型标准

依据：用户提供的一篇技术栈选择提示词。它只在新建项目或引入新技术栈时使用，因此完整文本放进按需加载的 `design-research`，内核只保留一行指引。

| 落位 | 内容 |
|---|---|
| `texts/skills/design-research/SKILL.md` §五「技术栈选型」 | 完整原文：第一性（性能、正确性、安全性、生态）与第二性（适合 AI 生成）；先明确产品全景、模块角色与运行环境；推荐 Rust / Go / Swift、Kotlin、TypeScript，默认不用跨平台 |
| `texts/kernel/AGENTS.md` §5 | 一行指引，保证新建项目时会想到先定技术栈 |
| `texts/skills/project-constitution/SKILL.md` C 节 | 起新项目时增加「选择技术栈」一步，引用上面两处 |
| `texts/roles/ultracode/architect.md` | 一行标准，供只读架构评估使用 |

未改动：推荐清单、第一性与第二性的顺序、默认不使用跨平台技术栈的表述。
