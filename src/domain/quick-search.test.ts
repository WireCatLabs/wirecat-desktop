import { describe, expect, it } from "vitest"
import { queryState, quickHit, shortcutLabel, shortcutOf, step } from "./quick-search"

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
    expect(way({ kind: "note", ref: "note:1" })).toBe("detail")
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
