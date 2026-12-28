<div align="center">

<a href="https://ultracode.plutokeating.beer/fr/">
  <img src="./docs/assets/fr/hero-banner.svg" alt="UltraCode v1.6.0 — Exprimez l’objectif. Livrez du concret vérifié." width="100%" />
</a>

<br />

[![Version](https://img.shields.io/badge/Version-v1.6.0-ffffff?style=flat-square&labelColor=0a0a0a)](https://github.com/PlutoKeating/Project.UltraCode/releases/latest)
[![Site web](https://img.shields.io/badge/Site%20web-ultracode.plutokeating.beer-bae6fd?style=flat-square&labelColor=0a0a0a)](https://ultracode.plutokeating.beer/fr/)
[![Plateformes](https://img.shields.io/badge/Plateformes-macOS%20%7C%20Linux%20%7C%20Windows-d4d4d4?style=flat-square&labelColor=0a0a0a)](https://ultracode.plutokeating.beer/fr/docs/install-desktop/)
[![Construit avec](https://img.shields.io/badge/Construit%20avec-UltraCode%20v1.0.0-e5a03d?style=flat-square&labelColor=0a0a0a)](https://github.com/PlutoKeating/Project.UltraCode/releases/tag/v1.0.0)
[![CI](https://img.shields.io/github/actions/workflow/status/PlutoKeating/Project.UltraCode/ci.yml?branch=main&style=flat-square&label=Int%C3%A9gration&labelColor=0a0a0a)](https://github.com/PlutoKeating/Project.UltraCode/actions/workflows/ci.yml)

[English](README.md) · [简体中文](README_ZH.md) · [العربية](README_AR.md) · **Français** · [Русский](README_RU.md) · [Español](README_ES.md)

[Site officiel](https://ultracode.plutokeating.beer/fr/) • [Installation et démarrage](https://ultracode.plutokeating.beer/fr/docs/install-desktop/) • [Rôles & flux](https://ultracode.plutokeating.beer/fr/docs/roles-and-workflow/) • [Référence CLI](https://ultracode.plutokeating.beer/fr/docs/controls-and-maintenance/)

</div>

**UltraCode (`v1.6.0`)** est une couche d’enrichissement non invasive, neutre vis-à-vis des modèles et des fournisseurs, construite sur **OpenCode V2** officiel pour **macOS, Linux et Windows** — couvrant **Terminal (TUI), application Desktop, Web et Mobile**.

Au lieu de deviner trop tôt ou de perdre le contexte à mi-parcours, UltraCode clarifie les choix structurants dès le départ sous forme d’options claires, coordonne des spécialistes en arrière-plan, vérifie le rendu dans un vrai navigateur Chromium et sauvegarde des rapports de passation durables dans votre dépôt.

> [!NOTE]
> **Provenance d’ingénierie auto-hébergée :** UltraCode `v1.3.0` — y compris son alignement OpenCode `v2.4+`, ses jalons persistants et sa veille amont automatisée — a été développé et construit à l’aide d’**UltraCode `v1.0.0`**.

## Vue d’ensemble

<div align="center">
  <img src="./docs/assets/fr/workflow-comparison.svg" alt="Comparaison entre chat IA classique et flux UltraCode" width="100%" />
</div>

### Capacités clés

- **La commande `ultracode`** transmet les options et les sous-commandes d’OpenCode. L’installateur et `ultracode upgrade` installent ou mettent à jour OpenCode V2 (version minimale `v2.3.2`).
- **Synchronisation en direct sur toutes les interfaces** : le plugin embarqué `ultracode-conversation` synchronise l’état entre Server RPC, la palette TUI, OpenCode Desktop (capsule rapide avec contrôles Pause / Reprendre / Effacer de l’objectif & page `Settings → UltraCode`) et Web/Mobile (`/goal`, `/review`, `/setup-models`, `/approvals` et `/direction`).
- **Deux rôles principaux + cinq spécialistes** : basculez directement via `Shift+Tab` entre `UltraBuild` (livraison complète) et `UltraPlan` (planification en lecture seule), épaulés automatiquement par `librarian`, `architect`, `implementer`, `reviewer` et `visual-evaluator` (avec affectation optionnelle de modèles par rôle via `ultracode setup-models`).
- **Moteur d’objectifs vérifié & reprise nette** : unifie `/goal` et les jalons continus avec portes de preuve déterministes et ancrage d’objectif après compaction, met proprement en pause en cas d’interruption ou de redémarrage, et inclut `ultracode ralph run` (`--worktree`, `--init`).
- **Strictement additif & réversible** : ne modifie jamais les binaires officiels d’OpenCode, ne lit aucune clé API, préserve vos commentaires JSONC et skills existants, et se désinstalle proprement.

<div align="center">
  <img src="./docs/assets/fr/roles-topology.svg" alt="Rôles principaux UltraBuild et UltraPlan et 5 spécialistes" width="100%" />
</div>

## Démarrage rapide

**UltraCode 1.6.0 prend en charge la version `2.6.7` d’OpenCode et de son SDK de plugins.** Pour mettre à jour une installation existante, lancez `ultracode upgrade`. Si vous changez de version d’OpenCode séparément, lancez `ultracode sync` pour sélectionner le bon format de plugin. Redémarrez ensuite le client. L’application de bureau peut demander des autorisations. Les plugins graphiques sur le Web et les serveurs distants nécessitent OpenCode 2.6.6 ou une version ultérieure.

### 1. Installation en une ligne

**macOS / Linux** :

```bash
curl -fsSL https://ultracode.plutokeating.beer/install.sh | bash
```

**Windows (PowerShell)** :

```powershell
irm https://ultracode.plutokeating.beer/install.ps1 | iex
```

> [!TIP]
> Aucun environnement Node.js, Bun ou OpenCode n’est requis au préalable : si OpenCode V2 officiel est absent, le script l’installe automatiquement depuis le canal officiel.

### 2. Lancement sur n’importe quelle surface

```bash
ultracode           # Ouvrir l’interface terminal dans le dossier courant
ultracode desktop   # Lancer OpenCode Desktop (ou télécharger l’installateur officiel)
ultracode pair      # Générer un lien et un QR code pour navigateur ou mobile
```

- **Changement de rôle** : appuyez sur `Shift+Tab` pour passer entre `UltraBuild` (par défaut) et `UltraPlan` (planification seule).
- Pour **[dicter dans le terminal](https://ultracode.plutokeating.beer/fr/docs/install-terminal/#maintenir-la-barre-despace-pour-dicter)**, maintenez la barre d’espace dans la zone de saisie, puis relâchez-la. Choisissez **On this device (recommended)** pour télécharger et vérifier automatiquement le moteur et le modèle multilingue Whisper Turbo (environ 547 Mio pour le modèle). Vous pouvez aussi choisir **Existing cloud service** et sélectionner un modèle dans OpenCode. Le fournisseur peut facturer chaque segment audio. Une fois la configuration terminée, maintenez la barre d’espace pour parler. Le texte apparaît au curseur, sans limite de durée fixe. Relâchez pour terminer la phrase. `Esc` arrête la dictée et conserve le texte affiché. Seule la touche `Enter` envoie le message. Modifiez les réglages avec `/voice`.
- **Interrupteurs temps réel** : basculez **l’approbation des commandes** (`auto` par défaut) et **les questions d’orientation** (`manual` par défaut) depuis la capsule `UltraCode` sur Desktop, `Settings → UltraCode`, la palette TUI ou `/approvals` et `/direction` sur Web et Mobile.

## Référence CLI

| Commande | Description |
| --- | --- |
| `ultracode [args...]` | Lance OpenCode avec transmission intégrale des options et sous-commandes |
| `ultracode desktop` | Ouvre OpenCode Desktop ou télécharge l’installateur officiel de la plateforme |
| `ultracode pair [--remote]` | Associe un navigateur ou un téléphone via lien et QR code |
| `ultracode setup-models` | Configure les préférences optionnelles de modèles par rôle |
| `ultracode upgrade` | Met à jour OpenCode V2 officiel et UltraCode puis synchronise la configuration |
| `ultracode sync` | Synchronise de manière idempotente la configuration, le plugin et les rôles |
| `ultracode doctor` | Vérifie l’installation sans effectuer le moindre appel à un modèle IA |
| `ultracode ralph run <goal>` | Exécute la boucle Ralph en sessions isolées dans un arbre de travail Git lié |
| `ultracode uninstall --yes` | Supprime proprement UltraCode tout en conservant vos réglages et sauvegardes |

## Architecture du dépôt

```text
Project.UltraCode/
├── packages/
│   ├── installer/      # CLI unifiée ultracode, fusion JSONC & compilation autonome 6 plateformes
│   ├── plugin-gui/     # Plugin graphique OpenCode Desktop (capsule rapide & page de réglages)
│   └── config/         # Rôles OpenCode embarqués, plugin Server/TUI/RPC & modèles Ralph
├── scripts/            # Scripts d’installation (install.sh, install.ps1) & générateur SVG/OG 6 langues
├── website/            # Site officiel & documentation Astro + Starlight en 6 langues
└── docs/               # Architecture, référence API, démarrage rapide, déploiement Cloudflare & SVG 6 langues
```

## Vérification locale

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
> Les tests automatisés s’exécutent intégralement dans des répertoires temporaires isolés, sans jamais appeler de modèles réels ni lire d’identifiants utilisateur.

## Documentation

- **Site officiel & guides** ([English](https://ultracode.plutokeating.beer) · [简体中文](https://ultracode.plutokeating.beer/zh/) · [العربية](https://ultracode.plutokeating.beer/ar/) · [Français](https://ultracode.plutokeating.beer/fr/) · [Русский](https://ultracode.plutokeating.beer/ru/) · [Español](https://ultracode.plutokeating.beer/es/))
- [Démarrage rapide](https://ultracode.plutokeating.beer/fr/docs/install-desktop/) · [Ingénierie d’objectifs](https://ultracode.plutokeating.beer/fr/docs/goal-engineering/) · [Rôles & flux](https://ultracode.plutokeating.beer/fr/docs/roles-and-workflow/) · [Contrôles & CLI](https://ultracode.plutokeating.beer/fr/docs/controls-and-maintenance/) · [FAQ](https://ultracode.plutokeating.beer/fr/docs/faq/)
- Index lisible par les agents IA : [`llms.txt`](https://ultracode.plutokeating.beer/llms.txt) · [`llms-full.txt`](https://ultracode.plutokeating.beer/llms-full.txt)
