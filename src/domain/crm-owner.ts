import { isNewer } from "./status"

/** One owner of a CRM account, as the CLI lists it: the owner's colleague, shown in the window only. */
export type Owner = { id: string; name: string | null; email: string | null }

/** Why the owner could not be listed, read or saved, in words the page says itself. */
export type OwnerProblem = "tooOld" | "unknown" | "offline" | "signedOut" | "failed"

const NEEDS_UPDATE = "needs_update"

export function ownerProblem(f: { code: string | null; reason: string | null }): OwnerProblem {
  if (f.code === NEEDS_UPDATE) return "tooOld"
  if (f.reason === "hubspot.owner-unknown") return "unknown"
  if (f.reason === "offline.refused" || f.code === "network_error") return "offline"
  if (f.code === "authentication_error") return "signedOut"
  return "failed"
}

/** The line that names an owner: the name, else the address, else the id. */
export const ownerName = (o: Owner) => o.name ?? o.email ?? o.id

/**
 * The tool refused because the profile names no owner, or one no longer active: only a choice fixes it, and the tool's
 * message lists the account's owners, so it is neither shown nor sent in a report.
 */
export const ownerRefusal = (reason: string | null | undefined) =>
  reason === "hubspot.owner-missing" || reason === "hubspot.owner-unknown"

/** The installed version names the owner (catalog `crm.owner`): signing in then ends with the choice. */
export const namesOwner = (
  tool: { crm?: { owner?: { minVersion: string } | undefined } | null } | undefined,
  installed?: string | null,
) => Boolean(tool?.crm?.owner && installed && !isNewer(tool.crm.owner.minVersion, installed))
