import { create } from "zustand"
import { findTool, isOwn, ownerId, samePackage } from "@/domain/catalog"
import { type Preflight, preflightWarns } from "@/domain/compat"
import { applyInstallEvent } from "@/domain/install-progress"
import { asksOwner, type DataDeletion, type InstallSession, type Operation } from "@/domain/status"
import { platform } from "@/platform/bridge"
import type { ToolState } from "@/platform/schemas"
import { reloadAddedTools } from "@/shared/added-tools"
import { useAgents } from "@/shared/agents-store"
import { installedOf, useCompat } from "@/shared/compat-store"
import { useNav } from "@/shared/nav"
import { useOwnDialog } from "@/shared/own-dialog-store"
import { readSaved, save } from "@/shared/saved-tools"
import { useStorage } from "@/shared/storage-store"
import { useSystem } from "@/shared/system-store"
import { errorText } from "./errors"

type LoadError = { message: string } | null

type ToolsState = {
  installs: Record<string, ToolState["installs"]>
  /** The tools whose installs are copies of the program they replaced, by id: that program's name. */
  switchFrom: Record<string, string>
  /** null while asking npm; an empty object when npm could not answer. */
  latest: Record<string, string | null> | null
  /** npm's deprecation message by tool id, for the tools whose latest release has one. */
  deprecated: Record<string, string>
  /** Keyed by the package owner's id (`ownerId`): a part's install is its owner's. */
  sessions: Record<string, InstallSession>
  /** Installs of the run under way or the last one, in the order they joined: what the overall bar counts. */
  batch: readonly string[]
  expanded: string | null
  /** A check is running; rows keep showing the last answer meanwhile. */
  refreshing: boolean
  checkingLatest: boolean
  /** The tools answered in this app session; until then `installs` may be the last session's. */
  checked: boolean
  error: LoadError
  /** `fresh` (Check again) asks every copy and npm again instead of reusing answers for unchanged programs. */
  refresh(fresh?: boolean): Promise<void>
  /** Asks npm for every tool's newest version; resolves when it answered or could not. */
  askLatest(fresh?: boolean): Promise<void>
  /** When the last check ended, in ms; 0 before the first. */
  refreshedAt: number
  /** The Tools tab opening: a check unless one ran a moment ago, so switching tabs back does not flash "Looking…". */
  refreshIfStale(): void
  /** Set when the last installed tool was just removed, so the app can offer to delete the data left behind. */
  offerClear: boolean
  /** `check` asks first whether the newest version keeps the shared store usable for the other installed tools. */
  /** `shut` starts it with its panel closed, for a batch: open panels would push the other rows down the page. */
  install(id: string, options?: { check?: boolean; shut?: boolean }): Promise<void>
  /** After the store warning: go ahead, with the tools the check updates alongside. */
  proceed(id: string): Promise<void>
  /** `deleteBytes` asks to delete the package's own folders too, and only once the uninstall succeeded. */
  uninstall(id: string, deleteBytes?: number): Promise<void>
  cancel(id: string): Promise<void>
  closeOffer(): void
  dismiss(id: string): void
  toggle(id: string): void
}

const STALE_AFTER_MS = 60_000

