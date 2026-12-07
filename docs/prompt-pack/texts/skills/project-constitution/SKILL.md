---
name: project-constitution
description: 把项目接入统一规范：已有项目体检并生成项目卡、新建项目骨架、升级规范副本。用户说「接入规范」「配置 AGENTS.md」「检查目录结构」「起一个新项目」时使用。
---

# 项目规范接入

与全局内核冲突时，以全局内核为准（见内核 §4–§5）。

## 规范来源

规范来源是 UltraCode 本地安装的规范包：

```text
$ULTRACODE_HOME/prompts-src/prompts/
```

`ULTRACODE_HOME` 未设置时，默认是 `~/.local/share/ultracode`。本技能只从这个本地目录复制，不从网络克隆任何其他仓库。

来源目录不存在，或其中没有 `kernel/AGENTS.md`，就停下并告诉用户：先执行 `/ultracode-prompts update`。

## 先判断模式

```bash
if git rev-parse --show-toplevel >/dev/null 2>&1; then
  cd "$(git rev-parse --show-toplevel)"
fi
test -e .agents && echo exists
ls AGENTS.md 2>/dev/null
```

已有仓库先切到根目录，再判断模式和执行后续步骤。

| 情况 | 走 |
|---|---|
| 已有 `.agents/` | B 体检，或 D 升级 |
| 有仓库，没有 `.agents/` | A 接入 |
| 空目录或要新建 | C 起新项目 |

## 安装规范

A、C、D 共用。源目录设为 `SRC`。

```bash
SRC="${ULTRACODE_HOME:-$HOME/.local/share/ultracode}/prompts-src/prompts"
test -f "$SRC/kernel/AGENTS.md" || { echo "规范包缺失：先执行 /ultracode-prompts update"; exit 1; }
rm -rf .agents
mkdir -p .agents/playbooks
cp "$SRC/kernel/AGENTS.md" .agents/AGENTS.md
for id in design-research ui-review office solo-vs-team; do
  cp "$SRC/skills/$id/SKILL.md" ".agents/playbooks/$id.md"
done
```

接入后 `.agents/` 只保留：

```text
AGENTS.md
playbooks/
```

`project-constitution` 本身是 UltraCode 的技能，不属于项目规范，因此不复制进项目。每个项目只保留内核正文与四份 playbook，避免在几十个仓库里各放一份会漂移的技能副本。

## 项目卡

按仓库实际情况填写根目录 `AGENTS.md`。已有项目卡就先读再合并，保留用户内容，并确保第一行是指向规范的指针。没有项目卡就用模板创建：

```bash
cp "$SRC/templates/AGENTS.project.md" AGENTS.md
```

然后按仓库实际情况填写模板中的各节。不适用的空节可以删除。目录表必须与实际顶层目录一致。

## 根目录软链

项目卡写好后，在根目录创建：

```bash
ln -s AGENTS.md CLAUDE.md
ln -s AGENTS.md GEMINI.md
```

同名文件已存在时先读取，不覆盖。已经是指向 `AGENTS.md` 的软链就跳过；其他情况告诉用户后再处理。

## A. 已有项目接入

1. 确认在仓库里，且没有 `.agents/`。
2. 执行「安装规范」。
3. 生成或合并项目卡。
4. 创建根目录软链。
5. 提交：

   ```bash
   git add .agents AGENTS.md CLAUDE.md GEMINI.md
   git commit -m "接入项目规范"
   ```

## B. 体检（只看不动）

检查四类问题：

1. 顶层目录是否能回答「装什么、谁往里写、什么时候清空」。
2. 根目录是否只放入口文件：README、AGENTS、CLAUDE/GEMINI 软链、LICENSE、构建清单、`.gitignore`。
3. 项目卡目录表是否与实际目录一致。
4. 是否有 `misc/`、`new/`、`old/`、`temp/`、`backup/`、`archive/`、`其他/` 这类桶目录。

每条写现状和一句建议。不移动、不删除、不新建文件，等用户同意再动手。

## C. 起一个新项目

1. 只问三件事：做什么、给谁用、放在哪个目录。其余按内核 §4 自己定。
2. 选择技术栈：加载 skill `design-research` 的「技术栈选型」一节，按产品全景与运行环境确定；用户显式指定时以用户为准。
3. 在目标目录执行 `git init -b main`，再选择骨架：
   - `code`：`src/` `tests/` `scripts/` `docs/` `ops/`
   - `research`：`notes/` `data/` `reports/` `scripts/` `docs/`
   - `bare`：`docs/` `scripts/`
4. 执行「安装规范」。
5. 生成项目卡、`README.md`、`.gitignore`。代码项目再写 `docs/ARCHITECTURE.md`。
6. 创建根目录软链。
7. 提交：

   ```bash
   git add -A
   git commit -m "初始化项目骨架并接入规范"
   ```

## D. 升级规范

用户明确要求升级时，重新执行「安装规范」。保留根目录项目卡的用户内容，并确保第一行是指向规范的指针；再补齐缺失的软链。正确的软链跳过，冲突文件按保护规则处理。

旧版本如果把 `.agents` 记成 gitlink，先清掉这条索引记录，再提交升级：

```bash
if git ls-files -s .agents | awk '$1 == "160000" {found=1} END {exit !found}'; then
  git rm --cached .agents
fi
git add -A -- .agents AGENTS.md CLAUDE.md GEMINI.md
git commit -m "升级项目规范"
```

`git rm --cached` 只修改索引，不删除工作区文件。

## 验收

```bash
ls -A .agents | sort
# 只有 AGENTS.md、playbooks

head -n 1 AGENTS.md   # 必须包含指向规范的指针
readlink CLAUDE.md    # AGENTS.md
readlink GEMINI.md    # AGENTS.md

git ls-files -s .agents | awk '$1 == "160000" {n++} END {print n+0}'
# 必须是 0
git status --short
```

## 硬约束

- 只从本地规范包复制，不从网络克隆其他仓库。
- 不覆盖已有的 `AGENTS.md`、`CLAUDE.md`、`GEMINI.md`。
- A、C 只替换刚生成的 `.agents/`；D 仅在用户明确要求升级时允许替换旧 `.agents/`。其他项目文件不得删除。
- 目录名只用 `.agents/`。
- 规范包缺失或复制失败，就停下说明原因，不用旧副本冒充最新版本。

## 交付

说三句：做了什么、证据在哪、还剩什么。证据给命令输出或目录树。
