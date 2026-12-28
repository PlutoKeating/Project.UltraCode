<div align="center">

<a href="https://ultracode.plutokeating.beer">
  <img src="./docs/assets/en/hero-banner.svg" alt="UltraCode v1.7.0 — State the Goal. Ship Verified Work." width="100%" />
</a>

<br />

[![Release](https://img.shields.io/badge/Release-v1.7.0-ffffff?style=flat-square&labelColor=0a0a0a)](https://github.com/PlutoKeating/Project.UltraCode/releases/latest)
[![Website](https://img.shields.io/badge/Website-ultracode.plutokeating.beer-bae6fd?style=flat-square&labelColor=0a0a0a)](https://ultracode.plutokeating.beer)
[![Platforms](https://img.shields.io/badge/Platform-macOS%20%7C%20Linux%20%7C%20Windows-d4d4d4?style=flat-square&labelColor=0a0a0a)](https://ultracode.plutokeating.beer/docs/install-desktop/)
[![Provenance](https://img.shields.io/badge/Built%20with-UltraCode%20v1.0.0-e5a03d?style=flat-square&labelColor=0a0a0a)](https://github.com/PlutoKeating/Project.UltraCode/releases/tag/v1.0.0)
[![CI](https://img.shields.io/github/actions/workflow/status/PlutoKeating/Project.UltraCode/ci.yml?branch=main&style=flat-square&label=CI&labelColor=0a0a0a)](https://github.com/PlutoKeating/Project.UltraCode/actions/workflows/ci.yml)

**English** · [简体中文](README_ZH.md) · [العربية](README_AR.md) · [Français](README_FR.md) · [Русский](README_RU.md) · [Español](README_ES.md)

[Official Website](https://ultracode.plutokeating.beer) • [Install & Start](https://ultracode.plutokeating.beer/docs/install-desktop/) • [Architecture](docs/ARCHITECTURE.md) • [CLI Reference](docs/API.md)

</div>

**UltraCode (`v1.7.0`)** is a non-invasive, provider- and model-neutral **Goal Engineering** layer built on official **OpenCode V2** across **macOS, Linux, and Windows** — spanning **Terminal (TUI), Desktop App, Web, and Mobile**.

Instead of guessing early or drifting halfway through multi-step tasks, UltraCode clarifies open requirements upfront with structured choice cards, delegates work across specialized background agents, inspects rendered UI in a real Chromium browser, and saves durable handoffs inside your repository.

> [!NOTE]
> **Self-hosted engineering provenance:** UltraCode `v1.3.0` — including its OpenCode `v2.4+` runtime alignment, durable milestone checkpoints, and upstream stewardship canary — was developed and built with **UltraCode `v1.0.0`**.

## Overview

<div align="center">
  <img src="./docs/assets/en/workflow-comparison.svg" alt="Standard AI Chat vs UltraCode Workflow" width="100%" />
</div>

### Key Capabilities

- **The `ultracode` command** forwards OpenCode flags and subcommands. The installer and `ultracode upgrade` install or update OpenCode V2 (minimum `v2.3.2`).
- **Every Surface Synchronized**: Embedded `ultracode-conversation` plugin syncing live state across Server RPC, TUI Command Palette, OpenCode Desktop (`ComposerPill` with live Goal progress, Pause / Resume / Clear controls & `Settings → UltraCode`), and Web/Mobile (`/goal`, `/review`, `/setup-models`, `/approvals`, and `/direction`).
- **Two Primary Roles + Five Specialists**: Cleanly replaces overlapping stock `Build`/`Plan` modes so `Shift+Tab` switches directly between `UltraBuild` (end-to-end delivery) and `UltraPlan` (read-only planning & sprint contracts), backed automatically by `librarian`, `architect`, `implementer`, `reviewer`, and `visual-evaluator` (with optional multi-tier model pairing via `ultracode setup-models` or `/setup-models`).
- **Evidence-Gated Goal Engine & Handoffs**: Unified `/goal` and session milestones backed by deterministic workspace verification gates, compaction-safe goal anchoring, and stall circuit breakers; pauses cleanly on interrupts or restarts, and includes a cross-platform TypeScript `ultracode ralph run` runner (`--worktree`, `--init`).
- **Strictly Additive & Reversible**: Never patches official OpenCode binaries, never reads or transmits your API keys, preserves existing JSONC comments and custom skills, and uninstalls cleanly.

<div align="center">
  <img src="./docs/assets/en/roles-topology.svg" alt="UltraBuild and UltraPlan primary roles plus 5 background specialists" width="100%" />
</div>

## Getting Started

**UltraCode 1.7.0 supports OpenCode and its plugin SDK at version `2.6.7`.** To upgrade an existing installation, run `ultracode upgrade`. If you switch OpenCode versions separately, run `ultracode sync` to select the matching plugin. Restart the client after either change. Desktop may ask for permission. Web and remote GUI plugins require OpenCode 2.6.6 or later.

### 1. One-Line Install

**macOS / Linux**:

```bash
curl -fsSL https://ultracode.plutokeating.beer/install.sh | bash
```

**Windows (PowerShell)**:

```powershell
irm https://ultracode.plutokeating.beer/install.ps1 | iex
```

> [!TIP]
> You do not need to pre-install Node.js, Bun, or OpenCode. If official OpenCode V2 is missing, the installer sets it up automatically from the official release channel.

### 2. Launch on Any Surface

```bash
ultracode           # Open the terminal interface in the current directory
ultracode desktop   # Launch OpenCode Desktop (or download the official installer if missing)
ultracode pair      # Generate a pairing link & QR code for browser or mobile access
```

- **Role Toggle**: Press `Shift+Tab` to switch between `UltraBuild` (default) and `UltraPlan` (read-only planning).
- To **[dictate in the terminal](https://ultracode.plutokeating.beer/docs/install-terminal/#hold-space-to-dictate)**, hold and release Space in a prompt. Choose **On this device (recommended)** to download and verify the engine and multilingual Whisper Turbo model (about 547 MiB for the model). Or choose **Existing cloud service** and select a model in OpenCode. Your provider may charge per audio segment. Once ready, hold Space to speak. Text appears at the cursor with no fixed time limit. Release to finish. `Esc` stops dictation and keeps visible text. Only `Enter` sends the message. Use `/voice` to change settings.
- **Live Autonomy Switches**: Toggle **Command approvals** (`auto` by default) and **Direction questions** (`manual` by default) from the OpenCode Desktop `UltraCode` composer pill, `Settings → UltraCode`, the TUI Command Palette, or `/approvals` and `/direction` on Web and Mobile.

## CLI Reference

| Command | Description |
| --- | --- |
| `ultracode [args...]` | Launch OpenCode with full flag, path, and subcommand passthrough |
| `ultracode desktop` | Open official OpenCode Desktop or download the platform installer |
| `ultracode pair [--remote]` | Pair a browser or mobile client via link and QR code |
| `ultracode setup-models` | Configure optional multi-tier role model preferences |
| `ultracode upgrade` | Update official OpenCode V2 and UltraCode together, then sync |
| `ultracode sync` | Idempotently sync configuration, plugin, roles, and managed runtime |
| `ultracode doctor` | Verify OpenCode version, plugin state, roles, MCP health, and prompt-pack status (zero model calls) |
| `ultracode prompts <action>` | Check, update, roll back, diff overrides, or export the git-distributed prompt pack |
| `ultracode ralph run <goal>` | Run isolated fresh-session Ralph iterations (`--worktree`, `--init`) |
| `ultracode uninstall --yes` | Remove UltraCode cleanly while preserving user configs and backups |

## Repository Structure

```text
Project.UltraCode/
├── prompts/            # Prompt pack (git subtree from Project.Projects; kernel, roles, skills, templates)
├── packages/
│   ├── installer/      # Unified ultracode CLI, JSONC union merger & 6-target standalone builder
│   ├── plugin-gui/     # OpenCode Desktop GUI plugin (ComposerPill & SettingsPage)
│   └── config/         # OpenCode Server/TUI/RPC conversation plugin (prompt text lives in prompts/)
├── scripts/            # Zero-prerequisite installers (install.sh, install.ps1) & 6-locale brand asset generator
├── website/            # Astro + Starlight 6-language website & docs (ultracode.plutokeating.beer)
└── docs/               # Architecture, CLI API, Quick Start, Cloudflare guide & 6-locale SVG/OG assets
```

## Local Verification

```bash
bun install --cwd packages/plugin-gui
bun run --cwd packages/plugin-gui check
bun run --cwd packages/plugin-gui build

bun install --cwd packages/installer
bun test --cwd packages/installer
bun run --cwd packages/installer check
bun run --cwd packages/installer build

bun install --cwd website
bun run --cwd website check
bun run --cwd website build
```

> [!IMPORTANT]
> Automated tests run entirely against isolated temporary directories and local stubs — never invoking live AI models or reading personal credentials.

## Documentation

- **Official Website & Guides** ([English](https://ultracode.plutokeating.beer) · [简体中文](https://ultracode.plutokeating.beer/zh/) · [العربية](https://ultracode.plutokeating.beer/ar/) · [Français](https://ultracode.plutokeating.beer/fr/) · [Русский](https://ultracode.plutokeating.beer/ru/) · [Español](https://ultracode.plutokeating.beer/es/))
- [Architecture Overview](docs/ARCHITECTURE.md) · [CLI & Plugin API](docs/API.md) · [Quick Start](docs/QUICK_START.md) · [Cloudflare Deployment](docs/CLOUDFLARE.md)
- Machine-readable index for AI agents: [`llms.txt`](https://ultracode.plutokeating.beer/llms.txt) · [`llms-full.txt`](https://ultracode.plutokeating.beer/llms-full.txt)
