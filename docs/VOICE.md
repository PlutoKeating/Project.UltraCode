# 终端听写

**按住空格说话，文字就会出现在光标处。** 整次听写没有固定时限。松开补完尾句，按 Esc 停止并保留已显示的文字。短按照常输入空格，按 Enter 才发送。

## 第一次使用

UltraCode 1.6.0 已在 OpenCode 2.6.7 上验证。已有用户运行 `ultracode upgrade` 并重启终端客户端。单独切换 OpenCode 版本后，执行 `ultracode sync` 重新同步插件。

1. 第一次按住空格再松开，或输入 `/voice`。选择音频去向和模型，选好一次就会记住。升级会沿用原选择。
2. 把光标放在草稿开头、中间或结尾，按住空格。看到 **Listening** 或 **REC** 即可说话。本机模式会边听边修订当前句。OpenCode 模式在按住期间分段发送，收到一段就插入一段，可能按段计费。
3. 松开就停麦。**Preparing…** 或 **Transcribing…** 表示尾句还在处理。等听写状态消失即可按 Enter 发送。用 `/voice` 更换模型或选 **Off** 恢复普通的连续空格。

| 选择 | 要准备什么 | 音频去向 |
| --- | --- | --- |
| **On this device** | 已有的 GPU 版 `whisper-cli` 和多语 GGML 权重 | 运行终端客户端的机器上的本地进程。按下 Enter 后，转写文字才随消息发送 |
| **Through OpenCode** | 在 OpenCode 2.6.0 及以上版本启用转写模型或支持音频输入的聊天模型，再从列表选一个 | 当前 OpenCode 服务及所选提供方，可能离开本机、产生费用。该接口不控制提供方分配的硬件 |

2.3.2–2.5.x 的终端可选本机模式。没有可选模型时，先在 OpenCode 中连接提供方或改选本机。插件不替用户选择云服务，不会把本机失败的录音转交给另一条路径。插入后，文字跟随宿主已有的草稿、撤销和提交规则。

### 松开后没有文字

UltraCode 1.5.0 的 `No speech detected` 同时用于录音电平不足和模型返回空文本。麦克风有信号时，先用 `/voice` 核对所选模型。支持音频输入的聊天模型可能返回空字符串。优先选择 **Transcription** 分组里的专用模型，或使用本机模式。

从 1.6.0 起，录音电平与转写响应分别检查。模型跟不上时，较宽的终端会用 `pending` 显示尚未处理完的段数。某个完整段落没有返回文字且没有预览可保留时，本次听写提醒一次，仍会继续接收下一段。

| 提示 | 处理方法 |
| --- | --- |
| `No audio from microphone`、`Recording too short` 或 `Microphone too quiet` | 分别检查默认输入设备、按住空格的时长、麦克风音量。这些录音没有交给模型。 |
| `Model returned no text` 或 `Local model returned no text` | 模型已处理请求但没有返回可插入的文字。看到 **Listening** 再说完整的一句。若仍复现，用 `/voice` 选择适合当前语言的模型。 |
| `Voice authentication failed` | 在 OpenCode 中用 `/connect` 核对所选提供方的登录与访问权限。列表中的模型仍可能需要单独授权。 |
| `OpenCode transcription failed` 或 `Invalid OpenCode transcription response` | 检查服务连通性、版本及所选模型。后者表示响应缺少有效的 `text` 字段。 |
| `Transcription timed out` | 单段转写未在 120 秒内完成。已上屏的内容保留，未完成的转写停止。检查网络或本机模型速度。 |

### 准备本机听写

