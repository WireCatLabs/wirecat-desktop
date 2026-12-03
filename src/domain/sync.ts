import { ownerRefusal } from "./crm-owner"

/** What a sync brings in and where, in the words the result uses. */
/** `records` is any own tool's data: its manifest names it in free text, which has no plural forms to count with. */
/** `tracker` is an issue tracker's copy (Linear): cli-core's tracker sync counts what it saved per list. */
/** `events` is a calendar's copy (gcal): cli-core's calendar sync counts what it saved per calendar, as a tracker's. */
/** `content` is a site's posts and pages (WordPress): cli-core's content sync counts what it saved per kind, as a tracker's. */
export type SyncWhat =
  | "messages"
  | "files"
  | "meetings"
  | "calls"
  | "notes and mail"
  | "notes"
  | "mail"
  | "records"
  | "tracker"
  | "events"
  | "content"

/** What a memo sync sent to the hosted model while search rewriting is on; `reason` is memo's English, masked. */
export type SyncEnrichment = {
  status: string
  sent: number
  enriched: number
  failed: number
  left: number
  costUsd: number | null
  reason: string | null
  reasonId: string | null
}

export type SyncSummary = {
  new: number
  places: number
  failed: number
  left: number
  complete: boolean
  enrichment?: SyncEnrichment | null
}

export type SyncFailure = {
  message: string
  code: string | null
  reason: string | null
  run: string | null
  /** The wait the service asked for, when the tool reported one. */
  retryAfterMs?: number | null
}

/** Why a sync failed, in the categories the interface explains; `failed` shows the tool's own message. */
export type AdviceKind =
  | "timeout"
  | "busy"
  | "update"
  | "signedOut"
  | "keyring"
  | "rateLimited"
  | "unreachable"
  | "refused"
  | "owner"
  | "failed"

export type Advice = {
  kind: AdviceKind
  again: boolean
  signIn: boolean
  report: boolean
  /** Offer the tool's update, when there is one: the tool may be the side that is behind. */
  update?: boolean
  /** The run is on the Logs page, so the text can point there. */
  logs?: boolean
}

const BUSY = new Set(["profile.locked", "sync.running", "device.in-use", "app.busy"])

/** A failure sorted into the way out. The tool's own message stays one click away, not the headline. */
export function advice(f: SyncFailure): Advice {
  const plain = { again: false, signIn: false, report: false }
  if (f.code === "timeout") return { ...plain, kind: "timeout", again: true }
  // `conflict` (cli-core exit 15): another writer changed the same thing first, so reading again and retrying works.
  if ((f.reason && BUSY.has(f.reason)) || f.code === "conflict") return { ...plain, kind: "busy", again: true }
  if (f.code === "configuration_error" && /newer version|schema/.test(f.message)) return { ...plain, kind: "update" }
  if (f.code === "authentication_error") return { ...plain, kind: "signedOut", signIn: true }
  // The sign-in is there but the password store would not open: a network message here sends the owner the wrong way.
  if (f.reason === "credentials.unreachable") return { ...plain, kind: "keyring", again: true, signIn: true }
  if (f.code === "rate_limited") return { ...plain, kind: "rateLimited", again: true }
  if (f.code === "network_error" || f.code === "provider_unavailable")
    return { ...plain, kind: "unreachable", again: true }
  // No report and no update: the refusal lists the account's owners, the owner's colleagues, and only a choice fixes it.
  if (ownerRefusal(f.reason)) return { ...plain, kind: "owner" }
  // The tool's own words can name chats or people (RISK-44), so a refusal is told in fixed words only.
  if (f.code === "validation_error" || f.reason === "input.invalid")
    return { ...plain, kind: "refused", report: true, update: true }
  return { ...plain, kind: "failed", again: true, report: true, logs: Boolean(f.code || f.run) }
}

/** "0:42", "12:05", "1:02:09": elapsed time with a steady width per magnitude. */
export function clock(ms: number): string {
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, "0")
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`
}

export type SyncProgress = {
  chats: number | null
  chatsDone: number | null
  fetched: number
  /** What `fetched` counts up to, when the tool knows it. */
  total: number | null
}

/** The bar's share done, when the tool counts chats or knows the total; null keeps it indeterminate. */
export function share(p: SyncProgress | null): number | null {
  if (!p) return null
  const [done, of] = p.chats && p.chatsDone !== null ? [p.chatsDone, p.chats] : [p.fetched, p.total]
  return of ? Math.min(100, Math.round((done / of) * 100)) : null
}

/**
 * Whether a failed sync is old news: a run that ended after it succeeded, whether the app's own (`laterSync`, the
 * newest successful run the tool lists) or the account's timer (`scheduled`, its latest run).
 */
export function failureSuperseded(
  endedAt: number | null,
  laterSync: string | null,
  scheduled: { at: string; exitCode: number; skipped: unknown } | null,
): boolean {
  if (endedAt === null) return false
  const after = (at: string | null) => at !== null && Date.parse(at) > endedAt
  return after(laterSync) || (scheduled !== null && scheduled.exitCode === 0 && after(scheduled.at))
}
