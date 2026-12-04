import { create } from "zustand"
import { platform } from "@/platform/bridge"
import type { Prompt, RecordingRun, RecordingShown, RecordingsState, Rule, Runner } from "@/platform/recordings-schemas"
import { errorText as message } from "@/shared/errors"

const PAGE = 50

type Log = { shown: RecordingShown } | { error: string }

type RecordingsStore = {
  /** null until wcat answers `recordings status`. */
  state: RecordingsState | null
  error: string | null
  runs: RecordingRun[] | null
  runsError: string | null
  /** The list's page, from 1; a retry or a decision reads the same page again. */
  page: number
  hasMore: boolean
  /** A page is being read; the pager waits, so a second click does not skip past it. */
  runsReading: boolean
  rules: Rule[] | null
  rulesError: string | null
  prompts: Prompt[] | null
  logs: Record<string, Log>
  /** The action that runs now, by key (`switch`, `retry:<ref>:<place>`, `decide:<id>`, `enable:<rule>`). */
  busy: string | null
  /** wcat's refusal of the last action, at the key the action had, in wcat's own words. */
  failed: { at: string; text: string } | null
  load(): Promise<void>
  loadRuns(page?: number): Promise<void>
  loadRules(): Promise<void>
  loadPrompts(): Promise<void>
  loadLog(ref: string): Promise<void>
  switchRunner(on: boolean): Promise<void>
  retry(ref: string, place: string | null): Promise<void>
  /** `text`: the owner's edit of the proposal, sent instead of it. */
  decide(ref: string, id: number, send: boolean, text?: string): Promise<boolean>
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
    page: 1,
    hasMore: false,
    runsReading: false,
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
    async loadRuns(page = get().page) {
      set({ runsError: null, page, runsReading: true })
      // An answer for a page the owner already left is dropped, its failure too.
      try {
        const { runs, hasMore } = await platform.recordingsList(page, PAGE)
        if (get().page === page) set({ runs, hasMore })
      } catch (e) {
        if (get().page === page) set({ runsError: message(e) })
      } finally {
        if (get().page === page) set({ runsReading: false })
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
    async decide(ref, id, send, text) {
      const ok = await act(`decide:${id}`, () =>
        platform.recordingsDecide(id, send, text ?? null).then(() => undefined),
      )
      await Promise.all([get().loadLog(ref), get().loadRuns()])
      return ok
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
