# UltraCode 提示词包与 git 分发：设计

日期：2026-12-08
状态：待审阅。审阅通过前，不做实施。

## 1. 要解决的问题

UltraCode 的系统提示词现在编译进二进制。改一句提示词，就要发布并安装整个 UltraCode。提示词还分散在三个地方：插件 JS 的字符串、角色正文、全局规范副本。规范同时存在于 Project.Projects、UltraCode 内嵌快照、用户目录三处，已经漂移。

目标：

- 用户可以在 UltraCode 内部一键更新全部提示词，不需要升级二进制。
- 提示词来源唯一，编辑入口在 Project.Projects，经 subtree 进入 UltraCode。
- 不自研分发、签名或下载机制。全部交给 git。
- UltraCode 是闭包产品，运行时不依赖其他仓库或其他位置。

## 2. 已批准的决定

| 编号 | 决定 |
|---|---|
| 1 | 不签名。tag 只靠 git 本身和仓库的 tag 保护规则。 |
| 2 | 支持用户覆盖（overrides 目录）。 |
| 3 | 入口三处都做：斜杠命令、TUI 命令面板、GUI 设置页。 |
| 4 | 自动安装 git。安装前先打印确切命令。 |
| 5 | 上游 runtime（superpowers、ralph）同样改为 git 固定 commit 拉取。 |
| 前 10 项 | 全局规范只加载一份；内核常驻、playbook 按需；内置子代理覆盖；工具面收窄；压缩阈值暂不改；「往前走」原文保留；许可证按 Apache-2.0 保留合入文件；UltraCode 闭包；神谷薰人格与记忆不在本次范围。 |

## 3. 非目标

- 不做签名、manifest、哈希校验、远程 API。这些属于自研，不做。
- 不改 OpenCode 本体。
- 不处理 GleanIt 侧的人格注入。
- 不修改压缩阈值。
- 不在本次做上下文预算条款的启用（见第 9 节）。

## 4. 架构总览

```text
Project.Projects（编辑入口，仍在这里改提示词）
        │ git subtree pull --prefix prompts
        ▼
UltraCode 仓库 main
  prompts/              规范包正文
  packages/…            运行时（插件读取模板，安装器写入配置）
        │ 打 tag  prompts-vX.Y.Z（签名不做，tag 即发布）
        ▼
GitHub（公开仓库）
        │ git clone --depth 1 --filter=blob:none --sparse --branch prompts-vX.Y.Z
        ▼
$ULTRACODE_HOME/prompts-src          稀疏、浅层的 git clone
        │
        ├─ 覆盖层  ~/.config/opencode/ultracode/overrides/  （用户文件级覆盖，优先）
        ├─ 内核    instructions → 指向 prompts-src/prompts/kernel/AGENTS.md
        ├─ 角色    apply() 把角色正文写入 ~/.config/opencode/agents/
        ├─ 模板    插件与 Ralph 每次读取 prompts-src/prompts/system|tools|templates
        └─ 兜底    二进制内嵌副本（仅用于离线的首次安装）
```

优先级：覆盖层 > 规范包 > 二进制内嵌兜底。

## 5. 分发与更新

### 5.1 发布（维护者）

1. 在 Project.Projects 修改提示词，提交。
2. 在 UltraCode 执行 `git subtree pull --prefix prompts <Projects 远端> main --squash`。
3. CI 检查：`PACK.json` 的 `requiredTools` 都存在于运行时；`texts/` 与 `INVENTORY.md` 一致；占位符都有说明；没有禁用短语。
4. 打 tag：`git tag -a prompts-vX.Y.Z -m "…"` 并推送。tag 不触发 `release.yml`（它是手动触发）。
5. 需要说明页时，另建 GitHub Release，并设 `make_latest: false`，避免覆盖二进制的 `releases/latest`。该参数待实施时核实。

约束：不直接修改 `UltraCode/prompts/`。直接修改会在下一次 subtree pull 时丢失。用 CI 检查与 CODEOWNERS 拦截。

### 5.2 首次获取（安装器）

