<div align="center">

<a href="https://ultracode.plutokeating.beer/ar/">
  <img src="./docs/assets/ar/hero-banner.svg" alt="UltraCode v1.7.0 — حدّد الهدف واستلم عملاً مُتحقَّقاً منه" width="100%" />
</a>

<br />

[![الإصدار](https://img.shields.io/badge/%D8%A7%D9%84%D8%A5%D8%B5%D8%AF%D8%A7%D8%B1-v1.7.0-ffffff?style=flat-square&labelColor=0a0a0a)](https://github.com/PlutoKeating/Project.UltraCode/releases/latest)
[![الموقع الرسمي](https://img.shields.io/badge/%D8%A7%D9%84%D9%85%D9%88%D9%82%D8%B9-ultracode.plutokeating.beer-bae6fd?style=flat-square&labelColor=0a0a0a)](https://ultracode.plutokeating.beer/ar/)
[![المنصات](https://img.shields.io/badge/%D8%A7%D9%84%D9%85%D9%86%D8%B5%D8%A7%D8%AA-macOS%20%7C%20Linux%20%7C%20Windows-d4d4d4?style=flat-square&labelColor=0a0a0a)](https://ultracode.plutokeating.beer/ar/docs/install-desktop/)
[![بُنِيَ بمساعدة](https://img.shields.io/badge/%D8%A8%D9%8F%D9%86%D9%90%D9%8A%D9%8E%20%D8%A8%D9%85%D8%B3%D8%A7%D8%B9%D8%AF%D8%A9-UltraCode%20v1.0.0-e5a03d?style=flat-square&labelColor=0a0a0a)](https://github.com/PlutoKeating/Project.UltraCode/releases/tag/v1.0.0)
[![التكامل المستمر](https://img.shields.io/github/actions/workflow/status/PlutoKeating/Project.UltraCode/ci.yml?branch=main&style=flat-square&label=%D8%A7%D9%84%D9%81%D8%AD%D8%B5%20%D8%A7%D9%84%D8%A2%D9%84%D9%8A&labelColor=0a0a0a)](https://github.com/PlutoKeating/Project.UltraCode/actions/workflows/ci.yml)

[English](README.md) · [简体中文](README_ZH.md) · **العربية** · [Français](README_FR.md) · [Русский](README_RU.md) · [Español](README_ES.md)

[الموقع الرسمي](https://ultracode.plutokeating.beer/ar/) • [التثبيت والتشغيل](https://ultracode.plutokeating.beer/ar/docs/install-desktop/) • [الأدوار وسير العمل](https://ultracode.plutokeating.beer/ar/docs/roles-and-workflow/) • [مرجع الأوامر](https://ultracode.plutokeating.beer/ar/docs/controls-and-maintenance/)

</div>

<div dir="rtl">

**UltraCode (`v1.7.0`)** هو طبقة تعزيز غير تدخلية ومحايدة تجاه النماذج والمزوّدين مبنية فوق **OpenCode V2** الرسمي، تركز على **هندسة الأهداف (Goal Engineering)** عبر أنظمة **macOS وLinux وWindows**، وتغطي **الطرفية (TUI) وتطبيق سطح المكتب والويب والهاتف المحمول**.

بدلاً من التخمين المبكر أو فقدان السياق في منتصف المهام المعقدة، يوضّح UltraCode المتطلبات مسبقاً عبر بطاقات اختيار منظّمة، وينسّق العمل بين خبراء متخصصين في الخلفية، ويفحص الواجهات فعلياً داخل متصفح Chromium حقيقي، ويحفظ ملفات التسليم داخل المستودع لاستئناف العمل بسلاسة.

</div>

> [!NOTE]
> **توثيق البناء الذاتي:** تم تطوير وبناء الإصدار الرسمي `UltraCode v1.3.0` (بما يشمل توافق OpenCode `v2.4+` واستمرارية المراحل ومراقبة التحديثات الآلية) بمساعدة **UltraCode `v1.0.0`**.

<div align="center">
  <img src="./docs/assets/ar/workflow-comparison.svg" alt="مقارنة بين الدردشة التقليدية وسير عمل UltraCode" width="100%" />
</div>

<div dir="rtl">

## القدرات الرئيسية

- **يمرّر الأمر `ultracode`** خيارات OpenCode وأوامره الفرعية. يتولّى المثبّت والأمر `ultracode upgrade` تثبيت OpenCode V2 الرسمي أو تحديثه، بدءًا من الإصدار `v2.3.2`.
- **مزامنة فورية عبر جميع الواجهات**: حزمة الإضافة `ultracode-conversation` توحّد الحالة لحظياً عبر الطرفية وتطبيق OpenCode Desktop (كبسولة التحكم السريعة مع إيقاف واستئناف ومسح الهدف بنقرة واحدة وصفحة `Settings → UltraCode`) والويب والهاتف (`/goal` و`/review` و`/setup-models` و`/approvals` و`/direction`).
- **دوران رئيسيان وخمسة خبراء في الخلفية**: بدّل في أي وقت عبر `Shift+Tab` مباشرةً بين `UltraBuild` (للتنفيذ المتكامل) و`UltraPlan` (للتخطيط للقراءة فقط)، بدعم تلقائي من `librarian` و`architect` و`implementer` و`reviewer` و`visual-evaluator`، مع إمكانية تخصيص النماذج للأدوار عبر `ultracode setup-models`.
- **محرك أهداف موحّد ومرتكز على الأدلة**: يوحّد `/goal` والمراحل المستمرة مع بوابات تحقق حتمية وثبات للهدف بعد ضغط السياق، ويستأنف التقدّم بأمان بعد التوقف أو إعادة التشغيل، إلى جانب مشغّل `ultracode ralph run` (`--worktree` و`--init`).
- **إضافي بالكامل وقابل للإزالة النظيفة**: لا يعدّل الملفات التنفيذية الرسمية لـ OpenCode، ولا يقرأ مفاتيح API الخاصة بك، ويحافظ على إعداداتك ومهاراتك الحالية.

</div>

<div align="center">
  <img src="./docs/assets/ar/roles-topology.svg" alt="الدوران الرئيسيان UltraBuild وUltraPlan وخمسة خبراء" width="100%" />
</div>

<div dir="rtl">

## البدء السريع

**يدعم UltraCode 1.7.0 الإصدار `2.6.7` من OpenCode وحزمة تطوير الإضافات.** لترقية نسخة مثبّتة، شغّل `ultracode upgrade`. إذا غيّرت إصدار OpenCode بشكل مستقل، فشغّل `ultracode sync` لاختيار صيغة الإضافة المناسبة. أعد تشغيل التطبيق بعد ذلك. قد يطلب تطبيق سطح المكتب تأكيد الأذونات. تتطلب إضافات الواجهة على الويب والخوادم البعيدة OpenCode 2.6.6 أو أحدث.

### 1. التثبيت بأمر واحد

</div>

**macOS / Linux**:

```bash
curl -fsSL https://ultracode.plutokeating.beer/install.sh | bash
```

**Windows (PowerShell)**:

```powershell
irm https://ultracode.plutokeating.beer/install.ps1 | iex
```

> [!TIP]
> لا حاجة إلى تثبيت Node.js أو Bun أو OpenCode مسبقاً؛ في حال عدم وجود OpenCode V2 الرسمي سيقوم السكربت بتثبيته تلقائياً من القناة الرسمية.

<div dir="rtl">

### 2. التشغيل عبر أي واجهة

</div>

```bash
ultracode           # تشغيل واجهة الطرفية في المجلد الحالي
ultracode desktop   # فتح تطبيق سطح المكتب الرسمي أو تنزيل المثبّت تلقائياً
ultracode pair      # إنشاء رابط ورمز QR لربط المتصفح أو الهاتف المحمول
```

<div dir="rtl">

- **تبديل الدور الرئيسي**: اضغط `Shift+Tab` للتبديل بين `UltraBuild` (الافتراضي) و`UltraPlan` (تخطيط للقراءة فقط).
- لإعداد **[الإملاء في الطرفية](https://ultracode.plutokeating.beer/ar/docs/install-terminal/#اضغط-مطوّلًا-على-مفتاح-المسافة-للإملاء)**، اضغط مطوّلًا على مفتاح المسافة في حقل الكتابة ثم أفلته. اختر **On this device (recommended)** ليتولّى UltraCode تنزيل المحرّك ونموذج Whisper Turbo المتعدّد اللغات والتحقّق منهما تلقائيًا. يبلغ حجم النموذج نحو 547 MiB. يمكنك أيضًا اختيار **Existing cloud service** وتحديد نموذج في OpenCode. قد يفرض المزوّد رسومًا على كل مقطع صوتي. بعد الإعداد، اضغط مطوّلًا على مفتاح المسافة وتكلّم. يظهر النص عند المؤشر من دون حدّ زمني ثابت. أفلت المفتاح لإتمام الجملة. يوقف `Esc` الإملاء ويُبقي النص الظاهر. لا تُرسل الرسالة إلا بالضغط على `Enter`. استخدم `/voice` لتغيير الإعدادات.
- **مفاتيح التحكم الفورية**: بدّل **موافقات الأوامر** (`auto` افتراضياً) و**أسئلة الاتجاه** (`manual` افتراضياً) عبر كبسولة `UltraCode` في سطح المكتب، أو `Settings → UltraCode`، أو لوحة أوامر الطرفية، أو عبر `/approvals` و`/direction` على الويب والهاتف.

## مرجع الأوامر

| الأمر | الوصف |
| --- | --- |
| `ultracode [args...]` | تشغيل OpenCode مع تمرير جميع الخيارات والمسارات والأوامر الفرعية |
| `ultracode desktop` | فتح تطبيق OpenCode Desktop الرسمي أو تنزيله |
| `ultracode pair [--remote]` | ربط متصفح الويب أو الهاتف عبر رابط ورمز QR |
| `ultracode setup-models` | ضبط تفضيلات النماذج الاختيارية لكل دور تلقائياً |
| `ultracode upgrade` | تحديث OpenCode V2 الرسمي وUltraCode معاً ومزامنة الإعدادات |
| `ultracode sync` | مزامنة الإعدادات والإضافة والأدوار وبيئة التشغيل بأمان |
| `ultracode doctor` | فحص سريع للإصدار والإضافات والأدوار دون أي استدعاء للنماذج |
| `ultracode ralph run <goal>` | تشغيل دورات Ralph المعزولة داخل شجرة عمل Git مرتبطة |
| `ultracode uninstall --yes` | إزالة UltraCode بنظافة مع الحفاظ على إعداداتك ونسخك الاحتياطية |

## هيكلية المستودع

</div>

```text
Project.UltraCode/
├── packages/
│   ├── installer/      # واجهة ultracode الموحّدة ودمج JSONC وبناء 6 منصات مستقلة
│   ├── plugin-gui/     # إضافة واجهة OpenCode Desktop الرسومية (كبسولة التحكم وصفحة الإعدادات)
│   └── config/         # أدوار OpenCode المدمجة وإضافة المزامنة Server/TUI/RPC وقوالب Ralph
├── scripts/            # سكربتات التثبيت الفوري (install.sh وinstall.ps1) ومولّد الرسوميات لست لغات
├── website/            # الموقع الرسمي والوثائق بست لغات عبر Astro + Starlight
└── docs/               # الوثائق المعمارية ومرجع الواجهات والنشر على Cloudflare ورسوميات SVG السداسية
```

<div dir="rtl">

## التحقق المحلي

</div>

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
> تعمل جميع الاختبارات الآلية داخل مجلدات مؤقتة معزولة ومحاكيات محلية دون أي استدعاء لنماذج حقيقية أو قراءة بيانات اعتماد شخصية.

<div dir="rtl">

## الوثائق والروابط

- **الموقع الرسمي والأدلة بست لغات**: [English](https://ultracode.plutokeating.beer) · [简体中文](https://ultracode.plutokeating.beer/zh/) · [العربية](https://ultracode.plutokeating.beer/ar/) · [Français](https://ultracode.plutokeating.beer/fr/) · [Русский](https://ultracode.plutokeating.beer/ru/) · [Español](https://ultracode.plutokeating.beer/es/)
- [البدء السريع](https://ultracode.plutokeating.beer/ar/docs/install-desktop/) · [هندسة الأهداف](https://ultracode.plutokeating.beer/ar/docs/goal-engineering/) · [الأدوار وسير العمل](https://ultracode.plutokeating.beer/ar/docs/roles-and-workflow/) · [مرجع الأوامر](https://ultracode.plutokeating.beer/ar/docs/controls-and-maintenance/) · [الأسئلة الشائعة](https://ultracode.plutokeating.beer/ar/docs/faq/)
- فهرس مخصص لوكلاء الذكاء الاصطناعي: [`llms.txt`](https://ultracode.plutokeating.beer/llms.txt) · [`llms-full.txt`](https://ultracode.plutokeating.beer/llms-full.txt)

</div>
