import { describe, expect, it } from "vitest"
import { ownerMissing, ownerName, ownerProblem } from "./crm-owner"

describe("ownerProblem", () => {
  it("sorts a refusal into the way out the page words itself", () => {
    expect(ownerProblem({ code: "needs_update", reason: null })).toBe("tooOld")
    expect(ownerProblem({ code: "validation_error", reason: "hubspot.owner-unknown" })).toBe("unknown")
    expect(ownerProblem({ code: "validation_error", reason: "offline.refused" })).toBe("offline")
    expect(ownerProblem({ code: "network_error", reason: null })).toBe("offline")
    expect(ownerProblem({ code: "authentication_error", reason: null })).toBe("signedOut")
    expect(ownerProblem({ code: "internal_error", reason: null })).toBe("failed")
  })
})

describe("ownerName", () => {
  it("names an owner by name, else address, else id", () => {
    expect(ownerName({ id: "101", name: "Alice Example", email: "alice@example.org" })).toBe("Alice Example")
    expect(ownerName({ id: "102", name: null, email: "boris@example.org" })).toBe("boris@example.org")
    expect(ownerName({ id: "103", name: null, email: null })).toBe("103")
  })
})

describe("ownerMissing", () => {
  it("is the sync's refusal for a profile with no owner named", () => {
    expect(ownerMissing("hubspot.owner-missing")).toBe(true)
    expect(ownerMissing("hubspot.owner-unknown")).toBe(false)
    expect(ownerMissing(null)).toBe(false)
  })
})
