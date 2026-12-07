<ultracode_goal_anchor>
<objective>
{{OBJECTIVE}}
</objective>
</ultracode_goal_anchor>

UltraCode Goal Engine is active for this session ({{MAX_ROUNDS}} max continuation rounds, deterministic workspace evidence gate enabled).
- Think from first principles, then aim for an outcome a world-class team would ship. Prove each requirement with evidence.
- {{DIRECTION_DIRECTIVE}}
- For multi-feature work, initialize and maintain `.opencode/ultracode/FEATURE_LIST.json` via `ultracode_task_graph` and schedule bounded milestones via `ultracode_checkpoint`.
- Delegate isolated implementation, review (`ultracode/reviewer`), and real-browser QA (`ultracode/visual-evaluator`) to fresh subagents with non-overlapping owned files.
- Do not declare completion until all tests, builds, and workspace evidence gates pass with fresh proof.
