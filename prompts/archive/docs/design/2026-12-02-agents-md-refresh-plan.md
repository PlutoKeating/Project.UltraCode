# 规范正本重整与 playbook 扩充 实施计划

> **For agentic workers:** 按任务顺序执行，步骤用 `- [ ]` 勾选。本计划的执行方式是主会话原生执行，最后派一个独立 reviewer 检查全分支。

**Goal:** 公开仓库成为唯一规范正本，常驻规范收敛到约 150 行，补齐界面、办公、单人与协作三份 playbook，修正已知不一致。

**Architecture:** 常驻文件 `AGENTS.md` 只放每轮都需要的判据和动作，细则放 `playbooks/`。本机 `~/.agents/AGENTS.md` 改为软链到公开仓库的 `AGENTS.md`，不再保存副本。

**Tech Stack:** Markdown、git。没有代码、没有脚本。验证靠路径检查、字数统计、关键词搜索和 `readlink`。

**Spec:** `docs/design/2026-12-02-agents-md-refresh-design.md`

## Global Constraints

- 常驻 `AGENTS.md` 约 150 行，字节数不超过 16 KB。
- 不出现「宪章」「至少三个」与「四类」并存。
- 个人内容（个人产品系列与办公平台的具体条目、办公偏好）不进入公开仓库。
- 不写入 `Co-authored-by` 或任何 agent 署名。
- 不 push。

## Review Focus

1. 本机 `~/.agents/AGENTS.md` 软链断裂，Codex、Claude Code、OpenCode、Gemini 读不到规范。验证：`readlink -f` 与 `test -f`。
2. 文档中的 playbook 路径写错，agent 读不到。验证：正则抽取路径后逐个 `test -e`。
3. 常驻文件超过 Codex 32 KiB 预算的一半。验证：`wc -c`。
4. 规范里残留「宪章」旧名字或两个数字并存。验证：`grep`。
5. 个人信息泄漏进公开仓库。验证：`grep -n "个人产品系列旧名\|办公平台旧名"` 结果为空。

---

### Task 1: 重写常驻规范 `AGENTS.md`

**Files:**
- Modify: `AGENTS.md`（整体重写，目标约 150 行）

**Interfaces:**
- Produces: 常驻规范的章节编号 §1–§13 与索引 §14。Task 5 的 README 与 Task 6 的验证都引用这些编号。
- 引用的 playbook 路径（Task 2 创建）：`playbooks/design-research.md`、`playbooks/ui-review.md`、`playbooks/office.md`、`playbooks/solo-vs-team.md`。

