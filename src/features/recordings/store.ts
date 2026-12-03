import { create } from "zustand"
import { platform } from "@/platform/bridge"
import type { Prompt, RecordingRun, RecordingShown, RecordingsState, Rule, Runner } from "@/platform/recordings-schemas"
import { errorText as message } from "@/shared/errors"

/** wcat's `recordings list` has `--limit` and no page option: "Show more" asks again with a bigger limit. */
export const PAGE = 50

type Log = { shown: RecordingShown } | { error: string }

type RecordingsStore = {
  /** null until wcat answers `recordings status`. */
  state: RecordingsState | null
  error: string | null
  runs: RecordingRun[] | null
  runsError: string | null
  limit: number
  hasMore: boolean
  rules: Rule[] | null
  rulesError: string | null
  prompts: Prompt[] | null
  logs: Record<string, Log>
  /** The action that runs now, by key (`switch`, `retry:<ref>:<place>`, `decide:<id>`, `enable:<rule>`). */
  busy: string | null
  /** wcat's refusal of the last action, at the key the action had, in wcat's own words. */
  failed: { at: string; text: string } | null
  load(): Promise<void>
  loadRuns(limit?: number): Promise<void>
  loadRules(): Promise<void>
  loadPrompts(): Promise<void>
  loadLog(ref: string): Promise<void>
  switchRunner(on: boolean): Promise<void>
  retry(ref: string, place: string | null): Promise<void>
  decide(ref: string, id: number, send: boolean): Promise<void>
  enable(rule: string, enabled: boolean): Promise<void>
  remove(rule: string): Promise<boolean>
}

const runnerOf = (s: RecordingsState | null): Runner | null => (s?.state === "ready" ? s.status : null)

export const useRecordings = create<RecordingsStore>((set, get) => {
  const act = async (at: string, work: () => Promise<void>): Promise<boolean> => {
    if (get().busy) return false
    set({ busy: at, failed: null })
    try {
      await work()
      return true
    } catch (e) {
      set({ failed: { at, text: message(e) } })
      return false
    } finally {
      set({ busy: null })
    }
  }
  return {
    state: null,
    error: null,
    runs: null,
    runsError: null,
    limit: PAGE,
    hasMore: false,
    rules: null,
    rulesError: null,
    prompts: null,
    logs: {},
    busy: null,
    failed: null,
    async load() {
      set({ error: null })
      try {
        set({ state: await platform.recordingsStatus() })
      } catch (e) {
        set({ error: message(e) })
      }
    },
    async loadRuns(limit = get().limit) {
      set({ runsError: null, limit })
      try {
        const { runs, hasMore } = await platform.recordingsList(limit)
        set({ runs, hasMore })
      } catch (e) {
        set({ runsError: message(e) })
      }
    },
    async loadRules() {
      set({ rulesError: null })
      try {
        set({ rules: await platform.recordingRules() })
      } catch (e) {
        set({ rulesError: message(e) })
      }
    },
    async loadPrompts() {
      try {
        set({ prompts: await platform.recordingPrompts() })
      } catch {
        set({ prompts: [] })
      }
    },
    async loadLog(ref) {
      try {
        const shown = await platform.recordingsShow(ref)
        set((s) => ({ logs: { ...s.logs, [ref]: { shown } } }))
      } catch (e) {
        set((s) => ({ logs: { ...s.logs, [ref]: { error: message(e) } } }))
      }
    },
    async switchRunner(on) {
      await act("switch", async () => {
        const status = await platform.recordingsSwitch(on)
        set({ state: { state: "ready", status } })
      })
    },
    async retry(ref, place) {
      // wcat's refusal says what failed again and what to do; the log shows the new attempt either way.
      await act(`retry:${ref}:${place ?? ""}`, () => platform.recordingsRetry(ref, place).then(() => undefined))
      await Promise.all([get().loadLog(ref), get().loadRuns()])
    },
    async decide(ref, id, send) {
      await act(`decide:${id}`, () => platform.recordingsDecide(id, send).then(() => undefined))
      await Promise.all([get().loadLog(ref), get().loadRuns()])
    },
    async enable(rule, enabled) {
      const ok = await act(`enable:${rule}`, () => platform.recordingRuleEnable(rule, enabled).then(() => undefined))
      if (ok) await Promise.all([get().loadRules(), get().load()])
    },
    async remove(rule) {
      const ok = await act(`delete:${rule}`, () => platform.recordingRuleDelete(rule).then(() => undefined))
      if (ok) await Promise.all([get().loadRules(), get().load()])
      return ok
    },
  }
})

export const useRunner = () => useRecordings((s) => runnerOf(s.state))
