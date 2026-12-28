# 快速开始

## 1. 一条命令安装

无需预先安装任何依赖——如果当前机器尚未安装官方 OpenCode V2（最低 `v2.3.2`），安装脚本会自动通过官方渠道完成安装或更新。

**macOS / Linux**：

```bash
curl -fsSL https://ultracode.plutokeating.beer/install.sh | bash
```

**Windows（PowerShell）**：

```powershell
irm https://ultracode.plutokeating.beer/install.ps1 | iex
```

安装完成后终端会显示极简就绪提示：

```text
UltraCode 1.6.0

✓ Ready

  ultracode
  ultracode desktop
  ultracode pair
```

## 2. 验证环境（零模型调用）

UltraCode 1.6.0 已在 OpenCode 2.6.7 上验证。已有用户运行 `ultracode upgrade` 升级。单独切换 OpenCode 版本后，运行 `ultracode sync` 并重启客户端。桌面端按提示确认插件权限，Web 和远程桌面的图形插件需要 2.6.6 或更高版本。

```bash
ultracode version
ultracode doctor
```

## 3. 选择你喜欢的使用方式

- **终端（TUI）**：在项目目录直接运行 `ultracode`（所有 `opencode` 参数与子命令均原样支持）。
  - 支持[按住空格听写](VOICE.md)。第一次长按空格再松开，选 **本地语音识别（推荐）**，自动准备引擎和支持中文的 Whisper Turbo 模型（约 547 MiB），优先 GPU。也可选 **使用已有云端服务**，再选择已启用的 OpenCode 转写模型。按住说话，文字会逐段出现在光标处，没有固定总时长。松手补尾，Esc 停止并保留已显示文字，Enter 发送。OpenCode 模式按住时就会分段发送音频，可能按段计费。用 `/voice` 调整设置。
- **桌面客户端（Desktop）**：运行 `ultracode desktop` 直接打开官方桌面端（若尚未安装，会自动下载并打开当前系统的官方安装包）。
- **网页端与手机端（Web & Mobile）**：运行 `ultracode pair`（远程穿透用 `ultracode pair --remote`），浏览器打开链接或用手机扫码即可接入。

## 4. 1 分钟最小体验示例

在空目录初始化 Git 并运行 `ultracode` 后，直接发送一句话目标：

> “帮我做一个本地离线可用的极简番茄钟网页，包含 25/5 分钟切换、开始/暂停/重置和桌面+移动端自适应；完成后启动本地预览，实际点击所有按钮并用真实浏览器截图做独立视觉检查，确认零控制台报错且界面无溢出后再交给我。”

- 按 `Shift+Tab` 可在默认主角色 `UltraBuild`（总协调与交付）与 `UltraPlan`（只读规划与契约生成）之间切换；长程目标可直接自然对话或运行 `/goal <目标>`，完成后运行 `/review` 触发独立审查；若配置了多档模型，可随时运行 `ultracode setup-models` 或 `/setup-models` 一键绑定分角色推荐模型。
- 在 OpenCode Desktop 点击输入框上方的 **UltraCode** 胶囊（可一键切换双开关，并在存在活动或已暂停目标时查看进度并一键暂停、继续或清除；或进入 **Settings → UltraCode**），在 TUI 命令面板搜索 **UltraCode**，或在网页/手机端输入 `/approvals`、`/direction`、`/goal`，可随时掌控自主推进节奏。

## 5. 日常升级与卸载

一键升级官方 OpenCode 与 UltraCode：

```bash
ultracode upgrade
```

仅重新同步配置：

```bash
ultracode sync
```

无痕卸载（保留你的个人配置与备份）：

```bash
ultracode uninstall --yes
```