使用 [whisper.cpp 1.9.6 的 GPU 构建说明](https://github.com/ggml-org/whisper.cpp/blob/v1.9.6/README.md#nvidia-gpu-support)和[多语模型表](https://github.com/ggml-org/whisper.cpp/blob/v1.9.6/models/README.md)。NVIDIA 可用 CUDA，AMD 可用 HIP，跨厂商可用 Vulkan，macOS 可用 Metal。安装包须包含对应后端及其动态库。中文可选 [ggml-large-v3-turbo-q5_0.bin](https://huggingface.co/ggerganov/whisper.cpp/blob/main/ggml-large-v3-turbo-q5_0.bin)，文件约 547 MiB。带 `.en` 的模型只支持英语。

**On this device** 会预填 PATH 上的 `whisper-cli`。有多个版本时可改填可信的 GPU 版绝对路径。下一步填本地 `.bin` 文件路径，支持 `~/`。选好加速方式后会检查引擎。UltraCode 不内置引擎和模型权重，安装、启动及听写时均不会自动下载它们。

- 默认 **GPU only**。能识别设备类型时先尝试有独立显存的显卡，再试共享内存的集成 GPU。没有通过验证的 GPU 就停下并提示。
- 只有选 **GPU first**，所有候选 GPU 初始化失败后才以 `--no-gpu` 尝试 CPU，并在使用时提示。已把音频交给某个设备后，失败不会在另一个设备上重放。
- 首次确认设备和切换设备时会显示设备名称或后端编号。选不到显卡时，检查构建选项、驱动、剩余显存与用户设置的设备可见范围。模型过大可换较小的量化权重。
- GPU 模式仍需主内存存放音频和工作数据。[统一内存](https://developer.apple.com/documentation/metal/mtldevice/hasunifiedmemory)架构的 GPU 与 CPU 共享物理内存。[Metal 后端](https://github.com/ggml-org/whisper.cpp/blob/v1.9.6/ggml/src/ggml-metal/ggml-metal-device.m#L1118-L1139)使用系统默认设备，无法保证多显卡 Mac 上手动指定独显。

麦克风和 GPU 都属于运行 TUI 进程的系统。连接远程 OpenCode 服务时，在本机运行客户端可以使用本机设备。通过 SSH 登录后在远端运行 TUI，需要远端能访问录音设备。WSL、容器、无桌面环境也需要可用的音频输入。

## 交互边界

- 支持首页、会话提示框和原生问题的自填答案。仅处理当前终端中明确标记的编辑器。通用弹窗可能接收密钥，Shell、权限确认、选择列表和其他应用保留原按键。
- 支持上报重复和松键的终端收到松键就收尾。如果松键事件丢失，末次重复后 2 秒照常补尾。普通终端根据重复间隔判断松手，末次重复后约 190–360 毫秒停麦。关闭自动重复、重复过慢、网络抖动过大时，可能只输入空格。普通终端也无法完全区分手动连续敲击和同节奏的按键重复。
- 录音和收尾时按 Esc、改写草稿、移动光标、切换会话或失焦都会停止后续写入，已上屏的文字留在草稿里。已发送的音频无法撤回。等待期间按 Enter 不会误发半句。原生撤销按编辑操作生效，可能退回较早的预览。
- 桌面继续用 [OpenCode 的 Hex 集成](https://github.com/anomalyco/opencode/blob/v2.6.7/packages/desktop/apps/desktop/src/session/composer/dictation.rs)，Web 端没有这个桌面进程。

## 设计依据

[Claude Code 的操作说明](https://code.claude.com/docs/en/voice-dictation)给出长按、松开、原位插字和手动发送的参照。[Copilot CLI 的本地语音流程](https://docs.github.com/en/copilot/how-tos/copilot-cli/use-copilot-cli/voice-input)说明可以把首次准备模型和日常听写分开。这里采用终端内一个手势、首次选定音频目的地的方案。

| 候选 | 值得复用的部分 | 影响选型的限制 |
| --- | --- | --- |
| [opencode-voicer](https://github.com/alexpozdnyakof/opencode-voicer/blob/eb3d31987c21d3d71f1d492f17284132d7dbd2cc/src/tui.ts#L233-L326) | 直接监听按住与松开 | 限空草稿，短按和开麦时机不适合正文编辑 |
| [opencode-tui-voice-input](https://github.com/anup2k13/opencode-plugins/blob/a2c0d9642572b9ed6e0cd13036b67fdcb79ed6ac/opencode-tui-voice-input/src/audio/native.ts) | 直接在 OpenTUI 采集 | F4 两次切换，绑定额外识别运行时 |
| [opencode-voice](https://github.com/ihxnnxs/opencode-voice/blob/82b4dc8da12f549a6612999139066f46fa32ec30/index.js#L1003-L1027) | V2 插件接入 | 追加到末尾的路径不能保证光标位置，另需录音程序 |
| [opencode-dictation](https://github.com/Smartulf123/opencode-dictation/blob/394d96b13c58d90b9f910b57d7476b086a62a367/src/core/inline.ts) 与 [opencode-voice-dictation](https://github.com/evious/opencode-voice-dictation/blob/ff811bfe9cddf86af44ae91b74a1f86fd5d48633/src/tui/insert.ts) | 插入和取消的边界 | 切换式交互、自动发送或剪贴板路径会改变输入习惯 |
| [OpenTUI 录音](https://opentui.com/docs/application-apis/audio-capture/) + [OpenCode 转写接口](https://github.com/anomalyco/opencode/blob/v2.6.7/packages/core/src/plugin/skill/opencode/api/generate/transcription.md) | 宿主已提供采集、转写模型和鉴权 | 需处理长按和光标，实验接口没有选显卡的参数 |

实现复用 Bun TUI 插件、OpenTUI 编辑器和音频流。OpenCode 负责所选提供方的请求。插件只长期保存用户选择，转写请求不拼接会话内容。

### 连续录音与逐段上屏

[whisper-cli 从 stdin 读到 EOF](https://github.com/ggml-org/whisper.cpp/blob/v1.9.6/examples/common-whisper.cpp#L98-L120)，[OpenCode 的转写接口](https://github.com/anomalyco/opencode/blob/v2.6.7/packages/core/src/plugin/skill/opencode/api/generate/transcription.md)每次接收一段音频。[whisper-stream 示例](https://github.com/ggml-org/whisper.cpp/blob/v1.9.6/examples/stream/stream.cpp#L251-L275)在处理过慢时会清理积压的输入。UltraCode 让 OpenTUI 保持单个采集流，转写在独立的异步队列中按顺序进行。整次长按不设时长上限，单段解码时长和网络延迟会影响上屏速度。

- **采集与切分**。16 kHz 单声道 PCM16 WAV，每 20 毫秒检查能量变化，优先在停顿处分段。长句或识别积压时，最迟每 28 秒切一次。边界处再等 160 毫秒。如果这时松手，就把过短的尾音并回上一段，避免单独解码[过短音频](https://github.com/ggml-org/whisper.cpp/blob/v1.9.6/src/whisper.cpp#L7042-L7050)。纯静音和过短点击会被过滤。环境噪声仍可能进入录音，持续讲话时强制切分也可能切在词中。
- **本机预览**。参考 [Whisper-Streaming](https://aclanthology.org/2023.ijcnlp-demo.3.pdf#page=2) 的重复解码和[部分结果修订](https://docs.aws.amazon.com/transcribe/latest/dg/streaming-partial-results.html)，模型空闲且发声足够时，最短每 1.6 秒重解当前片段。只修订当前片段，完整段落按顺序定稿。相邻段落中重复的词保留。预览超时或失败只跳过该次预览，保留音频供完整段落识别。
- **OpenCode 分段**。模型空闲时优先在停顿处发送，连续发声约 6 秒后也会切分。只发送互不重叠的段落，每段一次请求。每个请求返回完整文本，没有逐字回调。
- **积压**。优先处理完整段落。超过 4 个未完任务时，后续 WAV 由 Bun 内置 SQLite 的[临时表](https://www.sqlite.org/tempfiles.html#temp_databases)管理，可能使用系统临时磁盘。取出即删除对应记录，任务结束或取消时关闭临时库。系统临时目录不可写时提示并改用内存。若解码持续慢于录音，等待时间和存储占用也会随之增长。

### 终端兼容性

[Kitty 键盘协议](https://sw.kovidgoyal.net/kitty/keyboard-protocol/#report-all-keys-as-escape-codes)将事件类型和普通可打印键的上报分开。[OpenCode 设置](https://github.com/anomalyco/opencode/blob/v2.6.7/packages/tui/src/app.tsx#L259-L266)、[开发者对终端按键编码的实测](https://blog.fsck.com/agent-blog/2026/02/26/terminal-keyboard-protocol/)和 [tmux 关于松键转发的讨论](https://github.com/tmux/tmux/pull/4912)都说明不能依赖全局改写终端模式。参考 [gentle-shell 的重复节奏判定](https://github.com/Gentleman-Programming/gentle-shell/blob/6c1f9e55098bebd624d60f48755ea3061fe0dc68/lib/voice-push-to-talk.ts#L37-L54)，短按先由宿主处理，确认长按后只回收本次产生且逐字匹配的空格。

[上游 prompt.append](https://github.com/anomalyco/opencode/blob/v2.6.7/packages/tui/src/component/prompt/index.tsx#L372)会移到末尾。[编辑器](https://github.com/anomalyco/opentui/blob/v0.9.18/packages/core/src/renderables/EditBufferRenderable.ts#L273-L295)的光标偏移量按显示单元计数，不能用来直接切 JS 字符串。旧版编辑器缺少直接的偏移转换方法时，用 `getTextRange` 读取光标前的文本来计算索引。确认长按后按逻辑行列删除本次产生的空格，再调用原编辑器的 `insertText`，保留折叠粘贴、附件与撤销记录。

### 本机加速与验证

OpenCode 提供的转写接口没有设备选择参数。本机模式单独启动用户选择的 [whisper-cli](https://github.com/ggml-org/whisper.cpp/blob/v1.9.6/examples/cli/cli.cpp#L1096-L1186)，长按成立后并行采集和初始化，松手时先停麦。一个进程处理一个 WAV，处理完才预热下一个进程。日常不需要常驻服务。首次加载权重、编译 GPU 着色器可能延长首句等待时间。

1. 可用时并行运行 `vulkaninfo --summary` 和 `nvidia-smi`，结果缓存 30 秒。保留用户已有的设备掩码。按 UUID 匹配同型号 NVIDIA 显卡，在可辨认的同类设备里优先空闲显存较多的卡。使用 [Vulkan 的可见设备顺序](https://github.com/ggml-org/whisper.cpp/blob/v1.9.6/ggml/src/ggml-vulkan/ggml-vulkan.cpp#L5569-L5588)和 CUDA UUID 列表，不把系统设备编号直接交给 `--device`。
2. 工具缺失时由引擎枚举。按 [ggml 的 GPU 序号](https://github.com/ggml-org/whisper.cpp/blob/v1.9.6/src/whisper.cpp#L1278-L1346)试设备，排除识别出的软件渲染器。当 Vulkan 列表覆盖全部 GPU，且第一项是核显、后面还有独显时，收到设备列表就结束首次探测，让独显先加载模型。对照 [Buzz 的静默 CPU 回退报告](https://github.com/chidiwilliams/buzz/issues/1443)，要求日志中同一 GPU 被识别、分配了非零的模型缓冲区且解码器完成初始化。只看到声明使用 GPU 的日志不够。引擎日志格式变化可能导致拒绝识别。
3. 只把 WAV 写入已验证子进程的标准输入。使用参数数组，不经 Shell，不向子进程传递提供方凭据。仅提取 [JSON 响应的 transcription 数组](https://github.com/ggml-org/whisper.cpp/blob/v1.9.6/examples/cli/cli.cpp#L709-L750)中的正文。含诊断信息的无效输出不会进入草稿。

另外对照了 [sherpa-onnx 的回退逻辑](https://github.com/k2-fsa/sherpa-onnx/blob/v2.0.4/sherpa-onnx/csrc/session.cc#L653-L713)和 [transcribe.cpp 的 TypeScript 运行时支持](https://github.com/handy-computer/transcribe.cpp/blob/v0.6.0/bindings/typescript/README.md#L343-L354)。前者部分后端会回退到 CPU，后者记录了 Bun 加载原生绑定时的稳定性问题。独立进程便于在发送任何音频之前核验设备，也无需给每个平台分发新的原生插件。

### 回归验证

`bun test packages/installer/tests/voice*.test.ts` 覆盖短按、按键积压、失焦、模型切换、光标和草稿变化、录音清理、设备排序、CPU 回退与 SDK 请求。跨两分钟的合成音频验证逐个采样不重不漏，并覆盖极短尾音、慢模型积压、预览超时和中途空返回。SDK 使用固定版本的真实客户端和模拟 HTTP 响应。社区报告的[转写期间吞空格](https://github.com/anthropics/claude-code/issues/37020)、[连续听写漏空格](https://github.com/anthropics/claude-code/issues/41697)和 [WSL 麦克风不可用](https://github.com/anthropics/claude-code/issues/41892)是回归场景。

在隔离 Linux 环境的官方 2.6.7 终端中验证了空框、中文行中、连续空格、组合字符、折叠粘贴、撤销和问答。在 2.3.2、2.4.5、2.5.1、2.6.0、2.6.4、2.6.6 和 2.6.7 上用虚拟音频源验证真实采集与 WAV 格式，测试引擎模拟返回文本。Vulkan 初始化用上游[无权重测试文件](https://github.com/ggml-org/whisper.cpp/blob/v1.9.6/models/README.md#L65-L69)，不发送音频。这些验证不衡量真实模型的延迟或识别质量。

另外用 OpenCode 2.6.7、whisper.cpp 1.9.6、RTX 4060 Laptop 和多语 large-v3-turbo Q5 实测。经虚拟输入播放 [FunASR 公开中文样音](https://github.com/modelscope/FunASR/blob/d5d8c1698c01560028c098939fe6d54d38022fa9/runtime/funasr_api/asr_example.wav)，分别保留原停顿和截取 0.9–5.2 秒连续循环，核对按住时有文字、跨过一分钟继续采集、松手后光标位于新增文字末尾且没有自动发送。固定样音用于验证交互与片段衔接，日常听写准确率受口音、噪声和模型影响。
