import * as OpenTui from "@opentui/core"
import { setupVoice } from "./voice.js"
import { createSignal, Show } from "solid-js"
import { Plugin } from "@opencode/plugin/tui"
import { toggle } from "./settings.js"
import { UltraCodeRpc } from "./rpc.js"

export default Plugin.define({
  id: "ultracode-conversation-ui",
  setup(ctx) {
    const controls = { permissions: "Command approvals", direction: "Direction questions" }
    const [goals, setGoals] = createSignal({})
    const [voice, setVoice] = createSignal("")
    const stopVoice = setupVoice(ctx, OpenTui.Audio, setVoice, {
      progress(title, cancel) {
        const [step, update] = createSignal({})
        let open = true
        ctx.ui.dialog.show(() => (
          <box flexDirection="column" paddingLeft={4} paddingRight={4} paddingBottom={1} gap={1}>
            <box flexDirection="row" justifyContent="space-between">
              <text fg={ctx.theme.text.base}>{title}</text>
              <text fg={ctx.theme.text.muted}>esc</text>
            </box>
            <text fg={ctx.theme.text.base}>{step().name}</text>
            <Show when={step().percent !== undefined}>
              <text fg={ctx.theme.text.muted}>
                <span style={{ fg: ctx.theme.text.base }}>{"━".repeat(Math.floor(step().percent / 5))}</span>
                {"─".repeat(20 - Math.floor(step().percent / 5)) + " " + step().percent + "%"}
              </text>
            </Show>
          </box>
        ), () => {
          if (open) cancel()
          open = false
        })
        return {
          update(name, percent) {
            if (step().name !== name || step().percent !== percent) update({ name, percent })
          },
          close() {
            if (!open) return
            open = false
            ctx.ui.dialog.clear()
          },
        }
      },
    })

    const applyState = (state) => {
      if (state && typeof state === "object" && state.goals && typeof state.goals === "object") {
        setGoals(state.goals)
      }
    }

    const rpc = ctx.client.rpc(UltraCodeRpc)
    rpc.getState({}).then(applyState).catch(() => {})
    const unsubscribe = rpc.events.on("changed", (event) => applyState(event?.data))

    const activeSessionID = () => {
      try {
        const route = ctx.ui.router.current()
        return route?.type === "session" ? route.sessionID : undefined
      } catch {
        return undefined
      }
    }

    const [columns, resize] = createSignal(ctx.renderer.width)
    ctx.renderer.on("resize", resize)
    const label = (id) => {
      const message = voice()
      if (columns() < 54 && columns() >= 44) return !message ? "UC" : message.startsWith("Listening") ? "REC" : "…"
      if (message) return columns() < 76 ? message.split(" · ")[0] : message
      const brand = columns() < 76 ? "" : "UltraCode · "
      if (!id) {
        const count = Object.values(goals()).filter((g) => g?.status === "active").length
        return count ? brand + count + " active" : "UltraCode"
      }
      const goal = goals()[id]
      if (!goal) return "UltraCode"
      if (goal.status === "active") return brand + `Goal ${goal.rounds ?? 0}/${goal.maxRounds ?? 60}`
      return brand + (goal.status === "paused" ? "Goal paused" : "Goal done")
    }
    // The home route renders the prompt footer too. Keep one line by the caret.
    const stopPromptSlot = ctx.ui.slot({
      append: "prompt.footer.status",
      render: (input) => (
        <text fg={voice() ? ctx.theme.text.base : ctx.theme.text.muted} height={1} wrapMode="none">
          {label(input?.sessionID)}
        </text>
      ),
    })

    // A question replaces the prompt, including its footer.
    const stopAnswerSlot = ctx.ui.slot({
      append: "session.composer.top",
      render: () => (
        <Show when={voice() && ctx.keymap.mode.current() === "form"}>
          <text fg={ctx.theme.text.base} height={1} wrapMode="none">{voice()}</text>
        </Show>
      ),
    })

    ctx.keymap.layer(() => ({
      mode: "global",
      commands: [
        ...Object.entries(controls).map(([key, title]) => ({
          id: "ultracode.toggle-" + key,
          title: "UltraCode · Toggle " + title,
          group: "UltraCode",
          palette: true,
          run: async () => {
            let value
            try {
              const state = await rpc.toggleMode({ key })
              applyState(state)
              value = state[key]
            } catch {
              value = await toggle(key)
            }
            ctx.ui.toast.show({ message: title + " → " + value })
          },
        })),
        {
          id: "ultracode.goal-pause-resume",
          title: "UltraCode · Pause / Resume Goal",
          group: "UltraCode",
          palette: true,
          run: async () => {
            const sessionID = activeSessionID()
            if (!sessionID) return
            const currentGoal = goals()[sessionID]
            if (!currentGoal) {
              ctx.ui.toast.show({ message: "No active or paused UltraCode Goal in this session" })
              return
            }
            if (currentGoal.status === "active") {
              const next = await rpc.pauseGoal({ sessionID })
              applyState(next)
              ctx.ui.toast.show({ message: "Goal paused" })
            } else if (currentGoal.status === "paused") {
              const next = await rpc.resumeGoal({ sessionID })
              applyState(next)
              ctx.ui.toast.show({ message: "Goal resumed" })
            }
          },
        },
        {
          id: "ultracode.prompts-update",
          title: "UltraCode · Update prompts",
          group: "UltraCode",
          palette: true,
          run: async () => {
            const result = await rpc.promptsUpdate({})
            ctx.ui.toast.show({ message: (result.output || "Done").split("\n")[0] })
          },
        },
        {
          id: "ultracode.prompts-status",
          title: "UltraCode · Prompt status",
          group: "UltraCode",
          palette: true,
          run: async () => {
            const result = await rpc.promptsStatus({})
            ctx.ui.toast.show({ message: (result.output || "No status").split("\n").slice(0, 2).join(" · ") })
          },
        },
        {
          id: "ultracode.prompts-rollback",
          title: "UltraCode · Roll back prompts",
          group: "UltraCode",
          palette: true,
          run: async () => {
            const result = await rpc.promptsRollback({})
            ctx.ui.toast.show({ message: (result.output || "Done").split("\n")[0] })
          },
        },
        {
          id: "ultracode.goal-clear",
          title: "UltraCode · Clear Goal",
          group: "UltraCode",
          palette: true,
          run: async () => {
            const sessionID = activeSessionID()
            if (!sessionID) return
            const next = await rpc.clearGoal({ sessionID })
            applyState(next)
            ctx.ui.toast.show({ message: "Goal cleared" })
          },
        },
      ],
    }))

    return () => {
      ctx.renderer.off("resize", resize)
      stopVoice()
      unsubscribe?.()
      stopAnswerSlot()
      stopPromptSlot()
    }
  },
})
