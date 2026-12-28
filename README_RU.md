<div align="center">

<a href="https://ultracode.plutokeating.beer/ru/">
  <img src="./docs/assets/ru/hero-banner.svg" alt="UltraCode v1.6.0 — Опишите цель. Получите проверенный результат." width="100%" />
</a>

<br />

[![Релиз](https://img.shields.io/badge/%D0%A0%D0%B5%D0%BB%D0%B8%D0%B7-v1.6.0-ffffff?style=flat-square&labelColor=0a0a0a)](https://github.com/PlutoKeating/Project.UltraCode/releases/latest)
[![Сайт](https://img.shields.io/badge/%D0%A1%D0%B0%D0%B9%D1%82-ultracode.plutokeating.beer-bae6fd?style=flat-square&labelColor=0a0a0a)](https://ultracode.plutokeating.beer/ru/)
[![Платформы](https://img.shields.io/badge/%D0%9F%D0%BB%D0%B0%D1%82%D1%84%D0%BE%D1%80%D0%BC%D1%8B-macOS%20%7C%20Linux%20%7C%20Windows-d4d4d4?style=flat-square&labelColor=0a0a0a)](https://ultracode.plutokeating.beer/ru/docs/install-desktop/)
[![Собрано на](https://img.shields.io/badge/%D0%A1%D0%BE%D0%B1%D1%80%D0%B0%D0%BD%D0%BE%20%D0%BD%D0%B0-UltraCode%20v1.0.0-e5a03d?style=flat-square&labelColor=0a0a0a)](https://github.com/PlutoKeating/Project.UltraCode/releases/tag/v1.0.0)
[![Сборка](https://img.shields.io/github/actions/workflow/status/PlutoKeating/Project.UltraCode/ci.yml?branch=main&style=flat-square&label=%D0%A1%D0%B1%D0%BE%D1%80%D0%BA%D0%B0&labelColor=0a0a0a)](https://github.com/PlutoKeating/Project.UltraCode/actions/workflows/ci.yml)

[English](README.md) · [简体中文](README_ZH.md) · [العربية](README_AR.md) · [Français](README_FR.md) · **Русский** · [Español](README_ES.md)

[Официальный сайт](https://ultracode.plutokeating.beer/ru/) • [Установка и запуск](https://ultracode.plutokeating.beer/ru/docs/install-desktop/) • [Роли и процесс](https://ultracode.plutokeating.beer/ru/docs/roles-and-workflow/) • [Справочник CLI](https://ultracode.plutokeating.beer/ru/docs/controls-and-maintenance/)

</div>

**UltraCode (`v1.6.0`)** — это неинвазивная, независимая от провайдеров и моделей надстройка **Goal Engineering** поверх официального **OpenCode V2** для **macOS, Linux и Windows**, охватывающая **терминал (TUI), десктопное приложение, веб-интерфейс и мобильные устройства**.

Вместо поспешных догадок и потери контекста на длинных задачах UltraCode заранее уточняет ключевые развилки карточками выбора, распределяет задачи между профильными фоновыми агентами, проверяет вёрстку и сценарии в реальном браузере Chromium и сохраняет прогресс в репозитории.

> [!NOTE]
> **Разработка на собственном стеке:** релиз UltraCode `v1.3.0` (включая поддержку OpenCode `v2.4+`, устойчивые контрольные точки этапов и систему контроля апстримов) разработан и собран с помощью **UltraCode `v1.0.0`**.

## Обзор

<div align="center">
  <img src="./docs/assets/ru/workflow-comparison.svg" alt="Сравнение обычного ИИ-чата и процесса UltraCode" width="100%" />
</div>

### Ключевые возможности

- **Команда `ultracode`** передаёт параметры и подкоманды OpenCode. Установщик и `ultracode upgrade` устанавливают или обновляют официальный OpenCode V2 (минимальная версия `v2.3.2`).
- **Синхронизация на всех платформах**: встроенный пакет плагина `ultracode-conversation` синхронизирует режимы в реальном времени между Server RPC, палитрой команд TUI, OpenCode Desktop (быстрая капсула над полем ввода с паузой, продолжением и очисткой цели в один клик и страница `Settings → UltraCode`) и веб/мобильным клиентом (`/goal`, `/review`, `/setup-models`, `/approvals` и `/direction`).
- **Две основные роли + пять профильных экспертов**: переключайтесь напрямую по `Shift+Tab` между `UltraBuild` (сквозная реализация) и `UltraPlan` (планирование только для чтения), которым автоматически помогают `librarian`, `architect`, `implementer`, `reviewer` и `visual-evaluator` (с опциональной привязкой моделей к ролям через `ultracode setup-models`).
- **Движок целей с проверкой доказательств**: объединяет `/goal` и этапы сессии с детерминированными шлюзами приёмки и сохранением цели после сжатия контекста, безопасно ставит работу на паузу при прерывании или перезапуске и включает `ultracode ralph run` (`--worktree`, `--init`).
- **Бережная интеграция и чистое удаление**: не изменяет официальные бинарные файлы OpenCode, не читает ваши API-ключи, сохраняет комментарии JSONC и пользовательские навыки.

<div align="center">
  <img src="./docs/assets/ru/roles-topology.svg" alt="Основные роли UltraBuild и UltraPlan и 5 фоновых экспертов" width="100%" />
</div>

## Быстрый старт

**UltraCode 1.6.0 поддерживает OpenCode и SDK плагинов версии `2.6.7`.** Чтобы обновить установленную версию, выполните `ultracode upgrade`. Если вы отдельно сменили версию OpenCode, выполните `ultracode sync` для выбора подходящего формата плагина. Затем перезапустите клиент. Настольное приложение может запросить разрешения. Для графических плагинов в браузере и на удалённых серверах нужен OpenCode 2.6.6 или новее.

### 1. Установка одной строкой

**macOS / Linux**:

```bash
curl -fsSL https://ultracode.plutokeating.beer/install.sh | bash
```

**Windows (PowerShell)**:

```powershell
irm https://ultracode.plutokeating.beer/install.ps1 | iex
```

> [!TIP]
> Предварительная установка Node.js, Bun или OpenCode не требуется: если официальный OpenCode V2 отсутствует, скрипт автоматически установит его из официального канала.

### 2. Запуск в удобном интерфейсе

```bash
ultracode           # Открыть терминальный интерфейс в текущей папке
ultracode desktop   # Запустить OpenCode Desktop (или скачать официальный установщик)
ultracode pair      # Сгенерировать ссылку и QR-код для браузера или телефона
```

- **Переключение ролей**: нажмите `Shift+Tab` для переключения между `UltraBuild` (по умолчанию) и `UltraPlan` (только планирование).
- Чтобы настроить **[диктовку в терминале](https://ultracode.plutokeating.beer/ru/docs/install-terminal/#удерживайте-пробел-для-диктовки)**, зажмите и отпустите пробел в поле ввода. Выберите **On this device (recommended)**, чтобы UltraCode сам скачал и проверил движок и многоязычную модель Whisper Turbo (около 547 МиБ для модели). Можно также выбрать **Existing cloud service** и указать модель в OpenCode. Провайдер может брать плату за каждый фрагмент аудио. После настройки удерживайте пробел и говорите. Текст появляется у курсора, фиксированного лимита времени нет. Отпустите пробел для завершения фразы. `Esc` останавливает диктовку и сохраняет видимый текст. Сообщение отправляется только по `Enter`. Настройки доступны в `/voice`.
- **Живые переключатели**: управляйте **одобрением команд** (по умолчанию `auto`) и **вопросами по направлению** (по умолчанию `manual`) через капсулу `UltraCode` в Desktop, `Settings → UltraCode`, палитру команд TUI или команды `/approvals` и `/direction` в браузере и на телефоне.

## Справочник команд CLI

| Команда | Описание |
| --- | --- |
| `ultracode [args...]` | Запуск OpenCode с прямой передачей всех аргументов, путей и подкоманд |
| `ultracode desktop` | Запуск официального OpenCode Desktop или загрузка установщика для вашей ОС |
| `ultracode pair [--remote]` | Подключение браузера или мобильного устройства по ссылке и QR-коду |
| `ultracode setup-models` | Опциональная привязка разноуровневых моделей к профильным ролям |
| `ultracode upgrade` | Совместное обновление OpenCode V2 и UltraCode с синхронизацией настроек |
| `ultracode sync` | Идемпотентная синхронизация конфигурации, плагина, ролей и рантайма |
| `ultracode doctor` | Быстрая диагностика окружения без единого вызова ИИ-моделей |
| `ultracode ralph run <goal>` | Запуск изолированного цикла Ralph в выделенном связанном рабочем дереве Git |
| `ultracode uninstall --yes` | Чистое удаление UltraCode с сохранением ваших настроек и резервных копий |

## Структура репозитория

```text
Project.UltraCode/
├── packages/
│   ├── installer/      # Единый CLI ultracode, слияние JSONC и кросс-компиляция под 6 платформ
│   ├── plugin-gui/     # GUI-плагин для OpenCode Desktop (быстрая капсула и страница настроек)
│   └── config/         # Роли OpenCode, плагин синхронизации Server/TUI/RPC и шаблоны Ralph
├── scripts/            # Скрипты установки (install.sh, install.ps1) и генератор SVG/OG на 6 языках
├── website/            # Официальный сайт и документация на Astro + Starlight (6 языков)
└── docs/               # Архитектура, API, быстрый старт, деплой в Cloudflare и SVG на 6 языках
```

## Локальная проверка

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
> Все автоматические тесты выполняются во временных изолированных директориях с заглушками — без обращения к реальным моделям и без чтения личных ключей.

## Документация

- **Официальный сайт и руководства** ([English](https://ultracode.plutokeating.beer) · [简体中文](https://ultracode.plutokeating.beer/zh/) · [العربية](https://ultracode.plutokeating.beer/ar/) · [Français](https://ultracode.plutokeating.beer/fr/) · [Русский](https://ultracode.plutokeating.beer/ru/) · [Español](https://ultracode.plutokeating.beer/es/))
- [Быстрый старт](https://ultracode.plutokeating.beer/ru/docs/install-desktop/) · [Инженерия целей](https://ultracode.plutokeating.beer/ru/docs/goal-engineering/) · [Роли и эксперты](https://ultracode.plutokeating.beer/ru/docs/roles-and-workflow/) · [Управление и CLI](https://ultracode.plutokeating.beer/ru/docs/controls-and-maintenance/) · [FAQ](https://ultracode.plutokeating.beer/ru/docs/faq/)
- Индекс для ИИ-агентов: [`llms.txt`](https://ultracode.plutokeating.beer/llms.txt) · [`llms-full.txt`](https://ultracode.plutokeating.beer/llms-full.txt)
