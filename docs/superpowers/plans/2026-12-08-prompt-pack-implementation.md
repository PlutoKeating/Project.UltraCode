# 提示词包实施计划

依据：`docs/superpowers/specs/2026-12-08-prompt-pack-git-distribution-design.md` 与 `docs/prompt-pack/`（含修订 1）。

原则：

- 所有改动在 feature 分支完成，本地提交，不推送。推送与发布需要当下明确授权。
- 凡是会影响正在使用的工作区的操作，一律在 git worktree 中完成。
- 提示词文本只能从 `docs/prompt-pack/texts/` 搬运。文本修改必须回到该目录并获得确认。
- 每阶段结束给出证据：命令、退出码、关键输出。

## 阶段 P1：Project.Projects 重组为规范包布局

分支：`feat/layout`（在 Project.Projects 中，用 worktree，不切换主工作区）。

```bash
git -C ~/Project.Projects worktree add ~/Project.Projects-layout -b feat/layout
```

- 把 `texts/` 的内容放到 worktree 根：`kernel/`、`roles/`、`system/`、`tools/`、`skills/`、`templates/`、`optional/`、`PACK.json`、`docs/`。
- 原有的 `reports/`、`research_notes/`、`docs/design/`、`assets/`、`README.md`、`LICENSE`、`NOTICE` 移入 `archive/`，`LICENSE` 与 `NOTICE` 保留在根目录。
- 删除旧的根目录 `AGENTS.md`、`SKILL.md`、`playbooks/`、`templates/AGENTS.project.md`、`CLAUDE.md`、`GEMINI.md`。

验证：

```bash
diff -r ~/Project.Projects-layout/kernel ~/UltraCode/docs/prompt-pack/texts/kernel   # 允许为空
diff -r ~/Project.Projects-layout/roles  ~/UltraCode/docs/prompt-pack/texts/roles
# 其余目录同理；PACK.json 与 texts/ 一致
```

完成标准：worktree 内的文件与 `texts/` 逐个一致；主工作区未改动。

影响：`~/.claude/CLAUDE.md`、`~/.codex/AGENTS.md`、`~/.gemini/GEMINI.md` 仍指向主工作区的旧 `AGENTS.md`，因此主工作区在本阶段保持不变。

## 阶段 P2：subtree 合并进 UltraCode

分支：`feat/prompt-pack`（UltraCode）。

```bash
git -C ~/Project.UltraCode switch -c feat/prompt-pack
git -C ~/Project.UltraCode subtree add --prefix prompts ~/Project.Projects feat/layout --squash
```

完成标准：`prompts/` 与阶段 P1 的 worktree 逐个一致；`git log --oneline -3` 显示 subtree 合并提交。

## 阶段 P3：安装器的 git 预检

文件：`scripts/install.sh`、`scripts/install.ps1`、`packages/installer/src/`（doctor、apply 的 git 检查）。

- `ensure_git`：检测存在与版本（≥ 2.34）；缺失时打印确切命令并自动安装；安装后重新检测。
- 平台：Debian/Ubuntu、Fedora、Arch、openSUSE、macOS（brew 或 xcode-select）、Windows（winget，安装后刷新 PATH）。
- 运行 `node`/`bun` 的 sync 脚本，使 `website/public/` 与 `scripts/` 保持一致。

验证：

- 在 PATH 中移除 git 运行 `install.sh`，确认进入自动安装分支，并打印命令。
- 在干净容器中执行完整安装（若本机无 docker 镜像，改为记录为未验证）。
- `bun test packages/installer`。

## 阶段 P4：规范包运行时

新文件：`packages/installer/src/prompts.ts`。

- `prompts-src` 的 clone（稀疏、浅层、无 blob）、`update`、`rollback`、`status`、`diff`。
- `prompts-state.json`：`current`、`previous`。
- 向前校验：`git merge-base --is-ancestor`。
- 覆盖层：`~/.config/opencode/ultracode/overrides/`，优先于规范包。
- 失败时保持旧状态，不做部分切换。

测试（真实 git，不 mock）：

- 用本地 bare 仓库作为远端，依次验证：首次 clone、update 成功、update 到更旧的 tag 被拒绝、rollback 成功、覆盖文件优先、远端 tag 不存在时失败且状态不变。

## 阶段 P5：apply 的数据源切换

文件：`packages/installer/src/install.ts`、`assets.ts`、`managed.ts`。

- `apply()` 的角色正文从 `prompts-src` 读取，二进制内嵌副本作为离线兜底。
- 技能从 `prompts-src/prompts/skills/<id>/SKILL.md` 安装到 `config/skills/<id>/SKILL.md`，包括 `project-constitution` 与 `retrospective`。
- 占位符替换：`{{OPENCODE_CONFIG_DIR}}`；保留现有的 `ultracode_playwright_*` 替换。
- `instructions` 指向 `prompts-src/prompts/kernel/AGENTS.md`，不再指向 `config/.agents/`。
- 删除家目录入口相关代码与测试。