- [ ] **Step 1: 按设计文档的「常驻规范每节的判据」写入新 `AGENTS.md`**

  标题与开头：

  ```markdown
  # AGENTS.md — 全局协作规范

  本文件是规范正本。项目里它位于 `.agents/AGENTS.md`，项目根 `AGENTS.md` 是项目卡，第一行指向这里。接入、升级、多仓库协作见 `docs/WORKFLOW.md`。

  **优先级**：对话中用户的明确指令 > 仓库内的 `AGENTS.md`（项目卡） > 本文件 > skill 的默认流程 > 模型默认习惯。
  **分工**：本文件只写跨项目不变量；仓库事实（命令、部署、谁能授权）写进仓库的 `AGENTS.md`；个人偏好由用户的记忆通道承载。
  ```

  各节要点（每节写完后检查：有触发条件、有动作、有可检查的证据）：

  - §1 开工三问：模式（改代码 / 文档与办公件 / 调研分析 / 运维排障）、交付（文件 / 提交 / 回答）、阻塞（凭据、授权、两次点击的 GUI）。答不出来先问清楚。
  - §2 解耦：每个仓库只描述自己；共用逻辑抽成独立包并声明版本；同一产品系列的依赖方向写进相关仓库的 `AGENTS.md`；拿不准问一句「同一个产品，还是两件事」。
  - §3 事实以代码为准：先读仓库 `AGENTS.md`，再读代码；冲突时先说明，再做最小改动。
  - §4 决策与范围：
    - 边界清楚的直接做，末尾一行写假设。
    - 真分叉（代价相当、影响外部契约、不可回退）一次问完，用多选题卡，推荐项放第一位并标「（推荐）」。
    - 只改任务需要的文件；顺手发现的问题记下，不顺手改。
    - 每个兜底分支、降级路径、类型强转，都要能指向一条真实可达的失败路径；指不出就删。
    - 只有新行为没有覆盖路径时才加测试。改动后跑与改动相关的最小验证。全量测试放在合并前，或用户要求时。
  - §5 新设计、新模块、新依赖（触发条件：三者任一）：
    - 先写三行：服务谁、解决什么、典型用例。写不出来回到对话里问清楚。
    - 搜生态，至少三类不同来源：GitHub 同类实现、开源社区与标准、开发者博客或论坛、官方文档或教程。
    - 产出对照表，放进交付说明：

      | 方案 | 出处 | 代价 | 适配我们的点 | 不选的理由 |
      |---|---|---|---|---|

    - 搜不到合适的才自研，并列出搜过什么、与已有实现的差别。
    - 细则见 `playbooks/design-research.md`。
    - 动手前把仍不确定的全部问题一次问完，多选题卡，每题带建议。
  - §6 完成定义：
    - 按模式给出完成标准（表格：改代码 / 文档与办公件 / 调研分析 / 运维排障）。
    - 验证预算表：

      | 改动类型 | 最小验证 |
      |---|---|
      | 文档、Markdown | 通读一遍；路径与链接存在 |
      | 配置、脚本 | 执行一次入口命令，看退出码与输出 |
      | 纯函数、逻辑 | 相关单测 |
      | 面向用户的界面 | 启动、截图，对照参照，见 `playbooks/ui-review.md` |
      | 跨模块或数据迁移 | 相关单测、一条集成路径、独立 review |

    - 独立 review 门槛：跨模块，或涉及鉴权、数据、对外接口、迁移。
    - 时间：不报工期，不说「需要几天」「大概一小时」一类的话。报工作量：改哪几个文件、跑哪些验证、要不要新依赖。
    - 用户说时间紧：交实现，验收交给人眼看，不补测试、不跑全量；交付前把路径、说明、可运行状态铺好。
  - §7 人机并行与子代理：
    - 先分：不依赖人的立刻做；卡在人的第一条消息就发出去。卡在人的只有三类：凭据与密钥、外部授权、两次点击的 GUI。
    - 派遣判据表（列：耦合度、上下文量、能否独立验收、并行收益；行：主会话做、子代理做、串行、并行）。
    - brief 模板保留原有五段：任务、背景、边界、验收、输出。
    - 一个子代理一个任务；同一份文件不并行改；brief 里不写「尽量」「酌情」「如果合适」。
    - 收回来先看验证结果，再看结论。没有证据的，按未完成处理。
    - 长任务：状态与交接文件用项目已有约定；没有则用 `.ralph/`，可提交。文件里记录证据与下一步动作。
  - §8 面向用户的界面：
    - 目标简单、架构简单、设计简单、实现简单。冲突时砍需求，不加层。
    - 砍掉标语、解释性小字、次要标签。删完还看得懂才算过。
    - 每个决定写一行：对用户、对开发者、对 agent 的影响。
    - 先跑起来看真实渲染，再对照项目卡里的参照产品。
    - 细则见 `playbooks/ui-review.md`。
  - §9 行为约束：
    - 立即决定，依据是仓库现有约定。
    - 不加防御代码：宽泛 try/catch、静默兜底、不可达检查、多余类型转换。
    - 交付物不留放弃的方案、调试过程或「为什么不需要」的解释。
    - 不确定时给验证命令、代码路径或测试，不给抽象声明。
  - §10 文风：
    - 正向规则：直接陈述做了什么、证据在哪、还剩什么。每句话带具体名词、数字或命令。
    - 禁用短表（6 条）：底线是、深入探讨、值得注意的是、真正地、简而言之、问题？答案。
    - 不用「这不是 X，而是 Y」「X——而非 Y」的对比框架。
  - §11 Git：
    - 只在 git 仓库内适用；没有 git 的目录，交付物就是文件本身。
    - 一个逻辑变更一个提交，提交信息写清意图。
    - 收尾 `git status` 干净，或逐条解释剩下的文件。
    - 不提交 `.env`、构建产物、依赖目录、缓存、本地数据库。
    - 提交只署本人账号；不把 agent 写进 co-author 或任何署名位置。
    - push：feature 分支可直接推；`main`、`staging`、`production` 需要当下明确授权；`--force`、`--force-with-lease` 需要二次确认。
    - 分支拓扑、部署后果、谁能授权写进仓库的 `AGENTS.md`。单人与协作细则见 `playbooks/solo-vs-team.md`。
  - §12 办公与文档：
    - 在线协作平台（文档、表格、邮件、审批、日历）：动手前确认工作区、身份和权限；批量写入前先试一条。
    - 办公三件套的公式和数字要能手算核对。
    - 调研结论带出处，区分原文与转述。
    - 数据处理脚本放 `tmp/`，一次性用完不进仓库；中间产物与结论分开存放。
    - 办公交付物落盘，给绝对路径；数据必须有来源，推导步骤能重跑。
    - 细则见 `playbooks/office.md`。
  - §13 汇报：三句话——做了什么、证据在哪、还剩什么。列出文件、验证结果、无法执行的检查及原因。
  - §14 索引：列出 `playbooks/` 四份文件和 `docs/` 两份文件，各一行说明。

