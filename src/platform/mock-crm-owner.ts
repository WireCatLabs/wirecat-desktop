import type { CrmOwner } from "./bindings"
import { delay } from "./mock-delay"
import type { Platform } from "./types"

// HubSpot's owner (hubspot-cli 0.12.0): `users list`, `session status --check` and `session update --owner`. Synthetic
// colleagues only. `?hubspot-owner=signin` signs HubSpot in through its setup flow with a sample key and opens the
// picker, nobody chosen; `again` is the same sign-in for an account that already named Boris; `unavailable` is a flow
// that does not load, which leaves only the terminal; `many` is an account with more owners than one page;
// `chosen` opens the Tools page's HubSpot account with its owner panel, Alice chosen; `list-fail` cannot reach HubSpot
// to list the owners; `set-fail` refuses the save (`hubspot.owner-unknown`); `old` is a hubspot 0.11 without the
// commands; `missing` starts a sync that fails because no owner is named (`hubspot.owner-missing`), which leads to the
// panel.

const query = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search)
const scenario = query.get("hubspot-owner")

/** hubspot's own sign-in steps, cut to the key: the window draws them, and the done step adds the owner picker. */
export const HUBSPOT_FLOW = {
  format: "wirecat.setup",
  version: 1,
  tool: "hubspot",
  requires: ["run"],
  start: "key",
  steps: {
    key: {
      title: "key.title",
      blocks: [
        { type: "text", text: "key.where" },
        { type: "input", id: "token", secret: "token", input: "password", label: "key.label" },
      ],
      next: "check",
    },
    check: {
      kind: "run",
      title: "check.title",
      action: "apply",
      next: [{ when: { result: "check", is: "ok" }, to: "done" }, { to: "key" }],
    },
    done: { kind: "done", title: "done.title" },
  },
  texts: {
    en: {
      "key.title": "Your HubSpot service key",
      "key.where": "Make a service key in HubSpot under Settings, Integrations, Service keys.",
      "key.label": "Service key",
      "check.title": "Checking the key",
      "done.title": "HubSpot is connected",
    },
  },
}

/** The flow answers only in the sign-in scenarios; `unavailable` and every other load keep it from loading. */
export const hubspotFlowShown = scenario !== null && scenario !== "unavailable"

const OWNERS: CrmOwner[] = [
  { id: "101", name: "Alice Example", email: "alice@example.org" },
  { id: "102", name: "Boris Example", email: "boris@example.org" },
  { id: "103", name: "Carmen Example", email: "carmen@example.org" },
  { id: "104", name: null, email: "sales@example.org" },
]

const TOO_OLD = {
  result: "failed",
  message: "This version cannot name who you are in the account yet. Update it on the Tools page.",
  code: "needs_update",
  reason: null,
} as const

export function crmOwnerMock(): Pick<Platform, "crmOwnersList" | "crmOwnerShow" | "crmOwnerSet"> {
  let current: CrmOwner | null =
    scenario === "chosen" ? (OWNERS[0] ?? null) : scenario === "again" ? (OWNERS[1] ?? null) : null
  return {
    async crmOwnersList() {
      await delay(600)
      if (scenario === "old") return TOO_OLD
      if (scenario === "list-fail")
        return { result: "failed", message: "cannot reach api.hubapi.com", code: "network_error", reason: null }
      return { result: "listed", owners: OWNERS, partial: scenario === "many" }
    },
    async crmOwnerShow() {
      await delay(400)
      if (scenario === "old") return TOO_OLD
      return { result: "shown", owner: current }
    },
    async crmOwnerSet(_id, _profile, owner) {
      await delay(500)
      if (scenario === "old") return TOO_OLD
      if (scenario === "set-fail")
        return {
          result: "failed",
          message: `${owner} is not an active owner of this account`,
          code: "validation_error",
          reason: "hubspot.owner-unknown",
        }
      current = OWNERS.find((o) => o.id === owner) ?? { id: owner, name: null, email: null }
      return { result: "saved", owner: current }
    },
  }
}
