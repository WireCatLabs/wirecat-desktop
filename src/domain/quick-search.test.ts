import { describe, expect, it } from "vitest"
import {
  groupHits,
  groupOrder,
  mergeHits,
  PER_GROUP,
  queryState,
  quickHit,
  quickPerson,
  shortcutLabel,
  shortcutOf,
  step,
} from "./quick-search"

const hit = (over: Record<string, unknown>) => ({
  provider: "x",
  account: "a",
  title: "T",
  timestamp: "2026-11-29T10:00:00Z",
  excerpt: "e",
  ...over,
})

describe("quick search", () => {
  it("asks wcat from three characters, counted as letters, not bytes", () => {
    expect(queryState("")).toBe("empty")
    expect(queryState("  ")).toBe("empty")
    expect(queryState("si")).toBe("short")
    expect(queryState("яд")).toBe("short")
    expect(queryState("бюд")).toBe("ready")
    expect(queryState(" ab ")).toBe("short")
  })

  it("opens each kind the way its own page does, else at its address, else in the detail pane", () => {
    const way = (over: Record<string, unknown>) => quickHit(hit(over), 0).way
    expect(way({ kind: "message", ref: "msg:telegram/1/77/42" })).toBe("conversation")
    expect(way({ kind: "mail", ref: "msg:email/owner%40example.com/5005/6006" })).toBe("conversation")
    expect(way({ kind: "meeting", ref: "meeting:4/77" })).toBe("meeting")
    expect(way({ kind: "document", ref: "document:40", url: "https://docs.example.com/d/1" })).toBe("document")
    expect(way({ kind: "deal", ref: "deal:1" })).toBe("card")
    expect(way({ kind: "lead", ref: "lead:3" })).toBe("card")
    expect(way({ kind: "event", ref: "event:665", url: "https://calendar.example.com/e/665" })).toBe("link")
    expect(way({ kind: "note", ref: "note:1" })).toBe("note")
    expect(way({ kind: "message", ref: "msg:broken" })).toBe("detail")
    expect(way({ kind: "issue", ref: "issue:1", url: "javascript:alert(1)" })).toBe("detail")
  })

  it("shows the sender, the owner as themself, the time and the excerpt", () => {
    const shown = quickHit(
      hit({ kind: "message", ref: "msg:telegram/1/2/3", sender_name: "Ana", sender_is_me: true }),
      0,
    )
    expect(shown).toMatchObject({ key: "msg:telegram/1/2/3", title: "T", who: "Ana", fromMe: true, text: "e" })
    expect(quickHit(hit({ kind: "note", ref: "note:2", title: null }), 1).title).toBeNull()
  })

  it("names the tool each hit came from, and wcat itself for what was written in it", () => {
    const source = (over: Record<string, unknown>) => quickHit(hit(over), 0).source
    expect(source({ kind: "message", ref: "msg:telegram/1/2/3", provider: "telegram" })).toBe("tg")
    expect(source({ kind: "message", ref: "msg:whatsapp/7/1/2", provider: "whatsapp" })).toBe("wa")
    expect(source({ kind: "mail", provider: "email" })).toBe("email")
    expect(source({ kind: "document", provider: "google-drive" })).toBe("drive")
    expect(source({ kind: "deal", provider: "bitrix24" })).toBe("bitrix")
    expect(source({ kind: "note", provider: "notes", account: "vault-1" })).toBe("files")
    expect(source({ kind: "note", provider: "notes", account: "internal" })).toBe("memo")
  })

  it("opens a linked person in Contacts and keeps a contact never linked in the detail pane", () => {
    const lena = quickPerson(
      {
        ref: "person:7",
        name: "Lena Ortiz",
        identities: [
          { provider: "telegram", name: "Lena", username: "lena_o" },
          { provider: "email", name: null, username: null },
        ],
      },
      0,
    )
    expect(lena).toMatchObject({ kind: "person", way: "person", title: "Lena Ortiz", text: "@lena_o", source: "tg" })
    expect(lena.identities.map((i) => i.source)).toEqual(["tg", "email"])
    expect(quickPerson({ ref: "contact:telegram/9", name: null, identities: [] }, 1)).toMatchObject({
      way: "detail",
      title: null,
    })
  })

  it("groups hits by kind with people first, a few each, and the rest behind a row", () => {
    const messages = Array.from({ length: PER_GROUP + 2 }, (_, i) =>
      quickHit(hit({ kind: "message", ref: `msg:telegram/1/2/${i}` }), i),
    )
    const mail = quickHit(hit({ kind: "mail", ref: "msg:email/a/1/2" }), 9)
    const deal = quickHit(hit({ kind: "deal", ref: "deal:1" }), 10)
    const person = quickPerson({ ref: "person:1", name: "Ana", identities: [] }, 0)
    const hits = [deal, ...messages, mail]
    const groups = groupHits([person], hits, groupOrder(hits), [])
    expect(groups.map((g) => g.group)).toEqual(["people", "records", "messages", "mail"])
    expect(groups[2]?.rows.map((r) => r.kind)).toEqual([...Array(PER_GROUP).fill("hit"), "more"])
    expect(groups[2]?.rows.at(-1)).toMatchObject({ kind: "more", count: 2 })
    expect(groupHits([], hits, groupOrder(hits), ["messages"])[1]?.rows).toHaveLength(PER_GROUP + 2)
  })

  it("keeps the rows on screen in place when a later answer adds to them", () => {
    const a = quickHit(hit({ kind: "message", ref: "msg:telegram/1/2/1" }), 0)
    const b = quickHit(hit({ kind: "message", ref: "msg:telegram/1/2/2" }), 1)
    const c = quickHit(hit({ kind: "note", ref: "note:3" }), 2)
    expect(mergeHits([a, b], [c, b, a]).map((h) => h.key)).toEqual([a.key, b.key, c.key])
  })

  it("wraps Up and Down at both ends", () => {
    expect(step(0, 3, -1)).toBe(2)
    expect(step(2, 3, 1)).toBe(0)
    expect(step(0, 0, 1)).toBe(0)
  })

  it("reads a pressed shortcut by key position and refuses one without Ctrl, Alt or Cmd", () => {
    const key = (code: string, mods: Partial<Record<"ctrlKey" | "altKey" | "shiftKey" | "metaKey", boolean>>) => ({
      code,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      metaKey: false,
      ...mods,
    })
    expect(shortcutOf(key("Space", { ctrlKey: true, altKey: true, shiftKey: true }), false)).toBe(
      "CommandOrControl+Alt+Shift+Space",
    )
    expect(shortcutOf(key("KeyK", { metaKey: true, shiftKey: true }), true)).toBe("CommandOrControl+Shift+KeyK")
    expect(shortcutOf(key("KeyK", { ctrlKey: true }), true)).toBe("Control+KeyK")
    expect(shortcutOf(key("KeyK", { shiftKey: true }), false)).toBeNull()
    expect(shortcutOf(key("ControlLeft", { ctrlKey: true }), false)).toBeNull()
  })

  it("names a shortcut as the keyboard does", () => {
    expect(shortcutLabel("CommandOrControl+Alt+Shift+Space", false)).toBe("Ctrl+Alt+Shift+Space")
    expect(shortcutLabel("CommandOrControl+Alt+Shift+Space", true)).toBe("⌘⌥⇧Space")
    expect(shortcutLabel("Super+KeyK", false)).toBe("Win+K")
  })
})