- [ ] **Step 2: 检查行数与字节数**

  Run: `wc -l -c AGENTS.md`
  Expected: 行数约 150（允许 135–165），字节数 ≤ 16384

- [ ] **Step 3: 检查禁用词与旧名字**

  Run: `grep -n "宪章\|至少三个\|底线是\|深入探讨\|值得注意的是\|真正地\|简而言之\|问题？答案" AGENTS.md`
  Expected: 仅在「禁用短表」一行中出现（最多 6 个词，同一行）

- [ ] **Step 4: Commit**

  ```bash
  git add AGENTS.md
  git commit -m "重写常驻规范：补齐验证预算、派遣判据与模式分派，去掉过期措辞"
  ```

---

### Task 2: 新增三份 playbook，修正 `design-research.md`

**Files:**
- Create: `playbooks/ui-review.md`
- Create: `playbooks/office.md`
- Create: `playbooks/solo-vs-team.md`
- Modify: `playbooks/design-research.md`

**Interfaces:**
- Consumes: Task 1 中引用的四个路径。
- Produces: 三份 playbook 的标题与一句话定位，供 Task 1 的 §14 索引使用。

- [ ] **Step 1: 写 `playbooks/ui-review.md`**

  内容要点（用编号清单，每条一个动作）：

  1. 跑起来：启动应用，在桌面与移动两种宽度各截一张图。
  2. 对照参照：同一屏与项目卡里的参照产品并排，列出差异。
  3. 删字测试：逐段列出文字、标签、图标，问「删掉后看不看得懂」。看不懂的才保留；仍然看不懂的，改布局，不加字。
  4. 主操作：每屏只保留一个主操作，次要操作收进菜单或次级位置。
  5. 状态：空态、加载中、错误、离线四种必查，每种截一张图。
  6. 功能缺漏：参照产品的核心功能逐项打勾，缺的列出。
  7. 不破坏现有：至少回归一条已有的核心流程。
  8. 决定记录：每个决定写一行，说明对用户、对开发者、对 agent 的影响。

  文件末尾一句：参照产品由项目卡指定，本 playbook 不指定品牌。

- [ ] **Step 2: 写 `playbooks/office.md`**

  内容要点：

  - 开工前：确认工作区、身份、权限；涉及在线平台时先读一次目标位置，确认无误。
  - 批量写入前先试一条，看结果后再全量。
  - 办公三件套（Word、Excel、PPT）：公式与数字要能手算核对；Excel 公式写明来源单元格。
  - 调研与文献：结论带出处，标出原文与转述的区别；不确定的地方单列。
  - 交付：落盘，写绝对路径；文件名优先 ASCII。
  - 数据：来源写在交付物里；推导步骤写成可重跑的脚本或命令，脚本放 `tmp/`。

- [ ] **Step 3: 写 `playbooks/solo-vs-team.md`**

  内容要点：

  - 单人项目：提交节奏自定；推送到 `main`、`staging`、`production` 仍需当下授权。分支可以简单，但要有可回滚的提交。
  - 多人协作：分支从哪里拉、合并进哪里、谁评审、谁能合并，写进项目卡。
  - 评审：协作项目的 PR 至少一人评审后再合并；评审意见以证据回应，不靠口头确认。
  - 不在别人的分支上 force；需要改写历史时先问。
  - 合并前在本地跑一遍项目卡里的验证命令。
  - 不把共享状态（数据库、线上配置）当作本地可改的东西。

