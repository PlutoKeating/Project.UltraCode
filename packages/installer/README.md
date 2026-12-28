# UltraCode Installer & CLI

独立编译、跨平台（Linux / macOS / Windows）、Provider/Model 中立的统一 `ultracode` CLI 与安装器。

## 接口

内置 `apply/sync`、`doctor`、`setup-models`、`upgrade/update/up`、`desktop`、`uninstall`、`ralph`、`version`、`help` 以及内部 `_mcp`；其余所有参数与子命令直接透传至官方 `opencode`。

切换官方 OpenCode 版本后使用 `ultracode sync` 选择对应的图形插件，再用 `ultracode doctor` 检查入口和注册表。UltraCode 1.6.0 已在 OpenCode 2.6.7 上验证。兼容格式和权限见[安装器架构](docs/ARCHITECTURE.md)。

`apply` 和 `sync` 同步[终端听写](../../docs/VOICE.md)脚本。升级后重启终端客户端即可沿用原有选择，用 `/voice` 切换。按住空格持续听写，松开收尾。OpenCode 模式在按住时就分段提交给已选模型。本机模式需要 `whisper-cli` 和 GGML 模型文件，支持边说边修订。安装器不下载或删除这些外部文件。[听写排障](../../docs/VOICE.md#松开后没有文字)说明如何区分录音不足、模型返回空文本和提供方鉴权失败。

## 验证

```bash
bun install --cwd ../plugin-gui
bun run --cwd ../plugin-gui build
bun install
bun test
bun run check
bun run build
./dist/ultracode-current version
```

测试使用临时目录与伪 OpenCode，不调用真实模型。`ULTRACODE_SKIP_RUNTIME` 与 `ULTRACODE_SKIP_BROWSER` 仅用于测试。

详细设计见 [ARCHITECTURE](docs/ARCHITECTURE.md)。