export const useTools = create<ToolsState>((set, get) => {
  const patchSession = (id: string, f: (s: InstallSession) => InstallSession) =>
    set((st) => {
      const s = st.sessions[id]
      return s ? { sessions: { ...st.sessions, [id]: f(s) } } : {}
    })

  let draining = false
  const drain = async () => {
    if (draining) return
    draining = true
    try {
      for (;;) {
        const queued = Object.entries(get().sessions).filter(([, s]) => s.step === "queued" && !s.outcome)
        // A tool's updates alongside come before the rest of a batch, whose checks must see the store they leave.
        const next = (queued.find(([, s]) => s.alongside) ?? queued[0])?.[0]
        if (!next) break
        await run(next)
      }
    } finally {
      draining = false
    }
  }

  const run = async (id: string) => {
    // The computer the owner pressed Install on (a WireCat Box, or this one): a switch while the check waits must never
    // send the run to the other one.
    const on = platform
    if (get().sessions[id]?.check && !(await storeAllows(id))) return
    if (platform !== on || !get().sessions[id]) return
    const operation = get().sessions[id]?.operation ?? "install"
    patchSession(id, (s) => ({ ...s, step: "check", began: { check: Date.now() } }))
    try {
      await on[operation](id, (e) => {
        patchSession(id, (s) => applyInstallEvent(s, e))
        // What the old version said about the store no longer holds for the new one.
        if (e.event === "done" || e.event === "removed") useCompat.getState().forget(id)
      })
    } catch (e) {
      patchSession(id, (s) => ({
        ...s,
        outcome: { event: "failed", reason: "failed", message: errorText(e), hint: null },
        ended: Date.now(),
      }))
    }
    patchSession(id, (s) => ((s.alongside || s.shut) && s.outcome?.event === "failed" ? { ...s, closed: [] } : s))
    await redetect(true).catch(() => undefined)
    // Rust read the commands of the version now installed, or went back to the catalog's after a removal.
    if (get().sessions[id]?.outcome?.event !== "failed") await reloadAddedTools()
    if (operation === "uninstall") await deleteData(id)
    if (operation === "install" && get().sessions[id]?.outcome?.event === "done") {
      void useAgents.getState().recheck(id)
      // Only after the tool itself is updated: before, an update alongside would lock out the old version still here.
      const asked = get().sessions[id]
      if (asked?.preflight && !asked.alongside) alongside(asked.preflight)
      // The owner was already told before the install; the check after it is for versions that could not say.
      if (get().sessions[id]?.preflight?.known) void useCompat.getState().load()
      else await useCompat.getState().checkAfterInstall(id, () => installedOf(get().installs))
    }
    if (operation === "uninstall" && get().sessions[id]?.outcome?.event === "removed") void useCompat.getState().load()
    const st = get()
    const nothingLeft = Object.values(st.installs).every((copies) => copies.length === 0)
    if (operation === "uninstall" && st.sessions[id]?.outcome?.event === "removed" && nothingLeft) {
      set({ offerClear: true })
    }
  }

  // Rust checks again that nothing installed uses the folders; a failed uninstall never reaches it.
  const deleteData = async (id: string) => {
    const session = get().sessions[id]
    if (!session?.data || session.outcome?.event !== "removed") return
    const setData = (data: DataDeletion) => patchSession(id, (s) => ({ ...s, data }))
    const { bytes } = session.data
    setData({ state: "deleting", bytes })
    try {
      await platform.clearStorage(id)
      setData({ state: "deleted", bytes })
    } catch (e) {
      setData({ state: "failed", bytes, message: errorText(e) })
    }
    await useStorage.getState().load()
  }

  const joined = (st: ToolsState, id: string) =>
    Object.values(st.sessions).some((s) => s.operation === "install" && !s.outcome && !asksOwner(s))
      ? [...st.batch.filter((other) => other !== id), id]
      : [id]

  // npm and pnpm do not like two global operations at once, so they queue and run one by one.
  const enqueue = (id: string, operation: Operation, extra: Partial<InstallSession> = {}) => {
    const current = get().sessions[id]
    if (current && !current.outcome) return Promise.resolve()
    const session: InstallSession = { operation, step: "queued", log: [], outcome: null, ...extra }
    set((st) => ({
      sessions: { ...st.sessions, [id]: session },
      batch: operation === "install" ? joined(st, id) : st.batch,
    }))
    return drain()
  }

  // Asked on the tool's turn, not when it was queued, so it sees what the tools before it in a batch installed.
  // A warning holds the tool at "preflight" and the queue moves on to the others.
  const storeAllows = async (id: string) => {
    patchSession(id, (s) => ({ ...s, step: "preflight", check: false }))
    const preflight = await platform.storePreflight(id).catch(() => undefined)
    if (get().sessions[id]?.step !== "preflight") return false
    const warns = preflightWarns(preflight)
    if (preflight) patchSession(id, (s) => ({ ...s, preflight, ...(warns && s.shut ? { closed: [] } : {}) }))
    return !warns
  }

  // The check already covered these, so the check after each install would only repeat it. Their panels start shut:
  // opening them would push the row the owner clicked down the page, and each row's own line shows its progress.
  const alongside = (preflight: Preflight) => {
    for (const other of preflight.alsoUpdate) {
      const id = ownerId(other.id)
      if (get().sessions[id] && !get().sessions[id]?.outcome) continue
      const session: InstallSession = {
        operation: "install",
        step: "queued",
        log: [],
        outcome: null,
        preflight,
        alongside: true,
        closed: samePackage(id).map((t) => t.id),
      }
      set((st) => ({
        sessions: { ...st.sessions, [id]: session },
        batch: [...st.batch.filter((b) => b !== id), id],
      }))
    }
  }

  // Only the real app keeps an answer across starts; the browser build's mock scenarios must each start clean.
  const keep = platform.kind === "tauri"
  const persist = () => {
    // A WireCat Box's tools are not this computer's: what is kept across starts stays this computer's own.
    if (!keep || platform.box) return
    const { installs, latest, switchFrom, deprecated } = get()
    const tools = Object.entries(installs).map(([id, copies]) => ({
      id,
      installs: copies,
      switchFrom: switchFrom[id] ?? null,
    }))
    save({ tools, latest, deprecated })
  }
  const saved = keep ? readSaved() : null

  const redetect = async (fresh: boolean) => {
    const asked = platform
    const detected = await asked.detectTools(fresh)
    // The window turned to the other computer (a WireCat Box, or back) while this one answered.
    if (platform !== asked) return
    set({
      installs: Object.fromEntries(detected.map((d) => [d.id, d.installs])),
      switchFrom: Object.fromEntries(detected.flatMap((d) => (d.switchFrom ? [[d.id, d.switchFrom]] : []))),
      checked: true,
    })
    persist()
  }

  return {
    installs: Object.fromEntries((saved?.tools ?? []).map((t) => [t.id, t.installs])),
    switchFrom: Object.fromEntries((saved?.tools ?? []).flatMap((t) => (t.switchFrom ? [[t.id, t.switchFrom]] : []))),
    latest: saved?.latest ?? null,
    deprecated: saved?.deprecated ?? {},
    sessions: {},
    batch: [],
    offerClear: false,
    expanded: null,
    refreshing: false,
    refreshedAt: 0,
    checkingLatest: false,
    checked: false,
    error: null,

    async refresh(fresh = false) {
      set({ refreshing: true, error: null })
      // npm answers slowly, so the update check runs alongside detection instead of after it.
      void get().askLatest(fresh)
      const system = useSystem.getState()
      try {
        await Promise.all([fresh || !system.readiness ? system.refresh() : null, redetect(fresh)])
        // Compatibility asks every tool's store info: once a session, on Check again, and after an install.
        if (fresh || useCompat.getState().compat === undefined) useCompat.getState().load()
      } catch (e) {
        set({ error: { message: errorText(e) } })
      } finally {
        set({ refreshing: false, refreshedAt: Date.now() })
      }
    },
    async askLatest(fresh = false) {
      set({ checkingLatest: true })
      try {
        const asked = platform
        const answer = await asked.latestVersions(fresh)
        if (platform !== asked) return
        // npm answers per package: one that timed out keeps the version known before, or its update would vanish.
        const known = get().latest
        const latest = Object.fromEntries(Object.entries(answer).map(([id, v]) => [id, v ?? known?.[id] ?? null]))
        set({ latest, checkingLatest: false })
      } catch {
        set((st) => ({ latest: st.latest ?? {}, checkingLatest: false }))
        return
      }
      persist()
      platform.deprecatedTools().then(
        (deprecated) => {
          set({ deprecated })
          persist()
        },
        () => {},
      )
    },
    refreshIfStale() {
      if (get().refreshing || Date.now() - get().refreshedAt < STALE_AFTER_MS) return
      void get().refresh()
    },

    install: (id, options) => {
      const tool = findTool(ownerId(id))
      // An own tool installs only the version its review showed, so every Install or Update opens that review.
      if (tool && isOwn(tool)) {
        useNav.getState().go("tools")
        useOwnDialog.getState().show({ pkg: tool.package, name: tool.name })
        return Promise.resolve()
      }
      const owner = ownerId(id)
      return enqueue(owner, "install", {
        ...(options?.check ? { check: true } : {}),
        ...(options?.shut ? { shut: true, closed: samePackage(owner).map((t) => t.id) } : {}),
      })
    },
    async proceed(given) {
      const id = ownerId(given)
      if (get().sessions[id]?.step !== "preflight") return
      patchSession(id, (s) => ({ ...s, step: "queued" }))
      await drain()
    },
    uninstall: (id, deleteBytes) =>
      enqueue(
        ownerId(id),
        "uninstall",
        deleteBytes === undefined ? {} : { data: { state: "waiting", bytes: deleteBytes } },
      ),
    closeOffer: () => set({ offerClear: false }),

    async cancel(given) {
      const id = ownerId(given)
      if (get().sessions[id]?.step === "preflight") {
        set((st) => {
          const { [id]: _, ...rest } = st.sessions
          return { sessions: rest }
        })
        return
      }
      if (get().sessions[id]?.step === "queued") {
        patchSession(id, (s) => ({
          ...s,
          outcome: { event: "failed", reason: "cancelled", message: "", hint: null },
        }))
        return
      }
      await platform.cancelInstall(id)
    },

    dismiss(id) {
      set((st) => {
        const owner = ownerId(id)
        const session = st.sessions[owner]
        if (!session) return {}
        const closed = [...(session.closed ?? []), id]
        if (samePackage(id).every((t) => closed.includes(t.id))) {
          const { [owner]: _, ...rest } = st.sessions
          return { sessions: rest }
        }
        return { sessions: { ...st.sessions, [owner]: { ...session, closed } } }
      })
    },

    toggle(id) {
      set((st) => ({ expanded: st.expanded === id ? null : id }))
    },
  }
})

/** A deprecated package is offered to nobody new; a computer that has it keeps its row, which says why. */
export const offered = (s: Pick<ToolsState, "deprecated" | "installs">, id: string) =>
  !s.deprecated[id] || Boolean(s.installs[id]?.length)