- [ ] **Step 4: 修正 `playbooks/design-research.md`**

  Edit 三处：
  - 第一行引言里「在宪章第 5 节触发时加载」改为「在 `AGENTS.md` §5 触发时加载」。
  - 「二、搜索范围」中「按顺序看，每类至少一个来源」改为「至少三类不同来源，从下面四类中选」。保留四类列表。
  - 「五、提问卡写法」中「一次全部问完，不要分三轮」保留，并补一句「与 skill 的逐条提问冲突时，以本文件为准」。

- [ ] **Step 5: 验证路径与旧词**

  Run: `grep -rn "宪章" playbooks/ AGENTS.md README.md`
  Expected: 无输出

  Run: `for f in playbooks/*.md; do echo "$f $(wc -l < $f) lines"; done`
  Expected: 四份文件，每份 ≤ 80 行

- [ ] **Step 6: Commit**

  ```bash
  git add playbooks/
  git commit -m "新增界面检查、办公交付、单人与协作三份 playbook；修正调研 playbook 的来源数量与旧名字"
  ```

---

### Task 3: 更新项目卡模板

**Files:**
- Modify: `templates/AGENTS.project.md`

**Interfaces:**
- Consumes: Task 1 的 §6（界面参照）、§7（长任务状态）、§11（协作）。
- Produces: 模板里的新字段，供 `SKILL.md` 的 C 节与 README 引用。

- [ ] **Step 1: 在模板中加入三节**

  在「本地硬约束」之前加入：

  ```markdown
  ## 界面参照（有面向用户的界面时必填）

  - 参照产品：
  - 参照的理由（一句话）：

  ## 长任务状态

  - 进度与交接文件位置（默认 `.ralph/`，可提交）：

  ## 最小验证

  - 改文档：
  - 改代码（与改动相关）：
  - 合并前全量：
  ```

  在「谁能授权」之后加入：

  ```markdown
  ## 分支与评审

  - 默认分支：
  - 合并规则（谁评审、谁能合并）：
  ```

- [ ] **Step 2: 检查占位符数量**

  Run: `grep -c "：$" templates/AGENTS.project.md`
  Expected: 与新增的填写行数一致（约 12）

- [ ] **Step 3: Commit**

  ```bash
  git add templates/AGENTS.project.md
  git commit -m "项目卡模板：加入界面参照、长任务状态、最小验证、分支与评审四节"
  ```

---

### Task 4: 修正 README 对根 `AGENTS.md` 的说法

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: Task 1 的结构（根 `AGENTS.md` 是规范正文）。
- Produces: README 的「仓库结构」与「English」两节与实际目录一致。

- [ ] **Step 1: 更新「仓库结构」**

  把现有代码块替换为：

  ```
  AGENTS.md                 规范正本（本仓库即规范，不是项目卡）
  SKILL.md                  一句话入口，agent 读完就能动手
  docs/
    PROJECT_LAYOUT.md       目录标准与文件归位判据
    WORKFLOW.md             接入、升级与多仓库协作
    design/                 规范改版的设计文档与实施计划
  templates/
    AGENTS.project.md       项目卡模板
  playbooks/
    design-research.md      引入新设计前的调研与提问
    ui-review.md            面向用户界面的检查单
    office.md               办公交付物
    solo-vs-team.md         单人与协作的分支与评审
  ```

- [ ] **Step 2: 在「三层结构」后补一句**

  在「项目根的 `AGENTS.md` 第一行指向 `.agents/AGENTS.md`」那段之后加入：

  ```markdown
  本仓库自身没有项目卡：根目录的 `AGENTS.md` 就是规范正文。别的仓库接入时才会用到上面的三层结构。
  ```

- [ ] **Step 3: 检查**

  Run: `grep -n "仓库结构" -A 3 README.md | head`
  Expected: 显示新的结构块

- [ ] **Step 4: Commit**

  ```bash
  git add README.md
  git commit -m "README：目录结构与根 AGENTS.md 的角色对齐到当前实际"
  ```

---

### Task 5: 本机 `~/.agents/AGENTS.md` 改为软链

