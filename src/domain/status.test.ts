import { describe, expect, it } from "vitest"
import { isNewer, meetsMin, toolStatus } from "./status"

const install = (version: string | null, problem: string | null = null) => ({
  path: "~/bin/tg",
  version,
  manager: "npm",
  problem,
})

describe("toolStatus", () => {
  it("is checking until detection answers", () => {
    expect(toolStatus(undefined, null)).toEqual({ kind: "checking" })
  })

  it("is missing with no executable on PATH", () => {
    expect(toolStatus([], "1.0.0")).toEqual({ kind: "missing" })
  })

  it("is broken when the first copy does not start", () => {
    expect(toolStatus([install(null, "SyntaxError")], null)).toEqual({ kind: "broken", problem: "SyntaxError" })
  })

  it("offers an update only when npm reports a newer version", () => {
    expect(toolStatus([install("0.6.0")], "0.7.0")).toEqual({ kind: "outdated", version: "0.6.0", latest: "0.7.0" })
    expect(toolStatus([install("0.7.0")], "0.7.0")).toEqual({ kind: "ready", version: "0.7.0", checkingUpdates: false })
    expect(toolStatus([install("0.7.0")], null)).toEqual({ kind: "ready", version: "0.7.0", checkingUpdates: false })
  })

  it("offers the switch while the program a tool replaced is here, with or without the tool itself", () => {
    expect(toolStatus([], "1.0.0", undefined, "memo")).toEqual({
      kind: "outdated",
      version: "",
      latest: "1.0.0",
      switchFrom: "memo",
    })
    expect(toolStatus([install("2.0.0")], null, undefined, "memo")).toMatchObject({
      kind: "outdated",
      version: "2.0.0",
      switchFrom: "memo",
    })
  })

  it("does not call a tool up to date before npm answers", () => {
    expect(toolStatus([install("0.6.0")], undefined)).toEqual({
      kind: "ready",
      version: "0.6.0",
      checkingUpdates: true,
    })
  })

  it("follows a running install over what is on disk", () => {
    const session = { operation: "install" as const, step: "install" as const, log: [], outcome: null }
    expect(toolStatus([], "1.0.0", session)).toEqual({ kind: "working", operation: "install", step: "install" })
  })
})

describe("meetsMin", () => {
  it("orders versions as Rust's semver does, pre-releases before their release", () => {
    expect(meetsMin("0.12.0", "0.12.0")).toBe(true)
    expect(meetsMin("0.12.0-dev", "0.12.0")).toBe(false)
    expect(meetsMin("0.12.0", "0.12.0-rc.1")).toBe(true)
    expect(meetsMin("0.12.0-rc.10", "0.12.0-rc.2")).toBe(true)
    expect(meetsMin("0.11.9", "0.12.0")).toBe(false)
    expect(meetsMin("1.0.0", "0.12.0")).toBe(true)
    expect(meetsMin("unknown", "0.12.0")).toBe(false)
    expect(meetsMin(null, "0.12.0")).toBe(false)
  })
})

describe("isNewer", () => {
  it("compares numerically, not as text", () => {
    expect(isNewer("0.10.0", "0.9.9")).toBe(true)
    expect(isNewer("1.0.0", "1.0.0")).toBe(false)
    expect(isNewer("1.0.0-beta.1", "0.9.0")).toBe(true)
  })
})