测试：扩展 `install.test.ts`，覆盖数据源切换、占位符替换、冲突与备份沿用原有逻辑。

## 阶段 P6：插件外移

文件：`packages/config/opencode/conversation/server.js`、`goal-gate.js`、`ralph` 调用处。

- guidance、direction、system-update、onboarding、goal 锚点与续跑、`/review`、`/setup-models` 的模板从 `prompts-src/prompts/system/` 读取。
- 按 mtime 缓存；覆盖层优先；读取失败时回退到内嵌副本。
- 占位符由代码填充。工具返回与错误信息保持在代码中（见 INVENTORY P43）。
- 工具描述从 `tools/*.md` 读取。

测试：扩展 `conversation.test.ts`，覆盖模板读取、占位符替换、覆盖优先、缺失回退。

## 阶段 P7：入口

- 斜杠命令 `/ultracode-prompts [update | status | rollback | diff]`，与 `/setup-models` 同一注册方式。
- TUI 命令面板：`UltraCode · Update prompts`、`UltraCode · Prompt status`。
- GUI 设置页：一行「提示词版本 vX · 检查 / 升级 / 回滚」，使用 `SettingsPage`。

验证：在真实 OpenCode 会话中执行每个入口，记录输出。GUI 行需截图并检查渲染结果。

## 阶段 P8：上游 runtime 改为 git

文件：`packages/config/upstream-baseline.json`、`runtime.ts`。

- superpowers、ralph 改为仓库与 commit 声明，`git clone --depth 1` 后 `git checkout --detach <commit>`。
- 删除 tarball 与 sha256 下载代码。

测试：`upstream-canary.test.ts` 更新；`bun test packages/installer`。

## 阶段 P9：提示词包的 CI 检查

新文件：`scripts/check-prompt-pack.ts`。

- `PACK.json` 的 `requiredTools` 都存在于运行时源码中。
- `prompts/` 与 `docs/prompt-pack/texts/` 逐文件一致（发布前）。
- 占位符都在 `PACK.json` 中声明。
- 清单与文件一一对应。
- 禁用短语检查。

确认 `ci.yml` 的 push 触发是否包含 tag。若包含，加 `branches` 过滤。

## 阶段 P10：验证、审查与发布

1. 按设计文档第 13 节逐条验收，记录证据。
2. 真实会话中验证第 11 节的生效时机，记录结果。
3. 跨模块变更请独立 reviewer 审查（设计文档第 13 节覆盖的全部改动都属于此类）。
4. 发布 `prompts-v1.0.0` tag。打 tag 与推送需要当下明确授权。

## 需要人工授权的动作

| 动作 | 阶段 | 原因 |
|---|---|---|
| 推送任何分支到远端 | 全部 | 远端可见，影响协作 |
| 打 `prompts-v*` tag 并推送 | P10 | 发布，客户端会拉取 |
| 删除家目录入口（`~/AGENTS.md`、`~/.agents`、`~/.config/opencode/AGENTS.md`） | P5 之后 | 删除用户环境中的文件 |
| 把外部工具的入口改为导出文件 | P4 之后 | 影响 Claude、Codex、Gemini 的读取 |
| 修改 Project.Projects 的 `main` 分支 | P1 | 主分支改动，需要授权 |

## 检查点（每个检查点都需要用户确认后再继续）

- 检查点 A：P2 完成后，确认 `prompts/` 的内容与布局。
- 检查点 B：P5 完成后，确认 apply 的新数据源行为。
- 检查点 C：P7 完成后，确认入口的交互。
- 检查点 D：P10 发布前，确认授权与 tag 名。

## 实施结果（2026-12-08）

P1–P9 已完成，P10 的本地验证已完成：

- P1：`Project.Projects-layout` worktree，提交 `839ecc5`。
- P2：subtree 合入 `prompts/`，`diff -r` 为空。
- P3：`install.sh` 的 `ensure_git`、`install.ps1` 的 `Ensure-Git`；Linux 三场景用隔离 PATH 验证。
- P4–P7：`prompts.ts`、物化、插件模板读取、三个入口。
- P8：`runtime.ts` 改为 pinned `git fetch`；superpowers commit `22f0b46`，ralph commit `7559f26`。
- P9：`scripts/check-prompt-pack.ts` 接入 CI。
- 验证：`bun test` 74 通过；`check` 通过；提示词包检查通过。
- 独立审查：APPROVE，无阻塞项；非阻塞项已修复。

未执行或待授权：

- 真实 OpenCode 会话的作用时机（仓库禁止真实模型调用）。
- 推送分支、打 `prompts-v1.0.0` tag、删除家目录入口、切换外部工具入口。