```text
git -c core.autocrlf=false -c advice.detachedHead=false \
  clone --depth 1 --filter=blob:none --sparse --no-checkout \
  --branch prompts-vX.Y.Z https://github.com/PlutoKeating/Project.UltraCode.git \
  "$ULTRACODE_HOME/prompts-src"
git -C "$ULTRACODE_HOME/prompts-src" sparse-checkout set prompts
git -C "$ULTRACODE_HOME/prompts-src" checkout
```

环境变量：`GIT_TERMINAL_PROMPT=0`，避免凭据提示挂起。`core.autocrlf=false` 避免 Windows 改写提示词字节。

### 5.3 更新（用户触发）

1. `git ls-remote --tags origin 'refs/tags/prompts-v*'` 列出远端 tag。
2. 取最大的版本（`git tag --sort=-v:refname`）。
3. 与本地 `prompts-state.json` 中的 `current` 比较。相同则报告「已是最新」并结束。
4. 向前校验：`git merge-base --is-ancestor <current 指向的提交> <new 指向的提交>`。不满足则拒绝，除非用户走回滚。
5. `git fetch --depth 1 origin tag <new>`，再 `git checkout --detach <new>`。
6. `git diff --stat <旧提交> <新提交> -- prompts/` 作为变更摘要展示。
7. 调用现有 `apply()`，把角色正文写入配置目录。`apply()` 已有的哈希、备份、冲突检测全部沿用。
8. 写 `prompts-state.json`：`{"current": "...", "previous": "..."}`。
9. 报告生效范围：内核下一条消息生效；角色正文新会话生效（待验证）。

失败处理：任一步失败，保持旧状态，输出失败步骤与日志路径。不做部分切换。

### 5.4 回滚

`/ultracode-prompts rollback` 读取 `previous`，执行第 5、7、8 步。回滚不做向前校验，但仍要求目标 tag 在远端存在。

## 6. 入口

| 入口 | 形式 | 实现位置 |
|---|---|---|
| 斜杠命令 | `/ultracode-prompts [update \| status \| rollback]` | `server.js` 中 `ctx.command.transform`，与 `/setup-models` 相同方式 |
| TUI 命令面板 | `UltraCode · Update prompts` 等 | `tui.tsx`，与现有开关相同方式 |
| GUI 设置页 | 一行「提示词版本 vX · 检查 / 升级 / 回滚」 | `plugin-gui`，使用 `SettingsPage`（来自 `@opencode/plugin/gui`） |

不在主界面放置任何提示词按钮。

## 7. 安装依赖 git

### 7.1 版本下限

git 2.34。原因：`--filter=blob:none` 与稀疏克隆需要较新的 git；2.34 也是仓库未来若启用 SSH 签名时的最低版本。本次不签名，下限主要用于稀疏克隆。

### 7.2 安装脚本预检

`scripts/install.sh` 与 `scripts/install.ps1` 在 OpenCode 安装步骤之前执行 `ensure_git`：

| 平台 | 检测 | 自动安装 | 备注 |
|---|---|---|---|
| Debian / Ubuntu | `command -v git` | `sudo apt-get install -y git` | 需要 sudo 密码 |
| Fedora / RHEL | 同上 | `sudo dnf install -y git` | |
| Arch | 同上 | `sudo pacman -S --noconfirm git` | |
| openSUSE | 同上 | `sudo zypper install -y git` | |
| macOS | 同上 | 有 brew：`brew install git`；无 brew：`xcode-select --install` | 无 brew 时需要用户点确认弹窗 |
| Windows | `Get-Command git` | `winget install --id Git.Git -e --accept-package-agreements --accept-source-agreements` | 无 winget 时提示 `scoop install git` 或官方安装包；安装后刷新当前会话 PATH |

每次自动安装前，先打印确切命令。版本低于 2.34，或安装后仍找不到 git，直接报错退出，并给出手动命令。

`website/public/install.sh` 与 `install.ps1` 由 `website/scripts/sync-content.mjs` 从 `scripts/` 复制，不手工维护。

### 7.3 CLI 侧

`ultracode doctor` 检查 git 存在且版本达标；缺失时输出修复命令。`ultracode apply` 在 git 不可用时拒绝执行。卸载时不删除 git。

