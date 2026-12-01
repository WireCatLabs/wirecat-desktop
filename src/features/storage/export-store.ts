import { create } from "zustand"
import { platform } from "@/platform/bridge"
import type { ExportOptions, ImportOutcome, Receipt } from "@/platform/records-schemas"
import { errorText } from "@/shared/errors"

type Step = "pick" | "check" | "import"

/** The kinds wcat names an export's batch after (`linkedin-2026-12-01T…`). */
export const EXPORT_KINDS = ["linkedin", "google-contacts", "vcard", "ics", "whatsapp"] as const
export type ExportKind = (typeof EXPORT_KINDS)[number]

/** `import:` and one word, as wcat's `--account` takes an export. */
export const IMPORT_ACCOUNT = /^import:[^\s:][^\s]{0,190}$/

/** The kind wcat read the export as, from the batch it named; a folder of tables names none. */
export const kindRead = (r: Receipt | null): ExportKind | null => {
  const batch = r?.source?.batch_id ?? ""
  // A table's batch is its file's name, so only `<kind>-<ISO time>` is an export's.
  return EXPORT_KINDS.find((k) => new RegExp(`^${k}-\\d{4}-\\d\\d-\\d\\dT`).test(batch)) ?? null
}

const NAMES: Record<ExportKind, string> = {
  linkedin: "linkedin",
  "google-contacts": "contacts",
  vcard: "contacts",
  ics: "calendar",
  whatsapp: "whatsapp",
}

const baseName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path

/**
 * A name to offer for the account, never filled in: the kind wcat read once a check ran, before it a guess from the
 * file's extension only. The file is never opened here.
 */
export const suggestedName = (path: string | null, read: ExportKind | null): string | null => {
  if (read) return NAMES[read]
  if (!path) return null
  const name = baseName(path).toLowerCase()
  if (name.includes("linkedin")) return "linkedin"
  if (name.endsWith(".ics")) return "calendar"
  if (name.endsWith(".vcf")) return "contacts"
  if (name.endsWith(".txt") || name.includes("whatsapp")) return "whatsapp"
  return null
}

/** Telegram Desktop names its export `result.json`; tg imports it into the profile it came from, not wcat. */
export const isTelegramExport = (path: string | null) => path !== null && baseName(path).toLowerCase() === "result.json"

export type Asks = { dateOrder: boolean; me: boolean; region: boolean }

/** What the last check asked the owner for: wcat refuses a chat whose dates cannot tell, the rest are notices. */
const asksOf = (outcome: ImportOutcome | null): Asks => {
  if (!outcome) return { dateOrder: false, me: false, region: false }
  if (outcome.kind === "failed") return { dateOrder: outcome.param === "--date-order", me: false, region: false }
  const r = outcome.receipt
  return {
    dateOrder: false,
    me: (r.export ?? []).some((n) => n.message.startsWith("no --me was given")),
    region: r.ignored.some((l) => l.reason === "record.phone-region"),
  }
}

type ExportState = {
  path: string | null
  /** `import:<name>`, typed by the owner or taken from the suggestion they pressed; never filled in for them. */
  account: string
  options: ExportOptions
  /** What wcat asked for so far for this export; a field stays once shown, so the form does not jump. */
  asked: Asks
  busy: Step | null
  checked: ImportOutcome | null
  /** The account and options of the last check: an import runs with exactly these. */
  checkedWith: { account: string; options: ExportOptions } | null
  imported: ImportOutcome | null
  error: string | null
  choose(patch: Partial<Pick<ExportState, "account" | "options">>): void
  pick(folder: boolean): Promise<void>
  check(): Promise<void>
  run(): Promise<void>
}

const given = (o: ExportOptions): ExportOptions => {
  const me = o.me?.trim()
  const region = o.region?.trim().toLowerCase()
  return {
    ...(me ? { me } : {}),
    ...(o.dateOrder ? { dateOrder: o.dateOrder } : {}),
    ...(region ? { region } : {}),
  }
}

const merged = (a: Asks, b: Asks): Asks => ({
  dateOrder: a.dateOrder || b.dateOrder,
  me: a.me || b.me,
  region: a.region || b.region,
})

const NOTHING_ASKED: Asks = { dateOrder: false, me: false, region: false }

export const useExport = create<ExportState>((set, get) => {
  const step = async (busy: Step, work: () => Promise<Partial<ExportState>>) => {
    if (get().busy) return
    set({ busy, error: null })
    try {
      set(await work())
    } catch (e) {
      set({ error: errorText(e) })
    } finally {
      set({ busy: null })
    }
  }
  return {
    path: null,
    account: "",
    options: {},
    asked: NOTHING_ASKED,
    busy: null,
    checked: null,
    checkedWith: null,
    imported: null,
    error: null,

    choose(patch) {
      set((s) => ({
        ...patch,
        options: patch.options ? { ...s.options, ...patch.options } : s.options,
        checked: null,
        checkedWith: null,
        imported: null,
      }))
    },

    pick: (folder) =>
      step("pick", async () => {
        const path = await platform.recordPickExport(folder)
        return path ? { path, options: {}, asked: NOTHING_ASKED, checked: null, checkedWith: null, imported: null } : {}
      }),

    check: () =>
      step("check", async () => {
        const account = get().account.trim()
        const options = given(get().options)
        const checked = await platform.recordRunExport(account, true, options)
        const now = get()
        if (now.account.trim() !== account || JSON.stringify(given(now.options)) !== JSON.stringify(options)) return {}
        return {
          checked,
          checkedWith: { account, options },
          asked: merged(get().asked, asksOf(checked)),
          imported: null,
        }
      }),

    run: () =>
      step("import", async () => {
        const at = get().checkedWith
        if (!at) return {}
        return { imported: await platform.recordRunExport(at.account, false, at.options), checked: null }
      }),
  }
})
