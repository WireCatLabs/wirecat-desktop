import type { CompaniesRead, CompanyPage, CompanyRow, CrmCard, PersonBusiness, Related } from "./bindings"
import { CommandError, TOO_OLD } from "./command-error"
import { delay } from "./mock-delay"
import { failIfMemoFails, memoDefault, OLD_MEMO } from "./mock-memo"
import type { Platform } from "./types"

// Clients › Companies, a company's page and a person's companies and deals, with made-up companies at acme-test.org
// and its neighbours. `?companies=none` knows no company, `many` 520 of them (wcat's cap), `old` a wcat before 3.10.6,
// `missing` no wcat, `fail` every read refused. Acme Corp (organization:2) has the full page; `?company=<ref>` opens one.

const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search)
const scenario = params.get("companies") ?? memoDefault({ missing: "missing", old: "old" })
const BUSY = "another process holds the store (store.busy); try again in a minute"
const DAY = 86_400_000
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString()

const row = (ref: string, name: string, categories: string[] = [], own = false): CompanyRow => ({
  ref,
  name,
  own,
  ownBy: own ? "owner" : null,
  categories,
})

const ROWS: CompanyRow[] = [
  row("organization:2", "Acme Corp", ["client"]),
  row("organization:5", "Bluefin Logistics", ["supplier"]),
  row("organization:9", "Harbour Studio"),
  row("organization:1", "Northstar Labs", ["client"]),
  row("organization:12", "Northwind Studio", [], true),
  row("organization:7", "Orchard Clinic", ["client", "supplier"]),
  row("organization:14", "Ромашка", ["client"]),
]

const many = (): CompanyRow[] =>
  Array.from({ length: 500 }, (_, i) =>
    row(`organization:${100 + i}`, `Test Company ${String(i + 1).padStart(3, "0")}`),
  )

let links = 40
const linked = (
  ref: string,
  name: string,
  kind: string,
  standing: string,
  more: { role?: string; position?: string; account?: string; proposal?: boolean; endsAt?: string } = {},
): Related => {
  links += 1
  return {
    ref,
    name,
    lines: [
      {
        ref: more.proposal ? `relationship:${links}` : `link:${links}`,
        kind,
        role: more.role ?? null,
        standing,
        position: more.position ?? null,
        account: more.account ?? null,
        endsAt: more.endsAt ?? null,
      },
    ],
  }
}

const deal = (
  ref: string,
  title: string,
  stage: string,
  base: string | null,
  amount: string | null,
  status = "open",
): CrmCard => ({
  ref,
  title,
  pipeline: "pipeline:7",
  stage,
  status,
  amount,
  currency: amount ? "EUR" : null,
  organization: "Acme Corp",
  organizationRef: "organization:2",
  people: [],
  closeDate: null,
  closedDate: null,
  closedReason: null,
  projectName: null,
  account: { provider: "bitrix24", account: "acme-test.org" },
  baseStage: base ? { ref: `stage:${base.length}`, name: base } : null,
  createdAt: ago(30),
  updatedAt: ago(2),
})

const stage = (name: string, outcome: string) => ({ ref: `stage:${name}`, name, outcome, open: 0, mapped: 1 })
const DEAL_STAGES = [stage("New", "open"), stage("Proposal", "open"), stage("Contract", "open"), stage("Won", "won")]
const LEAD_STAGES = [stage("New lead", "open"), stage("Qualified", "open")]

const ACME: CompanyPage = {
  ref: "organization:2",
  name: "Acme Corp",
  own: false,
  ownBy: null,
  categories: ["client"],
  people: [
    linked("person:7", "Lena Ortiz", "member-of", "confirmed", {
      role: "manager",
      position: "Head of procurement",
    }),
    linked("person:4", "Kai Moreno", "member-of", "reported", {
      position: "CEO",
      account: "bitrix24:acme-test.org",
    }),
    linked("person:21", "Marta Gil", "member-of", "proposed", { role: "employee", proposal: true }),
    linked("person:30", "Konstantin Nikolaevich Loft Pro Max Semenov", "member-of", "ended", {
      role: "contact",
      endsAt: ago(60),
    }),
  ],
  peopleTotal: 6,
  customers: [],
  suppliers: [linked("organization:12", "Northwind Studio", "customer-of", "confirmed")],
  partners: [],
  deals: [
    deal("deal:31", "Support renewal 2027", "Коммерческое предложение", "Proposal", "12000.00"),
    deal("deal:32", "Warehouse scanners", "Договор", "Contract", "4800.00"),
    deal("deal:33", "Logo refresh", "Сделка успешна", "Won", "800.00", "won"),
    deal("lead:34", "Second office", "Новый лид", "New lead", null),
    deal("deal:35", "Training day", "Ожидает решения", null, "1500.00"),
  ],
  dealsMore: false,
  dealStages: DEAL_STAGES,
  leadStages: LEAD_STAGES,
  money: {
    invoices: [
      { status: "paid", currency: "EUR", rows: 3, total: "14600.00" },
      { status: "issued", currency: "EUR", rows: 1, total: "4800.00" },
    ],
    payments: [{ status: "in", currency: "EUR", rows: 3, total: "14600.00" }],
    unconfirmed: 1,
    complete: true,
  },
  messages: 214,
  mail: 37,
  meetings: 5,
  history: [
    {
      kind: "mail",
      ref: "mail:5102",
      title: "Re: renewal terms",
      text: "Thanks, the terms work for us. Can you send the contract by Friday?",
      at: ago(0.2),
    },
    {
      kind: "message",
      ref: "msg:telegram/1/88/4410",
      title: "Lena Ortiz",
      text: "Scanners arrived, two of them need a firmware update.",
      at: ago(1.1),
    },
    { kind: "meeting", ref: "meeting:77", title: "Quarterly review with Acme", text: null, at: ago(6) },
  ],
  historyTotal: 256,
  files: [
    { ref: "document:410", title: "Acme master agreement 2026.pdf", path: "/home/you/Documents/Acme/agreement.pdf" },
    { ref: "note:58", title: "Call notes: renewal", path: null },
  ],
  coverage: {
    accounts: ["bitrix24:acme-test.org", "email:work", "telegram:personal"],
    notRead: [{ source: "events", reason: "no calendar account in the accounts read" }],
  },
}

