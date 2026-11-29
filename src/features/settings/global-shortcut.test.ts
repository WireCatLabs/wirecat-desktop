import { afterEach, describe, expect, it, vi } from "vitest"
import { platform } from "@/platform/bridge"
import { DEFAULT_SHORTCUT, useGlobalShortcutStore } from "./global-shortcut"

describe("the system-wide shortcut", () => {
  afterEach(() => vi.restoreAllMocks())

  it("keeps the working shortcut when the system refuses a new one", async () => {
    vi.spyOn(platform, "globalShortcutSet")
      .mockResolvedValueOnce({ kind: "on", shortcut: DEFAULT_SHORTCUT })
      .mockRejectedValueOnce(new Error("HotKey already registered"))
    await useGlobalShortcutStore.getState().set(DEFAULT_SHORTCUT)
    await useGlobalShortcutStore.getState().set("CommandOrControl+KeyJ")
    expect(useGlobalShortcutStore.getState()).toMatchObject({
      shortcut: DEFAULT_SHORTCUT,
      answer: { kind: "on", shortcut: DEFAULT_SHORTCUT },
      error: "HotKey already registered",
      busy: false,
    })
  })
})
