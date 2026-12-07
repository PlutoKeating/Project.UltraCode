Run an independent evidence-based verification review of {{TARGET}}.
1. Inspect `git status --short` and the exact diff range without self-grading your own work inline.
2. Dispatch a fresh `subagent` with `agent: "ultracode/reviewer"` against the real diff, project instructions, and acceptance criteria.
3. If user-facing UI, styles, or routes were touched, also start or verify the live preview and dispatch `agent: "ultracode/visual-evaluator"` for real Chromium interaction and responsive inspection.
4. Report the independent verdict(s) with cited file:line and command evidence, or fix any blocking findings before signing off.
