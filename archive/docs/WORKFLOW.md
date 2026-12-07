# 工作流：规范跟着项目走

规范以项目为单位存在。每个仓库携带一份 `.agents/`，clone 下来就能用，不依赖任何人的家目录。

## 为什么是 `.agents/`

| 候选 | 问题 |
|---|---|
| `.claude/`、`.cursor/`、`.opencode/` | 厂商私有目录，跨工具规范放进去会被误解为只服务某一家 |
| `.ai/`、`.agent/` | 和根目录的 `AGENTS.md` 对不上号 |
| `vendor/` | 那是第三方代码的位置，这份规范是项目自己的政策 |
| `.agents/` | 与 `AGENTS.md` 同名同源，跨厂商中性 |

## 接入与升级

以 `SKILL.md` 为准。它会克隆正本、删除内层 `.git`、裁剪接入后不需要的文件、生成项目卡并创建软链。

接入后的结构：

```text
项目根/
├── .agents/
│   ├── AGENTS.md         跨项目不变量
│   ├── SKILL.md          接入、体检、升级与项目卡说明
│   └── playbooks/        按需加载的流程
├── AGENTS.md             项目卡，第一行指向 .agents/AGENTS.md
├── CLAUDE.md             软链 → AGENTS.md
├── GEMINI.md             软链 → AGENTS.md
├── README.md
└── src/
```

`.agents/` 中只保留 `AGENTS.md`、`SKILL.md`、`playbooks/`。文档、模板、研究材料留在规范来源仓库，不随接入复制。

## 软链的方向

`CLAUDE.md` 与 `GEMINI.md` 指向根目录的 `AGENTS.md`，这样先读项目卡，再按第一行指针读全局规范。

根目录 `AGENTS.md` 使用真实文件。它在 Windows 上不需要符号链接权限，跨平台克隆更稳定。两个厂商入口的软链使用相对路径，仓库移动后仍然有效。

## 家目录入口

只有一种情况需要家目录软链：工作不在任何 git 仓库里，例如临时脚本、办公文件、调研草稿。

此时把各家全局入口指向规范正本即可。有仓库时，以项目里的 `.agents/` 为准。

## 检查清单

- [ ] `.agents/AGENTS.md`、`SKILL.md`、`playbooks/` 存在
- [ ] `.agents/` 没有多余顶层文件或目录
- [ ] `git ls-files -s .agents | grep -c ^160000` 输出 0
- [ ] 根目录 `AGENTS.md` 第一行指向 `.agents/AGENTS.md`
- [ ] `readlink CLAUDE.md` 与 `readlink GEMINI.md` 都输出 `AGENTS.md`
- [ ] 项目卡里的命令、目录表、授权信息符合实际

`.agents/` 跟着代码一起提交、评审和回滚，不进 `.gitignore`。
