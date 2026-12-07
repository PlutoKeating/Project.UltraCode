# 工作流：规范跟着项目走

规范以 UltraCode 为唯一来源。UltraCode 安装时从自己的 git 仓库获取规范包，之后用 `/ultracode-prompts update` 更新。项目里的 `.agents/` 是可移植的副本，由 `project-constitution` 技能从本地规范包复制得到，让没有装 UltraCode 的协作者也能读到同一份规范。

## 规范包的位置

```text
UltraCode 仓库
└── prompts/              规范包（编辑入口之一，subtree 来自 Project.Projects）
    ├── kernel/AGENTS.md  全局内核
    ├── roles/            编排与子代理角色正文
    ├── system/           运行时字符串模板
    ├── tools/            工具描述
    ├── skills/           按需加载的 playbook 与 project-constitution
    ├── templates/        项目卡与运行时文件模板
    └── optional/         未获批的可选条款，默认不加载
```

发布用 git tag `prompts-vX.Y.Z`。用户侧的副本在 `$ULTRACODE_HOME/prompts-src`，是稀疏、浅层的 git clone。

## 为什么 `.agents/` 仍然保留

| 候选 | 问题 |
|---|---|
| 只在 UltraCode 内读规范 | 团队里没装 UltraCode 的人读不到规范，项目就失去了可移植性 |
| `.claude/`、`.cursor/`、`.opencode/` | 厂商私有目录，跨工具规范放进去会被误解为只服务某一家 |
| `vendor/` | 那是第三方代码的位置，这份规范是项目自己的政策 |
| `.agents/` | 与 `AGENTS.md` 同名同源，跨厂商中性 |

`.agents/` 只保留内核正文与四份 playbook。`project-constitution` 技能和项目模板都不复制进项目。

## 接入与升级

以 `project-constitution` 技能为准。它从本地规范包复制，不再从网络克隆其他仓库，也不保留内层 `.git`。

接入后的结构：

```text
项目根/
├── .agents/
│   ├── AGENTS.md         内核正文副本
│   └── playbooks/        design-research、ui-review、office、solo-vs-team
├── AGENTS.md             项目卡，第一行指向规范
├── CLAUDE.md             软链 → AGENTS.md
├── GEMINI.md             软链 → AGENTS.md
├── README.md
└── src/
```

## 软链的方向

`CLAUDE.md` 与 `GEMINI.md` 指向根目录的 `AGENTS.md`，这样先读项目卡，再按指针读内核。根目录 `AGENTS.md` 使用真实文件，在 Windows 上不需要符号链接权限。两个厂商入口的软链使用相对路径，仓库移动后仍然有效。

## 家目录入口

工作不在任何 git 仓库里时（临时脚本、办公文件、调研草稿），才需要家目录入口。UltraCode 不再在家目录创建软链。外部工具需要的全局入口，由 `ultracode prompts export` 生成独立文件，不再链接到其他仓库。

## 检查清单

- [ ] `.agents/AGENTS.md` 与 `.agents/playbooks/` 存在，且没有多余文件
- [ ] `git ls-files -s .agents | grep -c ^160000` 输出 0
- [ ] 根目录 `AGENTS.md` 第一行指向规范
- [ ] `readlink CLAUDE.md` 与 `readlink GEMINI.md` 都输出 `AGENTS.md`
- [ ] 项目卡里的命令、目录表、授权信息符合实际

`.agents/` 跟着代码一起提交、评审和回滚，不进 `.gitignore`。
