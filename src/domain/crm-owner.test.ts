import { describe, expect, it } from "vitest"
import { namesOwner, ownerName, ownerProblem, ownerRefusal } from "./crm-owner"

describe("ownerProblem", () => {
  it("sorts a refusal into the way out the page words itself", () => {
    expect(ownerProblem({ code: "not_installed", reason: null })).toBe("missing")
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

describe("ownerRefusal", () => {
  it("is a refusal only a choice of owner fixes: none named, or one no longer active", () => {
    expect(ownerRefusal("hubspot.owner-missing")).toBe(true)
    expect(ownerRefusal("hubspot.owner-unknown")).toBe(true)
    expect(ownerRefusal("profile.locked")).toBe(false)
    expect(ownerRefusal(null)).toBe(false)
  })
})

describe("namesOwner", () => {
  it("holds only for an installed version from the catalog's owner release on", () => {
    const hubspot = { crm: { owner: { minVersion: "0.12.0" } } }
    expect(namesOwner(hubspot, "0.12.0")).toBe(true)
    expect(namesOwner(hubspot, "0.13.1")).toBe(true)
    expect(namesOwner(hubspot, "0.11.9")).toBe(false)
    expect(namesOwner(hubspot, "0.12.0-dev")).toBe(false)
    expect(namesOwner(hubspot, "0.12.1-dev")).toBe(true)
    expect(namesOwner(hubspot, undefined)).toBe(false)
    expect(namesOwner({ crm: null }, "1.0.0")).toBe(false)
  })
})
