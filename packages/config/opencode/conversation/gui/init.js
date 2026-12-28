// OpenCode 2.6+ window plugin. The host supplies both modules and scopes RPC to the active server.
const plugin = require("@opencode/plugin")
const ui = require("@opencode/ui")

/** @typedef {{status: "active"|"paused"|"complete", objective: string, nextMilestone?: string, reason?: string, rounds: number, maxRounds: number}} Goal */
/** @typedef {{permissions: string, direction: string, goals: Record<string, Goal>, checkpoints: Record<string, string>}} State */
/** @typedef {"permissions"|"direction"} Mode */

module.exports = plugin.defineWindow((ctx) => {
  const server = ctx.GetService("Server")
  const servers = ctx.GetService("Servers")
  const sessions = ctx.GetService("Sessions")
  const toast = ctx.GetService("Toast")
  const i18n = ctx.GetService("I18n")
  const changed = ctx.CreateSignal()
  /** @param {string} key */
  const t = (key) => i18n.T(key)
  /** @param {string} text */
  const short = (text) => text.length <= 36 ? text : text.slice(0, 35) + "…"

  /** @type {State | undefined} */
  let state
  let promptInfo = ""
  let disposed = false
  let generation = 0
  let revision = 0
  let modesDirty = false
  let refreshingModes = false
  let offline = false
  let failed = false
  let directory = ""
  let serverId = ""
  const current = () => !disposed && serverId === (servers.Current() || "")
  const ready = () => current() && !!state && !offline

  /** @param {string} method @param {object} [input] */
  async function rpc(method, input = {}) {
    const response = await server.RpcAsync("ultracode", method, input, directory ? { directory } : {})
    if (!response.ok) throw new Error(response.error || String(response.status))
    return response.json?.output ?? response.json?.data?.output
  }

  /** @param {State} next */
  function receive(next) {
    revision++
    state = next
    failed = false
    changed.Fire()
    if (modesDirty) refreshModes()
  }

  // A second toggle may restore the displayed value while the first request
  // is still in flight. Combine all intervening events into one fresh read.
  function refreshModes() {
    modesDirty = true
    if (!ready() || refreshingModes) return
    refreshingModes = true
    const source = generation
    task.spawn(async () => {
      while (source === generation && ready() && modesDirty) {
        modesDirty = false
        await change("getState", {}, source)
      }
      if (source === generation) refreshingModes = false
    })
  }

  /** @param {string} method @param {object} input @param {number} [source] */
  async function change(method, input, source = generation) {
    if (!ready() || source !== generation) return
    const request = ++revision
    try {
      const next = await rpc(method, input)
      if (current() && source === generation && request === revision) receive(next)
    } catch {
      if (current() && source === generation) toast.Error(t("error.sync"))
    }
  }

  /** @param {string} method @param {boolean} [quiet] */
  async function prompts(method, quiet = false, source = generation) {
    if (!ready() || source !== generation) return
    try {
      const result = await rpc(method)
      if (!current() || source !== generation) return
      if (!result?.ok) throw new Error(method)
      promptInfo = result.output.split("\n").slice(0, 2).join(" · ")
      changed.Fire()
      if (!quiet) toast.Info(result.output)
    } catch {
      if (!quiet && current() && source === generation) toast.Error(t("error.prompts"))
    }
  }

  function attach(force = false) {
    const nextDirectory = sessions.Routed()?.directory || ""
    const nextServer = servers.Current() || ""
    if (!force && nextDirectory === directory && serverId === nextServer) return
    const source = ++generation
    const snapshot = ++revision
    serverId = nextServer
    directory = nextDirectory
    modesDirty = refreshingModes = false
    state = undefined
    promptInfo = ""
    failed = false
    changed.Fire()
    if (offline || disposed) return
    task.spawn(async () => {
      // GUI discovery may finish before the server has registered the RPC.
      for (let attempt = 0; attempt < 6; attempt++) {
        if (!current() || source !== generation || snapshot !== revision) return
        try {
          const next = await rpc("getState")
          if (!current() || source !== generation || snapshot !== revision) return
          receive(next)
          await prompts("promptsStatus", true)
          return
        } catch {
          if (attempt < 5) await task.wait((attempt + 1) * 0.15)
        }
      }
      if (current() && source === generation && revision === snapshot) {
        failed = true
        changed.Fire()
      }
    })
  }

  ctx.Disposing.Connect(() => { disposed = true })
  sessions.RoutedChanged.Connect(() => attach())
  servers.Changed.Connect(() => attach())
  server.Connected.Connect((up) => {
    offline = !up
    attach(true)
  })
  server.OnEvent("rpc.ultracode.changed").Connect((event) => {
    if (!current() || offline || (event.serverId && event.serverId !== serverId)) return
    const from = event.directory || event.data?.eventLocation?.directory
    const data = event.data?.data ?? event.data
    if (!data?.goals || !data?.checkpoints) return
    if (from && from !== directory) {
      // Modes are shared. Confirm a change against our own directory without
      // copying goals or checkpoints from another project's event.
      if (!state || refreshingModes || !directory || data.permissions !== state.permissions || data.direction !== state.direction) {
        refreshModes()
      }
      return
    }
    receive(data)
  })
  attach(true)

  /** @type {Mode[]} */
  const modes = ["permissions", "direction"]
  /** @param {Mode} key */
  const checked = (key) => state?.[key] === (key === "permissions" ? "auto" : "manual")
  const status = () => offline ? t("state.offline") : failed ? t("error.sync") : t("state.loading")

  ctx.AddComposerPill({
    id: "status",
    show({ sessionId }) {
      changed.Version()
      const source = generation
      if (!ready()) return {
        label: "UltraCode",
        rows: [{ id: "status", label: status(), run: () => attach(true) }],
      }
      /** @type {ComposerPillRow[]} */
      const rows = modes.map((key) => ({
        id: key,
        label: t("pill." + key),
        detail: t(checked(key) ? "state.on" : "state.off"),
        run: () => change("toggleMode", { key }, source),
      }))
      const goal = state?.goals[sessionId]
      const milestone = state?.checkpoints[sessionId]
      /** @param {string} method */
      const action = (method) => () => {
        if (sessions.Routed()?.id === sessionId) return change(method, { sessionID: sessionId }, source)
      }
      /** @type {ComposerPillView} */
      const view = { label: "UltraCode", rows }
      if (goal) {
        const summary = t("pill.goal." + goal.status) + " · " + short(goal.nextMilestone || goal.objective)
        const rounds = goal.rounds + "/" + goal.maxRounds
        if (goal.status === "active") view.label += " · " + rounds
        else view.tone = goal.status === "paused" ? "warning" : "success"
        if (goal.status !== "complete") {
          const pause = goal.status === "active"
          rows.push({ id: "goal-toggle", label: summary, detail: t(pause ? "pill.pause" : "pill.resume"), run: action(pause ? "pauseGoal" : "resumeGoal") })
        }
        rows.push({
          id: "goal-clear",
          label: goal.status === "complete" ? summary : t("pill.clear"),
          detail: goal.status === "complete" ? t("pill.clear") : short(goal.reason || rounds),
          run: action("clearGoal"),
        })
      } else if (milestone) {
        rows.push({ id: "checkpoint", label: t("pill.checkpoint") + " · " + short(milestone), detail: t("pill.clear"), run: action("clearCheckpoint") })
      }
      return view
    },
  })

  ctx.AddSettingsPage({
    id: "ultracode",
    title: "UltraCode",
    icon: "extensions",
    entries: [...modes, "prompts"].map((id) => ({ id, title: t("settings." + id), keywords: "ultracode " + id })),
    render() {
      changed.Version()
      const source = generation
      const rows = modes.map((key) => {
        const title = t("settings." + key)
        return ui.settingsRow({ id: key, title }, ui.switch({
          key, label: title, checked: checked(key), disabled: !ready(),
          onChange: (event) => change("setMode", { key, value: (key === "permissions") === event.checked ? "auto" : "manual" }, source),
        }))
      })
      rows.push(ui.settingsRow({
        id: "prompts", title: t("settings.prompts"),
        description: ready() ? promptInfo || t("settings.prompts.description") : status(),
      }, ui.row({ gap: 8, wrap: true }, [
        ui.button({ key: "update", text: t("prompts.update"), disabled: !ready(), onPress: () => prompts("promptsUpdate", false, source) }),
        ui.button({ key: "rollback", text: t("prompts.rollback"), disabled: !ready(), onPress: () => prompts("promptsRollback", false, source) }),
      ])))
      return ui.settingsList({ key: "ultracode" }, rows)
    },
  })

  for (const key of modes) {
    ctx.AddCommand({
      id: "toggle-" + key, title: t("command." + key), group: "UltraCode",
      enabled: ready, run: () => change("toggleMode", { key }),
    })
  }
  for (const action of ["status", "update"]) {
    ctx.AddCommand({
      id: "prompts-" + action, title: t("command.prompts." + action), group: "UltraCode",
      enabled: ready, run: () => prompts(action === "status" ? "promptsStatus" : "promptsUpdate"),
    })
  }
  for (const action of ["pause", "resume", "clear"]) {
    ctx.AddCommand({
      id: action + "-goal", title: t("command.goal." + action), group: "UltraCode", section: "session", requiresSession: true,
      enabled() {
        changed.Version()
        const goal = state?.goals[sessions.Routed()?.id || ""]
        return !!goal && ready() && (action === "clear" || goal.status === (action === "pause" ? "active" : "paused"))
      },
      run() {
        const sessionID = sessions.Routed()?.id
        if (sessionID) return change(action + "Goal", { sessionID })
      },
    })
  }
})
