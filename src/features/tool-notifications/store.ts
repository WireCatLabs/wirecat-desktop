import { useEffect } from "react"
import { create } from "zustand"
import { findTool } from "@/domain/catalog"
import { without } from "@/domain/record"
import { freshNotices, placeOf } from "@/domain/tool-notifications"
import { messagesOf } from "@/i18n"
import { platform } from "@/platform/bridge"
import type { ToolNotification } from "@/platform/tool-notifications-schemas"
import { errorText } from "@/shared/errors"
import { openTool, openToolAt } from "@/shared/go-tool"
import { toolNotificationMessages } from "./messages"

/** The bell counts this many at most; past it, it says "more than". */
export const UNREAD_LIMIT = 50
const PAGE = 20
/** The rules' section on the Settings page, where the bell's link goes. */
export const RULES_SECTION = "tool-alerts"
/** A new alert waits at most this long for its notice: wcat makes notifications at the end of a tool's command. */
const WATCH_EVERY_MS = 60_000

type Op = "read" | "retry"

type ToolNotificationsState = {
  /** null until wcat first answers; `old` hides the bell. */
  gate: null | "ready" | { version: string | null; need: string }
  unread: ToolNotification[]
  moreUnread: boolean
  /** The last unread read failed; the bell keeps the count it had. */
  error: string | null
  open: boolean
  /** The panel's list, newest first, read ones too; null until its first page arrives. */
  items: ToolNotification[] | null
  next: string | null
  listError: string | null
  paging: boolean
  busy: Record<string, Op>
  failed: Record<string, string>
  done: Record<string, Op>
  /** The highest id the bell has seen since the app started; never saved, so a start announces nothing old. */
  seenUpTo: number | null
  /** Seen, but its notice waits for quiet hours to end or for the tool to settle `os`. */
  waiting: number[]
  poll(): Promise<void>
  show(): void
  close(): void
  toggle(): void
  loadList(): Promise<void>
  older(): Promise<void>
  markRead(id: number): Promise<void>
  markAll(): Promise<void>
  retry(id: number): Promise<void>
  /** The owner opened this one: it is read, and the page it points to opens. */
  openItem(n: ToolNotification): void
  /** A click on this computer's notice for `id`: its page when it points to one, the bell otherwise. */
  clicked(id: number): void
}

const readIn = (list: ToolNotification[] | null, ids: Set<number> | "all") =>
  list?.map((n) => (ids === "all" || ids.has(n.id) ? { ...n, read: true } : n)) ?? null

let polling = false
// A poll that was asked before a mark-read answered would bring back what the owner just marked.
let marks = 0

export const useToolNotifications = create<ToolNotificationsState>((set, get) => {
  const markLocally = (ids: Set<number> | "all") => {
    marks += 1
    set((s) => ({
      unread: ids === "all" ? [] : s.unread.filter((n) => !ids.has(n.id)),
      moreUnread: ids === "all" ? false : s.moreUnread,
      items: readIn(s.items, ids),
    }))
  }

  const act = async (key: string, op: Op, work: () => Promise<void>) => {
    if (get().busy[key]) return
    set((s) => ({ busy: { ...s.busy, [key]: op }, failed: without(s.failed, key), done: without(s.done, key) }))
    try {
      await work()
      set((s) => ({ done: { ...s.done, [key]: op } }))
    } catch (e) {
      set((s) => ({ failed: { ...s.failed, [key]: errorText(e) } }))
    } finally {
      set((s) => ({ busy: without(s.busy, key) }))
    }
  }

  const announce = (n: ToolNotification) => {
    const m = messagesOf(toolNotificationMessages)
    const title = n.title ?? toolNameOf(n)
    // A system notice that cannot show only misses its banner: the bell still has the notification.
    platform.toolNotificationNotify(n.id, title, n.body ?? "", m.noticeOpen, (id) => get().clicked(id)).catch(() => {})
  }

  return {
    gate: null,
    unread: [],
    moreUnread: false,
    error: null,
    open: false,
    items: null,
    next: null,
    listError: null,
    paging: false,
    busy: {},
    failed: {},
    done: {},
    seenUpTo: null,
    waiting: [],

    async poll() {
      if (polling) return
      polling = true
      const asked = marks
      try {
        const answer = await platform.toolNotificationsUnread(UNREAD_LIMIT)
        if (answer.state === "old") {
          set({ gate: { version: answer.version, need: answer.need }, unread: [], error: null })
          return
        }
        const { notify, seenUpTo, waiting } = freshNotices(answer.items, get().seenUpTo, get().waiting)
        const stale = asked !== marks
        set((s) => ({
          gate: "ready",
          unread: stale ? s.unread : answer.items,
          moreUnread: stale ? s.moreUnread : answer.hasMore,
          error: null,
          seenUpTo,
          waiting,
        }))
        for (const n of notify) announce(n)
      } catch (e) {
        set({ error: errorText(e) })
      } finally {
        polling = false
      }
    },

    show() {
      set({ open: true })
      void get().loadList()
    },
    close: () => set({ open: false }),
    toggle: () => (get().open ? get().close() : get().show()),

    async loadList() {
      if (get().paging) return
      set({ listError: null, paging: true })
      try {
        const page = await platform.toolNotificationsList(null, PAGE)
        set({ items: page.items, next: page.nextCursor, failed: {}, done: {} })
      } catch (e) {
        set({ listError: errorText(e) })
      } finally {
        set({ paging: false })
      }
    },

    async older() {
      const { next, paging, items } = get()
      if (!next || paging || !items) return
      set({ paging: true, listError: null })
      try {
        const page = await platform.toolNotificationsList(next, PAGE)
        // The cursor is an offset: an alert that arrived since the first page shifts the next one by a row.
        set((s) => {
          const have = new Set((s.items ?? []).map((n) => n.id))
          return { items: [...(s.items ?? []), ...page.items.filter((n) => !have.has(n.id))], next: page.nextCursor }
        })
      } catch (e) {
        set({ listError: errorText(e) })
      } finally {
        set({ paging: false })
      }
    },

    markRead: (id) =>
      act(String(id), "read", async () => {
        await platform.toolNotificationsMarkRead([id])
        markLocally(new Set([id]))
      }),

    markAll: () =>
      act("all", "read", async () => {
        await platform.toolNotificationsMarkRead(null)
        markLocally("all")
      }),

    retry: (id) =>
      act(String(id), "retry", async () => {
        await platform.toolNotificationsRetry(id)
      }),

    openItem(n) {
      const place = placeOf(n)
      if (!n.read) void get().markRead(n.id)
      if (!place) return
      set({ open: false })
      if (place.place) openToolAt(place.tool, place.place)
      else openTool(place.tool)
    },

    clicked(id) {
      const n = [...get().unread, ...(get().items ?? [])].find((one) => one.id === id)
      if (n && placeOf(n)) return get().openItem(n)
      get().show()
    },
  }
})

/**
 * Reads the unread alerts now and every minute while the app runs, hidden window too: a notice is what the owner
 * sees when the window is not in front.
 */
export function useToolNotificationWatch(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const poll = () => void useToolNotifications.getState().poll()
    poll()
    const timer = setInterval(poll, WATCH_EVERY_MS)
    return () => clearInterval(timer)
  }, [enabled])
}

/** The tool's name as the catalog has it, or its command as the notification gave it. */
export const toolNameOf = (n: ToolNotification) => {
  const place = placeOf(n)
  return (place && findTool(place.tool)?.name) || n.tool
}
