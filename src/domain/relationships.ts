/**
 * How each relationship stands (CRM relations plan §2.4), as memo derives it: the owner wrote or confirmed it, a
 * source such as a CRM says so, an agent proposed it, or it no longer holds.
 */
export const STANDINGS = ["proposed", "confirmed", "reported", "ended"] as const
export type Standing = (typeof STANDINGS)[number]

export const standingOf = (s: string | null | undefined): Standing | null =>
  STANDINGS.includes(s as Standing) ? (s as Standing) : null

/** Waiting for the owner warns; the owner's own stands out; what a source reports or what ended stays quiet. */
export const standingTone = (s: Standing): "warn" | "brand" | "neutral" =>
  s === "proposed" ? "warn" : s === "confirmed" ? "brand" : "neutral"

export type OwnerRole = {
  list: string
  id: string
  label: string | null
  labels?: Readonly<Record<string, string>> | null | undefined
  builtIn: boolean
}

/**
 * A role in the reader's language: a built-in one the app has words for, the owner's own by the label the owner gave
 * it, anything else by its id. Built-in ids are memo's (`decision-maker`), so a newer memo's role still reads.
 */
export function roleLabel(
  role: string,
  roles: readonly OwnerRole[],
  words: Readonly<Record<string, string>>,
  lang?: string,
): string {
  const own = roles.find((r) => r.id === role && !r.builtIn)?.label
  const memo = lang ? roles.find((r) => r.id === role)?.labels?.[lang] : undefined
  return own ?? memo ?? words[role] ?? role.replaceAll("-", " ")
}

type RelationLike = {
  kind: string
  subject: string | null
  subjectName: string | null
  target: string | null
  targetName: string | null
  role?: string | null | undefined
}

export type RelationEnd = { ref: string | null; name: string; kind: string }

const endOf = (ref: string | null, name: string | null): RelationEnd => ({
  ref,
  name: name ?? ref ?? "",
  kind: ref?.slice(0, Math.max(0, ref.indexOf(":"))) ?? "",
})

/**
 * A relationship as a sentence needs to know whose role it is. A role always describes the person: a member's part in
 * an organization, a person's part in a deal, and a source's "owner" of a document (Drive writes the document first).
 */
export function relationParts(e: RelationLike) {
  const from = endOf(e.subject, e.subjectName)
  const to = endOf(e.target, e.targetName)
  const holderIsTo = to.kind === "person" && from.kind !== "person"
  return {
    kind: e.kind,
    role: e.role ?? null,
    from,
    to,
    holder: holderIsTo ? to : from,
    other: holderIsTo ? from : to,
  }
}

export type RelationParts = ReturnType<typeof relationParts>

/** The role lists memo offers for a relationship, by the end that is not the person; free text elsewhere. */
export function roleListFor(p: RelationParts): "organization" | "project" | "deal" | "contract" | null {
  const k = p.other.kind
  return k === "organization" || k === "project" || k === "deal" || k === "contract" ? k : null
}

/**
 * The id memo stores for a role the owner names (`Board member` is `board-member`): lowercase Latin letters, digits and
 * dashes. A name with none of those (`Совет директоров`) gets a short made-up id; it reads by its name anyway.
 */
export function roleIdOf(name: string, now = Date.now()): string {
  const id = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32)
    .replace(/-+$/, "")
  // memo takes an id only when it starts with a letter.
  if (/^[0-9]/.test(id)) return `r-${id}`
  return id || `own-${now.toString(36)}`
}

/** wcat's built-in roles of a person in an organization, and on a deal or lead, in its own order. */
export const ORGANIZATION_ROLES = [
  "employee",
  "contractor",
  "founder",
  "owner",
  "manager",
  "adviser",
  "contact",
] as const
export const DEAL_ROLES = ["owner", "contact", "decision-maker", "influencer"] as const

/**
 * What the owner can do with one relationship where it shows: an agent's proposal is confirmed or turned down; a link a
 * source reported is confirmed, given another role or ended; his own link is given another role or ended.
 */
export function relationActions(standing: string, reference: string | null) {
  const proposal = reference?.startsWith("relationship:") ?? false
  const link = reference?.startsWith("link:") ?? false
  return {
    confirm: (proposal && standing === "proposed") || (link && standing === "reported"),
    reject: proposal && standing === "proposed",
    role: (link && (standing === "reported" || standing === "confirmed")) || (proposal && standing === "proposed"),
    end: link && (standing === "reported" || standing === "confirmed"),
  }
}
