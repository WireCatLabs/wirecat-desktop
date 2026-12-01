// The Storage tab's import in the browser build. `?records=` picks a state: old (memo has no templates), errors (the
// file has refused lines), fail (memo cannot read the file). `?export=` does the same for Load an export: whatsapp (a
// chat whose dates cannot tell, then the --me notice), region (phone numbers without +), telegram (a result.json),
// fail (wcat cannot read it), old (a wcat without exports); a LinkedIn archive otherwise.
import { delay } from "./mock-delay"
import type { ExportOptions, ImportOutcome, Receipt, RecordColumn, RecordType } from "./records-schemas"
import { RECORDS_TOO_OLD } from "./records-schemas"
import type { Platform } from "./types"

const column = (name: string, rest: Partial<RecordColumn> = {}): RecordColumn => ({
  name,
  kind: name.includes(".") ? "item" : "field",
  required: false,
  shape: "text",
  description: "",
  ...rest,
})
const id = column("external_id", { kind: "id", required: true, description: "The record's id in your system" })

const TYPES: RecordType[] = [
  {
    type: "invoice",
    columns: [
      id,
      column("direction", { required: true, values: ["in", "out"] }),
      column("number"),
      column("currency", { shape: "currency", required: true }),
      column("issue_date", { shape: "day" }),
      column("total", { shape: "decimal" }),
      column("counterparty", { kind: "role", targets: ["person", "organization"] }),
      column("lines.description"),
      column("lines.amount", { shape: "decimal" }),
    ],
  },
  {
    type: "payment",
    columns: [
      id,
      column("amount", { shape: "decimal", required: true }),
      column("currency", { shape: "currency", required: true }),
      column("paid_at", { shape: "day" }),
      column("invoice", { kind: "role", targets: ["invoice"] }),
    ],
  },
  {
    type: "transaction",
    columns: [
      id,
      column("direction", { required: true, values: ["in", "out"] }),
      column("amount", { shape: "decimal", required: true }),
      column("date", { shape: "day", required: true }),
      column("wallet", { kind: "role", targets: ["wallet"], required: true }),
    ],
  },
  { type: "organization", columns: [id, column("name", { required: true }), column("vat_id")] },
]

const receipt = (given: Partial<Receipt>): Receipt => ({
  created: 0,
  updated: 0,
  unchanged: 0,
  deleted: 0,
  refused: 0,
  proposed: [],
  errors: [],
  waiting: [],
  flagged: [],
  unmatched: [],
  ignored: [],
  truncated: false,
  ...given,
})

const DOWNLOADS = "/home/owner/Downloads"
const EXPORT_FILES: Record<string, string> = {
  whatsapp: `${DOWNLOADS}/WhatsApp Chat with Rowan Pike.txt`,
  region: `${DOWNLOADS}/contacts.csv`,
  telegram: `${DOWNLOADS}/ChatExport_2026-12-01/result.json`,
}

const exportRun = async (state: string | null, dryRun: boolean, o: ExportOptions): Promise<ImportOutcome> => {
  await delay(dryRun ? 600 : 1000)
  const batch = (kind: string) => ({ provider: "import", account: "x", batch_id: `${kind}-2026-12-01T09:00:00.000Z` })
  if (state === "old") return { kind: "failed", message: RECORDS_TOO_OLD }
  if (state === "fail")
    return { kind: "failed", message: "the records file cannot be read: give a zip, a folder or a CSV, JSON, vCard" }
  if (state === "whatsapp") {
    if (!o.dateOrder)
      return {
        kind: "failed",
        param: "--date-order",
        message:
          "WhatsApp Chat with Rowan Pike.txt: its dates cannot tell day from month: pass --date-order dmy or mdy; " +
          "nothing was imported",
      }
    const notices = o.me
      ? []
      : [
          {
            file: "WhatsApp Chat with Rowan Pike.txt",
            line: 1,
            message: "no --me was given: every message is read as incoming, the owner's too",
          },
        ]
    return {
      kind: "receipt",
      receipt: receipt({ dry_run: dryRun, created: 214, source: batch("whatsapp"), export: notices, time_zone: "UTC" }),
    }
  }
  if (state === "region")
    return {
      kind: "receipt",
      receipt: receipt({
        dry_run: dryRun,
        created: 38,
        source: batch("google-contacts"),
        ignored: o.region
          ? []
          : [{ key: "person:c-4", pointer: "/records/3/fields/phones/0", reason: "record.phone-region" }],
      }),
    }
  return {
    kind: "receipt",
    receipt: receipt({
      dry_run: dryRun,
      created: 412,
      refused: 1,
      source: batch("linkedin"),
      export: [{ file: "Invitations.csv", message: "this file is not read yet: kept as a document" }],
      errors: [
        {
          code: "field.shape",
          message: "connected_on is a day: 31 Feb 2024",
          key: "person:li-77",
          place: { file: "Connections.csv", line: 81, column: "Connected On" },
        },
      ],
    }),
  }
}

export function recordsMock(params: URLSearchParams) {
  const state = params.get("records")
  const exportState = params.get("export")
  let pickedExport: string | null = null
  let picked: string | null = null
  const run = async (dryRun: boolean): Promise<ImportOutcome> => {
    await delay(dryRun ? 500 : 900)
    if (state === "fail") return { kind: "failed", message: "This file is not CSV or JSON: open it and save it again" }
    if (state === "errors")
      return {
        kind: "receipt",
        receipt: receipt({
          dry_run: dryRun,
          created: 11,
          refused: 2,
          errors: [
            {
              code: "field.shape",
              message: "total is a decimal number: 12,5,0",
              key: "invoice:INV-7",
              place: { line: 8, column: "total" },
            },
            {
              code: "field.required",
              message: "currency is required",
              key: "invoice:INV-9",
              place: { line: 10, column: "currency" },
            },
          ],
        }),
      }
    return {
      kind: "receipt",
      receipt: receipt({
        dry_run: dryRun,
        created: 12,
        updated: 1,
        proposed: dryRun ? [] : ["proposal:31"],
        waiting: [{ key: "invoice:INV-4", missing: ["counterparty"], place: { line: 5, column: "counterparty" } }],
      }),
    }
  }
  return {
    async recordTypes() {
      await delay(300)
      if (state === "old") throw new Error(RECORDS_TOO_OLD)
      return TYPES
    },
    async recordTemplateSave(kind, format) {
      await delay(400)
      return `/home/owner/Downloads/${kind}-template.${format}`
    },
    async recordPickFile() {
      await delay(300)
      picked = "/home/owner/Downloads/invoices-2026.csv"
      return picked
    },
    async recordRun(_kind, _account, dryRun) {
      if (!picked) throw new Error("Choose a file first")
      return run(dryRun)
    },
    async recordPickExport(folder) {
      await delay(300)
      pickedExport = folder
        ? `${DOWNLOADS}/Basic_LinkedInDataExport_12-01-2026`
        : (EXPORT_FILES[exportState ?? ""] ?? `${DOWNLOADS}/Basic_LinkedInDataExport_12-01-2026.zip`)
      return pickedExport
    },
    async recordRunExport(_account, dryRun, options) {
      if (!pickedExport) throw new Error("Choose an export first")
      return exportRun(exportState, dryRun, options)
    },
  } satisfies Pick<
    Platform,
    "recordTypes" | "recordTemplateSave" | "recordPickFile" | "recordRun" | "recordPickExport" | "recordRunExport"
  >
}
