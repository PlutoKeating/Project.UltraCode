Help the user configure optional UltraCode per-role model preferences in `{{CONFIG_FILE}}` (without modifying `agents/*.md`).

Detected recommended pairing from the user's configured OpenCode models:
{{MAPPING_LINES}}

Present a concise multi-choice `question` card asking whether to:
1. Apply the recommended multi-tier role models above (Recommended when >=2 models exist)
2. Keep default active-session model inheritance across all roles
3. Customize individual role models from their available pool

After the user answers, update only `agents.<role>.model` in `{{CONFIG_FILE}}` while preserving all existing JSONC comments and unrelated settings.