## 8. 覆盖（overrides）

- 目录：`~/.config/opencode/ultracode/overrides/`，结构与 `prompts/` 相同。
- 规则：同一相对路径，覆盖文件优先于规范包。
- 更新不触碰覆盖目录。
- `ultracode prompts diff`（斜杠子命令 `diff`）列出覆盖与新规范包的差异，标出可能过期的覆盖。
- 覆盖是文件级，不做段落合并。

## 9. 可选条款

`optional/context-budget.md` 是长会话预算条款，尚未获批。`PACK.json` 中为 `false`。获批时改为 `true`，不需要改文字。

## 10. 上游 runtime 改为 git

`upstream-baseline.json` 中的 superpowers（tarball + sha256）与 ralph（tarball + sha256）改为：

- 以仓库与 commit 声明，`git clone --depth 1` 后 `git checkout --detach <commit>`。
- 升级即改 commit。与提示词包相同的 git 原则，不引入新的下载与校验代码。

本条款会增加一步改动。它与第 2 节第 5 条一致，但实施顺序排在提示词包之后。

## 11. 生效时机（待实测）

| 内容 | 预期 | 实施时的验证方法 |
|---|---|---|
| 内核（instructions） | 下一条消息生效 | 更新后发送一条消息，检查模型可见的系统段是否变化 |
| 角色正文（agents/*.md） | 新会话生效 | 更新后在旧会话中切换 agent，确认是否仍是旧正文；新会话中确认已是新正文 |
| 插件模板（system/*.md） | 下一次请求生效 | 修改模板后发送消息，检查 `context` 钩子注入的文本 |
| 工具描述（tools/*.md） | 重启服务后生效 | 查看工具列表的描述是否变化 |

若角色正文不能热加载，UI 必须明确告知「新会话生效」。

## 12. 风险与缓解

| 风险 | 影响 | 缓解 |
|---|---|---|
| 仓库转为私有 | clone 需要凭据，更新失败 | 当前仓库公开；变私有前改为带凭据的 clone，并写入安装器 |
| 恶意 tag | 无签名，任何有推送权限的人可以发布 | 仓库 tag 保护规则只允许维护者推送 `prompts-v*`；必要时后续补签名 |
| 代理与防火墙 | git 协议被拦截 | 文档说明 `HTTPS_PROXY`；失败时保持旧版本 |
| Windows 换行 | 提示词字节被改写 | `core.autocrlf=false` |
| 用户覆盖过期 | 覆盖与新规范冲突 | `diff` 子命令标出；覆盖只做文件级 |
| 规范包与运行时不匹配 | 工具名不存在导致静默退化 | `minRuntime` 与 `requiredTools` 在更新前检查，不满足则拒绝 |
| git 被卸载 | 更新不可用 | `doctor` 提前报错；已 checkout 的版本仍可用 |
| 规范与 CLAUDE/GEMINI 入口脱节 | 外部工具读到旧规范 | `ultracode prompts export` 生成独立文件；列在 `prompts.exportTargets` 中的路径在更新后自动刷新 |
| 每个项目 `.agents/` 副本漂移 | 项目副本与内核不一致 | 副本只含内核与四个 playbook；内核已加载时，副本不重复读取 |

## 13. 验收标准

1. 本地 bare 仓库作为远端，执行 `update`：tag 存在、向前、checkout 成功，状态文件更新，`agents/*.md` 变为新内容。（不做签名校验，见第 2 节第 1 条。）
2. 执行 `update` 时远端 tag 更旧：拒绝，状态不变。
3. 执行 `rollback`：恢复到 `previous`，agents 文件回到旧内容。
4. 覆盖文件存在时：更新后覆盖仍生效，`diff` 能列出差异。
5. 在没有 git 的容器中运行 `install.sh`：检测、自动安装、版本校验全部通过。
6. 在没有 git 的容器中运行 `install.ps1`：逻辑与 Windows 行为一致（若无 Windows 环境，列为未验证）。
7. `bun test` 覆盖安装器与 `apply()` 的新路径。
8. 真实 OpenCode 会话中验证第 11 节的生效时机，并记录结果。
9. `prompts/` 与 `docs/prompt-pack/texts/` 逐文件一致（搬运项 diff 为空）。
10. 占位符全部有说明；清单与文件一一对应。

## 14. 实施阶段（审阅通过后另写计划）

1. subtree 合并：Project.Projects 的目录重组为规范包结构，UltraCode 中 `prompts/` 建立。
2. 按 `INVENTORY.md` 搬运文本，替换占位符；`prompts/` 与 `texts/` 一致性校验。
3. 运行时：插件读取模板；`apply()` 从规范包取内容；覆盖层与兜底。
4. `prompts-src` 的 clone、update、rollback、status、diff 与状态文件。
5. 斜杠命令、TUI 命令面板、GUI 设置页。
6. 安装脚本的 git 预检；`doctor` 与 `apply` 的 git 检查。
7. 上游 runtime 改为 git 固定 commit。
8. 验证（第 13 节）与发布第一个 `prompts-v1.0.0`。

## 15. 迁移

- Project.Projects 的根目录结构改为规范包结构（`kernel/`、`roles/`、`system/`、`tools/`、`skills/`、`templates/`、`optional/`、`PACK.json`）。它仍是编辑入口，并保留历史文件直到迁移完成。
- subtree 的前缀是 `prompts/`，因此 Project.Projects 的所有文件（包括 `archive/`、`LICENSE`、`NOTICE`、`docs/`）都会进入 `prompts/`。运行时只读取 `kernel/`、`roles/`、`system/`、`tools/`、`skills/`、`templates/`、`optional/`，其余目录只归档。
- 家目录入口（`~/AGENTS.md`、`~/.agents`、`~/.config/opencode/AGENTS.md`）在迁移时删除。
- 外部工具（`~/.claude/CLAUDE.md`、`~/.codex/AGENTS.md`、`~/.gemini/GEMINI.md`）改为 `ultracode prompts export` 生成的独立文件，不再指向 Project.Projects。
- 42 个项目里的 `.agents/` 副本不批量改写。它们在各自项目下次接入或升级时更新。批量修改需要用户逐项确认。

## 16. 待核实

- 角色正文的生效时机（第 11 节）。
- 内置 `explore`、`general` 的覆盖是否按同 ID 生效。
- `ci.yml` 的 push 触发是否包含 tag；若包含，给它加 `branches` 过滤。
- `make_latest` 参数在当前 GitHub API 中的行为。
- OpenCode 2.4.5 是否能关闭 Code Mode 说明、skill 指引与环境块。这会影响「完全不用 OpenCode 系统提示词」的边界。
- `minRuntime` 的版本号（暂定 1.4.0）。

## 17. 决策记录

| 决策 | 理由 |
|---|---|
| 角色与内核的语言分工：内核用中文，角色与运行时字符串用英文 | 内核承载用户的语气与中文风格规则；角色正文每一步都会发送，英文的 token 成本更低 |
| 内核保留 §0–§14 编号 | playbook 与其他文件中已有「`AGENTS.md` §N」的引用，编号不变可避免断链 |
| 角色正文不重复内核内容 | 全局规则只在内核出现一次，避免每个角色重复付费 |
| playbook 改为 skill | 按需加载，不常驻；由 skill 工具调用 |
| 项目副本不含 `SKILL.md` | 技能是 UltraCode 的工具，不是项目规范；避免 42 份技能副本 |
| 工具描述与模板外移 | 模型可见的指令统一由规范包管理，代码只负责填充占位符 |
| 工具返回与错误信息留在代码 | 它们与校验逻辑一一对应，测试依赖精确文本 |
| `prompts-v` tag 前缀 | 与二进制的 `vX.Y.Z` 区分，避免误触 |
| 不签名 | 用户决定（决定 1） |

## 18. 实施记录（2026-12-08）

### 18.1 与设计的偏离及理由

| 设计 | 实施 | 理由 |
|---|---|---|
| 内核 `instructions` 指向 `prompts-src/prompts/kernel/AGENTS.md` | 指向 `OPENCODE_CONFIG_DIR/ultracode/kernel/AGENTS.md`，由 `apply()` 从覆盖层 > prompts-src > 内嵌副本物化 | 离线首装时 prompts-src 可能不存在；物化后内核与角色正文走同一套哈希、备份、冲突检测，覆盖层也能作用于内核 |
| 模板由插件每次读取 prompts-src | 已实现；同时把整包写入 `ultracode/prompts-embedded.json`，插件内置 `prompts-embedded.js` 作为最后兜底 | 读取失败时不会退化成空提示词，测试与离线环境行为一致 |
| 向前校验用 `merge-base --is-ancestor` | 首次需要时执行 `git fetch --unshallow --filter=tree:0 origin`，再校验 | 稀疏浅克隆的 graft 历史无法完成祖先判断；只补提交图，不下载历史 blob |
| 上游 runtime 声明只用 repo + commit | baseline 保留 `tarballUrl`、`sha256` 供 `check-upstreams` 报告，新增 `commit` 字段供 runtime 使用 | 不破坏上游漂移检测的报告能力；下载代码已删除 |

### 18.2 实现落点

| 能力 | 位置 |
|---|---|
| 规范包运行时 | `packages/installer/src/prompts.ts` |
| 物化映射与占位符 | `packages/installer/src/assets.ts`、`src/managed.ts` |
| 生成内嵌资产 | `scripts/generate-prompt-assets.ts` → `src/prompt-assets.generated.ts`、`conversation/prompts-embedded.js` |
| 插件模板读取 | `packages/config/opencode/conversation/prompts.js`，`server.js`、`goal-gate.js` 调用 |
| 入口 | `/ultracode-prompts`、TUI 三条命令、GUI `SettingsPage` 的提示词行、RPC `promptsStatus|Update|Rollback|Diff` |
| git 预检 | `scripts/install.sh` 的 `ensure_git`、`scripts/install.ps1` 的 `Ensure-Git` |
| 上游固定 commit | `packages/installer/src/runtime.ts` 的 `clonePinned` |
| 一致性检查 | `scripts/check-prompt-pack.ts`，已接入 `ci.yml` |
| 外部入口导出 | `ultracode prompts export <path>` 写出当前内核，供 `~/.claude/CLAUDE.md` 等切换 |

### 18.3 验收证据

| 项 | 结果 |
|---|---|
| `bun test`（installer） | 74 通过，0 失败（含新增 `prompts.test.ts` 与旧资产清理用例） |
| `bun run --cwd packages/installer check` | 通过 |
| `bun run scripts/check-prompt-pack.ts` | 通过 |
| `prompts/` 与 `docs/prompt-pack/texts/` 逐文件 | 一致（检查脚本） |
| git 缺失时 `ensure_git` | 本机用隔离 PATH 验证：打印安装命令、安装后复检、失败时退出并给出手动命令 |
| Windows `install.ps1` 语法 | 本机无 PowerShell，交由 CI 的 Windows job 解析 |
| 作用时机（第 11 节） | 未做真实模型调用；仓库 `AGENTS.md` 禁止真实模型调用。模板读取与锚点注入已由 `conversation.test.ts` 覆盖 |
| 端到端 | 用本地 bare 仓库与真实二进制跑通：首装、1.0.0→1.0.1 更新、rollback、overrides diff、apply 覆盖优先级、doctor |
| `ci.yml` 的 tag 触发 | `push.branches: [main, feature/**]` 不含 tag，`prompts-v*` 不会触发 CI；`release.yml` 为手动触发 |
| 独立审查 | `ultracode/reviewer` 给出 APPROVE，无阻塞项。5 条非阻塞项已修复：首装校验、指定 tag 缺 PACK.json 时拒绝、旧 `.agents` 清理、CI 工具扫描排除生成文件、移除死代码。rollback 的校验顺序在审查前已修复 |
| 上游固定 commit | 本机分别用 superpowers `22f0b46` 与 ralph `7559f26` 执行 `git fetch --depth 1 origin <sha>` 成功 |
| 真实远端分发 | 推送 `prompts-v1.0.0` 后，在空 HOME 中执行 `ultracode prompts update`，从 GitHub 稀疏克隆成功，`prompts status` 显示 1.0.0，`doctor` 返回 Ready |