const plain = (r: CompanyRow): CompanyPage => ({
  ...ACME,
  ref: r.ref,
  name: r.name,
  own: r.own,
  ownBy: r.ownBy,
  categories: r.categories,
  people: [],
  peopleTotal: 0,
  suppliers: [],
  deals: [],
  money: { invoices: [], payments: [], unconfirmed: 0, complete: true },
  messages: 0,
  mail: 0,
  meetings: 0,
  history: [],
  historyTotal: 0,
  files: [],
  coverage: { accounts: [], notRead: [{ source: "messages", reason: "no messenger identity is linked to them" }] },
})

const BUSINESS: PersonBusiness = {
  organizations: [
    linked("organization:2", "Acme Corp", "member-of", "confirmed", {
      role: "manager",
      position: "Head of procurement",
    }),
    linked("organization:1", "Northstar Labs", "member-of", "reported", {
      position: "Adviser",
      account: "bitrix24:acme-test.org",
    }),
  ],
  reportsTo: [linked("person:4", "Kai Moreno", "reports-to", "reported", { account: "bitrix24:acme-test.org" })],
  directReports: [],
  deals: [
    {
      ref: "deal:31",
      name: "Support renewal 2027 · Коммерческое предложение, 12 000.00 EUR",
      card: ACME.deals[0] ?? null,
      lines: linked("deal:31", "", "related-to", "confirmed", { role: "decision-maker" }).lines,
    },
    {
      ref: "lead:34",
      name: "Second office",
      card: ACME.deals[3] ?? null,
      lines: linked("lead:34", "", "related-to", "proposed", { role: "influencer", proposal: true }).lines,
    },
  ],
  dealsTotal: 2,
}

const matches = (r: CompanyRow, query: string) =>
  query
    .toLocaleLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .every((w) => r.name.toLocaleLowerCase().includes(w))

export function companiesMock(): Pick<Platform, "companiesList" | "companyPage" | "personBusiness" | "relationAct"> {
  return {
    async companiesList(query, filter): Promise<CompaniesRead> {
      await delay(350)
      failIfMemoFails()
      if (scenario === "missing") return { kind: "missing" }
      if (scenario === "old") return { kind: "old", version: OLD_MEMO, need: "3.10.6" }
      if (scenario === "fail") throw new Error(BUSY)
      const all = scenario === "none" ? [] : scenario === "many" ? many() : ROWS
      const items = all.filter(
        (r) => matches(r, query) && (filter === "all" || (filter === "own" ? r.own : r.categories.includes(filter))),
      )
      return { kind: "ready", items, capped: items.length >= 500 }
    },
    async companyPage(ref) {
      await delay(450)
      failIfMemoFails()
      if (scenario === "old") throw new CommandError(TOO_OLD, "unknown command 'context'")
      if (scenario === "fail") throw new Error(BUSY)
      if (ref === ACME.ref) return ACME
      const found = ROWS.find((r) => r.ref === ref)
      return plain(found ?? row(ref, "Acme Test Ltd"))
    },
    async personBusiness() {
      await delay(400)
      failIfMemoFails()
      if (scenario === "fail") throw new Error(BUSY)
      return BUSINESS
    },
    async relationAct(ref, action) {
      await delay(500)
      if (scenario === "fail") throw new Error(BUSY)
      const every = [
        ...ACME.people,
        ...ACME.suppliers,
        ...BUSINESS.organizations,
        ...BUSINESS.reportsTo,
        ...BUSINESS.deals,
      ]
      for (const line of every.flatMap((r) => r.lines).filter((l) => l.ref === ref)) {
        line.standing = action === "end" ? "ended" : "confirmed"
        if (action === "end") line.endsAt = new Date().toISOString()
        if (line.ref?.startsWith("relationship:")) line.ref = `link:${line.ref.slice("relationship:".length)}`
      }
    },
  }
}
