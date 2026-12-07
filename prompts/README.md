# UltraCode Prompts

UltraCode 的系统提示词、角色、技能与模板。这个仓库可以独立使用，也可以作为 UltraCode 的提示词来源。

## 目录

| 路径 | 内容 |
|---|---|
| `AGENTS.md` | 全局内核，`kernel/AGENTS.md` 的同步副本；工具默认读取根目录时用它 |
| `kernel/AGENTS.md` | 内核正本，编辑入口 |
| `roles/` | 主代理与子代理正文，可直接放进 OpenCode 的 `agents/` |
| `skills/` | 按需加载的流程：设计调研、界面检查、办公、复盘等 |
| `system/` | 插件与命令的运行时模板 |
| `tools/` | 模型可见的工具描述 |
| `templates/` | 项目卡、Ralph、UI 评分等模板 |
| `optional/` | 默认关闭的可选条款 |
| `PACK.json` | 版本、运行时要求、必需工具与占位符说明 |
| `archive/` | 迁移前的历史文件，运行时不读取 |
| `docs/` | 维护说明 |

## 单独使用

不需要安装 UltraCode：

1. 读 `AGENTS.md`。它就是内核，适用于所有会话。
2. 需要某个流程时，读 `skills/<name>/SKILL.md`。
3. 需要角色时，把 `roles/` 下的文件放进你的 Agent 配置目录；`roles/ultracode/` 是子代理。
4. 需要模板时，从 `templates/` 复制。
5. `optional/context-budget.md` 是可选的长会话预算条款，默认不启用。

占位符（`{{OPENCODE_CONFIG_DIR}}`、`{{OBJECTIVE}}` 等）由使用方替换；说明在 `PACK.json`。直接当静态文本阅读时，把占位符当成待填字段即可。

## 与 UltraCode 的关系

UltraCode 用 git subtree 把本仓库放在 `prompts/`，按 `prompts-vX.Y.Z` tag 分发。UltraCode 的用户不需要克隆本仓库。

## 编辑规则

- 改提示词先改本仓库，再让 UltraCode 执行 `git subtree pull --prefix prompts <本仓库> main --squash`。
- `kernel/AGENTS.md` 是内核正本；改完运行 `scripts/sync-root-agents.sh` 更新根目录 `AGENTS.md`，或运行 `scripts/sync-root-agents.sh --check` 校验。
- `system/`、`tools/`、`templates/` 的占位符不要手工替换成固定值。
- 发布前更新 `PACK.json` 的 `version`，再打 `prompts-vX.Y.Z` tag。

## 许可证

`LICENSE` 与 `NOTICE` 适用于本仓库。`archive/` 保留迁移前的历史内容。