**Files:**
- Replace: `/home/pluto/.agents/AGENTS.md`（文件 → 软链）
- Repo: `/home/pluto/.agents`（提交删除副本、加入软链）

**Interfaces:**
- Consumes: Task 1 产出的 `/home/pluto/Project.Projects/AGENTS.md`。
- 旧内容保留在 `~/.agents` 的 git 历史里，提交 `03eb9c6` 之前的版本即为旧正文。

- [ ] **Step 1: 确认旧文件已在 git 中，且工作区干净**

  Run: `cd ~/.agents && git status --short && git log --oneline -n 1 -- AGENTS.md`
  Expected: 无输出（干净），最近一次改动是 `03eb9c6` 或之后

- [ ] **Step 2: 替换为软链**

  Run:
  ```bash
  cd ~/.agents && rm AGENTS.md && ln -s /home/pluto/Project.Projects/AGENTS.md AGENTS.md
  ```

- [ ] **Step 3: 验证四个 harness 的入口都解析到公开仓库**

  Run:
  ```bash
  for p in ~/.codex/AGENTS.md ~/.claude/CLAUDE.md ~/.config/opencode/AGENTS.md ~/.gemini/GEMINI.md ~/.agents/AGENTS.md; do
    echo "$p -> $(readlink -f "$p")"
  done
  ```
  Expected: 五行，全部指向 `/home/pluto/Project.Projects/AGENTS.md`

- [ ] **Step 4: 在 `~/.agents` 提交**

  ```bash
  cd ~/.agents && git add AGENTS.md && git commit -m "全局规范改为软链到公开仓库正本，不再保存副本"
  ```

---

### Task 6: 验收

**Files:** 无改动，只检查。

- [ ] **Step 1: 路径存在性**

  Run:
  ```bash
  cd /home/pluto/Project.Projects && grep -o "playbooks/[a-z-]*\.md\|docs/[A-Z_]*\.md\|templates/[A-Za-z.]*\.md" AGENTS.md README.md SKILL.md | cut -d: -f2 | grep -v ARCHITECTURE | sort -u | while read f; do test -e "$f" && echo "OK $f" || echo "MISSING $f"; done
  ```
  Expected: 全部 `OK`，无 `MISSING`

- [ ] **Step 2: 旧名字与数字并存**

  Run: `grep -rn "宪章\|四类各\|每类至少一个" --include=*.md . | grep -v docs/design/`
  Expected: 无输出（`docs/design/` 中的设计文档允许出现「四类」）

- [ ] **Step 3: 个人信息不进公开仓库**

  Run: `grep -rn "eWave\|sayit\|gleanit\|飞书" --include=*.md . | grep -v docs/design/`
  Expected: 无输出

- [ ] **Step 4: 字节预算**

  Run: `wc -l -c AGENTS.md ~/.agents/AGENTS.md`
  Expected: 两行数字相同（软链），行数约 150，字节 ≤ 16384

- [ ] **Step 5: 工作区**

  Run: `cd /home/pluto/Project.Projects && git status --short && git log --oneline -n 6`
  Expected: 无未提交改动；最近 4–5 个提交对应 Task 1–4

---

### Task 7: 独立 review 与收尾

**Files:** 无改动，视 reviewer 结论修正。

- [ ] **Step 1: 派 reviewer 检查全分支**

  Reviewer brief（主会话派出，不附上下文以外的信息）：
  - 任务：对照设计文档 `docs/design/2026-12-02-agents-md-refresh-design.md` 检查本分支的改动。
  - 边界：只读，不改文件。
  - 验收：逐条核对设计文档「验收标准」1–7；检查 `AGENTS.md` 每节是否满足「触发条件 + 动作 + 证据」；检查 playbook 与常驻规范之间有无矛盾。
  - 输出：通过 / 不通过；不通过的问题逐条列出，附文件与行号。

- [ ] **Step 2: 修正 reviewer 发现的问题，逐条回应**

  每条发现要么修正，要么说明为什么不修。修正后重跑 Task 6。

- [ ] **Step 3: 汇报**

  三句话：做了什么（文件清单与提交哈希）、证据在哪（Task 6 输出）、还剩什么（个人内容进记忆需用户亲口说「记住」；效果未做对照验证）。
