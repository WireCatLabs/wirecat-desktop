import { findTool } from "@/domain/catalog"
import digests from "../../scripts/sandbox-seed/agency/digests.json"
import messengers from "../../scripts/sandbox-seed/agency/messengers.json"
import people from "../../scripts/sandbox-seed/agency/people.json"
import projects from "../../scripts/sandbox-seed/agency/projects.json"
import type { DigestItem } from "./bindings"
import { delay } from "./mock-delay"
import type { SearchHit } from "./search-schemas"
import type { Person, Project, Task } from "./task-schemas"
import type { Platform } from "./types"

// `?showcase=agency`: the same healthy machine as `?showcase`, filled with the demo agency's week for burobiz.ai's
// screenshots. The data is the seed set in `scripts/sandbox-seed/agency/` (made from burobiz-ai's world.json by its
// convert.mjs), so its dates count back from now the way the sandbox loader counts them from its anchor; capture with
// `--now` set to the anchor to see the week as the agency saw it.

export const agency =
  new URLSearchParams(typeof window === "undefined" ? "" : window.location.search).get("showcase") === "agency"

export const AGENCY_QUERY = "договор"

const DAY = 86400_000
const OWNER = "b1"
const TOOL_CHANNEL: Record<string, string> = { tg: "telegram", max: "max", wa: "whatsapp" }

const midnight = (daysAgo: number) => {
  const d = new Date(Date.now() - daysAgo * DAY)
  d.setHours(0, 0, 0, 0)
  return d
}
const at = (daysAgo: number, time: string) => {
  const d = midnight(daysAgo)
  d.setHours(Number(time.slice(0, 2)), Number(time.slice(3, 5)))
  return d.toISOString()
}

const personRef = new Map(people.people.map((p, i) => [p.id, `person:${i + 1}`]))
const nameOf = new Map(people.people.map((p) => [p.id, p.name]))

export const AGENCY_PROJECTS: Project[] = projects.projects.map((p, i) => ({
  ref: `project:${i + 1}`,
  key: p.key,
  name: p.name,
}))

const assigned = new Set(projects.tasks.flatMap((t) => ("assignee" in t && t.assignee ? [t.assignee] : [])))
export const AGENCY_PEOPLE: Person[] = people.people
  .filter((p) => assigned.has(p.id))
  .map((p) => ({ ref: personRef.get(p.id) ?? p.id, name: p.id === OWNER ? null : p.name, owner: p.id === OWNER }))

const PRIORITY: Record<string, number> = { critical: 0.92, high: 0.75, medium: 0.5, low: 0.2 }

export function agencyTasks(): (Partial<Task> & Pick<Task, "key" | "title" | "state">)[] {
  const next = new Map<string, number>()
  return projects.tasks.map((t) => {
    const n = (next.get(t.project) ?? 0) + 1
    next.set(t.project, n)
    const agent = "agent" in t ? t.agent : undefined
    const due = "due_in_days" in t ? t.due_in_days : undefined
    return {
      key: `${t.project}-${n}`,
      title: t.title,
      state: t.status as Task["state"],
      priority: "priority" in t && t.priority ? (PRIORITY[t.priority] ?? null) : null,
      assignees: "assignee" in t && t.assignee ? [personRef.get(t.assignee) ?? t.assignee] : [],
      dueAt: due === undefined ? null : at(-due, "17:00"),
      ...(agent ? { agent, claimedBy: agent, claimedUntil: new Date(Date.now() + 40 * 60_000).toISOString() } : {}),
    }
  })
}

type Chat = (typeof messengers.tools.tg.chats)[number]
const chatsOf = (id: string): Chat[] => (messengers.tools as Record<string, { chats: Chat[] }>)[id]?.chats ?? []
const account = (id: string) => (messengers.tools as Record<string, { account: { name: string } }>)[id]?.account

function message(id: string, chat: Chat, n: number) {
  const [daysAgo, time, from, text] = chat.messages[n] as [number, string, string, string]
  const mine = from === "me"
  return {
    ref: `msg:${TOOL_CHANNEL[id]}/1/-100${4001 + chatsOf(id).indexOf(chat)}/${7001 + n}`,
    timestamp: at(daysAgo, time),
    sender_name: mine ? (account(id)?.name ?? null) : (nameOf.get(from) ?? from),
    sender_is_me: mine,
    text,
  }
}

const stem = (word: string) => word.toLowerCase().slice(0, Math.max(4, word.length - 2))

function hits(id: string, query: string): SearchHit[] {
  const words = query.split(/\s+/).filter(Boolean).map(stem)
  return chatsOf(id)
    .flatMap((chat) => chat.messages.map((_, n) => ({ chat, n, m: message(id, chat, n) })))
    .filter(({ m }) => words.every((w) => m.text.toLowerCase().includes(w)))
    .map(({ chat, m }) => ({
      ref: m.ref,
      timestamp: m.timestamp,
      chat_title: chat.title,
      sender_name: m.sender_name,
      sender_is_me: m.sender_is_me,
      excerpt: m.text,
      matched_in: "text",
      score: 1,
      untrusted: ["chat_title", "sender_name", "excerpt"],
    }))
}

function context(id: string, ref: string) {
  const chat = chatsOf(id).find((c) => c.messages.some((_, n) => message(id, c, n).ref === ref))
  if (!chat) return null
  return {
    items: chat.messages.map((_, n) => {
      const m = message(id, chat, n)
      return { ...m, attachments: [], anchor: m.ref === ref ? true : undefined }
    }),
  }
}

const days = digests.days.map((d) => {
  const date = midnight(d.days_ago)
  const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
  const stamp = `${iso}T${digests.digest.at.replace(":", "-")}-00Z`
  return {
    day: { date: iso, stamp, summary: d.report.summary, report: true, backfill: false },
    digest: { date: iso, stamp, document: { ...d.report, date: iso }, text: d.text, refused: false, invalid: null },
  }
})

export function agencyMock(base: Platform): Partial<Platform> {
  return {
    async listProfiles(id) {
      const profile = (messengers.tools as Record<string, { profile: string }>)[id]?.profile
      if (profile) {
        await delay(200)
        return [{ name: profile, signedIn: true }]
      }
      return base.listProfiles(id)
    },
    async searchStore(id, profile, query, limit, page) {
      const answer = await base.searchStore(id, profile, query, limit, page)
      if (answer.kind !== "hits" || findTool(id)?.search?.what !== "messages") return answer
      const found = hits(id, query)
      return {
        kind: "hits",
        hits: found,
        hasMore: false,
        paged: answer.paged,
        notes: [],
        total: { value: found.length, relation: "eq" },
      }
    },
    async searchContext(id, profile, reference) {
      const body = context(id, reference)
      if (!body) return base.searchContext(id, profile, reference)
      await delay(300)
      return { kind: "found", body }
    },
    async digestList() {
      await delay(250)
      return days.map((d) => d.day)
    },
    async digestShow(date) {
      await delay(200)
      const found = days.find((d) => d.day.date === date)
      if (!found) throw new Error(`no digest for ${date}`)
      return found.digest
    },
    async digestBook() {
      const book = await base.digestBook()
      if (book.state !== "ready") return book
      const own = book.digests.find((d) => d.name === digests.digest.name)
      const item: DigestItem[] = own
        ? [{ ...own, title: digests.digest.title, times: [digests.digest.at], brief: null }]
        : []
      return { ...book, digests: item, others: [] }
    },
  }
}
