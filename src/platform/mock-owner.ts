import type { FilesTool, OwnCompany, OwnerProfile, OwnerRead } from "./bindings"
import { CommandError } from "./command-error"
import { delay } from "./mock-delay"
import { failIfMemoFails, memoDefault, OLD_MEMO } from "./mock-memo"
import type { Platform } from "./types"

// wcat's `owner` commands and the files CLI for Settings "Your data" and the Clients card, with made-up people and
// companies only. `?owner=none` has no own company (the Clients card shows), `several` two of them, `crm` the first
// reported by a CRM, `old` a wcat before `owner`, `missing` no wcat. `?owner-files=missing|old` is the files CLI not
// installed or before `import --subject`. `?owner-fail=read` fails the read, `write` every change, `stale` a text
// edited since it was read, `domain` a domain another company holds, `folder` a folder gone from this computer.

const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search)
const scenario = params.get("owner") ?? memoDefault({ missing: "missing", old: "old" })
const filesScenario = params.get("owner-files")
const fail = params.get("owner-fail")
const domainsOld = params.get("owner-domains") === "old"

const HOUR = 3_600_000
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString()

const NORTHWIND: OwnCompany = {
  ref: "organization:12",
  name: "Northwind Studio",
  ownBy: "owner",
  domains: ["northwind.example"],
  role: "founder",
  position: "CEO",
  about: {
    ref: "note:90",
    text: "A small product studio. We build booking and payment tools for clinics and schools.",
    revision: 1,
    truncated: false,
  },
  files: [{ ref: "document:301", title: "Company deck", kept: "copy" }],
  folders: [
    {
      source: "import:organization-12-northwind",
      path: "/home/you/Documents/Northwind",
      documents: 42,
      importedAt: ago(3),
    },
  ],
}

const HARBOUR: OwnCompany = {
  ref: "organization:31",
  name: "Harbour Advisory",
  ownBy: "owner",
  domains: ["harbour.example"],
  role: "owner",
  position: null,
  about: null,
  files: [],
  folders: [],
}

function seed(): OwnerProfile {
  const companies =
    scenario === "none"
      ? []
      : scenario === "several"
        ? [NORTHWIND, HARBOUR]
        : scenario === "crm"
          ? [{ ...NORTHWIND, ownBy: "crm" }]
          : [NORTHWIND]
  return {
    ref: "person:1",
    name: "Noor Haddad",
    about: {
      ref: "note:88",
      text: "Founder of Northwind Studio. Ten years in product design, then engineering. I prefer short messages.",
      revision: 3,
      truncated: false,
    },
    files: [{ ref: "document:300", title: "CV", kept: "copy" }],
    folders: [],
    companies,
  }
}

const FOUND = ["Acme Ltd", "Bluefin Logistics", "Harbour Studio", "Northwind Studio", "Orchard Clinic", "Ромашка"]

const files = (): FilesTool =>
  filesScenario === "missing"
    ? { kind: "missing" }
    : filesScenario === "old"
      ? { kind: "old", version: "0.5.9" }
      : { kind: "ready" }

export function ownerMock(): Pick<
  Platform,
  | "ownerRead"
  | "ownerUpdate"
  | "ownerCompanyAdd"
  | "ownerCompanyUpdate"
  | "ownerCompanyRename"
  | "ownerOrganizationsFind"
  | "ownerFilesAdd"
  | "ownerFileRemove"
  | "ownerFolderAdd"
  | "ownerFolderRead"
> {
  let profile = seed()
  let next = 400
  const write = async () => {
    await delay(500)
    if (fail === "write") throw new Error("another process holds the store (store.busy); try again in a minute")
  }
  const company = (ref: string, change: (c: OwnCompany) => OwnCompany) => {
    profile = { ...profile, companies: profile.companies.map((c) => (c.ref === ref ? change(c) : c)) }
  }
  const onSubject = (subject: string, change: (p: Pick<OwnerProfile, "files" | "folders">) => object) => {
    if (subject === profile.ref) profile = { ...profile, ...change(profile) }
    else company(subject, (c) => ({ ...c, ...change(c) }))
  }
  const filesReady = () => {
    if (filesScenario === "missing") throw new CommandError("failed", "Files is not installed")
  }
  return {
    async ownerRead() {
      await delay(500)
      if (scenario === "missing") return { kind: "missing" }
      if (scenario === "old") return { kind: "old", version: OLD_MEMO }
      failIfMemoFails()
      if (fail === "read") throw new Error("another process holds the store (store.busy); try again in a minute")
      const read: OwnerRead = { kind: "ready", profile, files: files(), domainsRemovable: !domainsOld }
      return read
    },
    async ownerUpdate({ name, text, revision }) {
      await write()
      if (text !== undefined && fail === "stale") throw new CommandError("failed", "owner.stale")
      const about = profile.about
      if (text !== undefined && about && revision != null && revision !== about.revision)
        throw new CommandError("failed", "owner.stale")
      profile = {
        ...profile,
        ...(name === undefined ? {} : { name }),
        ...(text === undefined
          ? {}
          : {
              about: { ref: about?.ref ?? "note:88", text, revision: (about?.revision ?? 0) + 1, truncated: false },
            }),
      }
    },
    async ownerCompanyAdd(name, domain) {
      await write()
      const ref = name.startsWith("organization:") ? name : `organization:${next++}`
      const shown = name.startsWith("organization:") ? (FOUND[Number(name.slice(13)) % FOUND.length] ?? name) : name
      profile = {
        ...profile,
        companies: [
          ...profile.companies,
          {
            ref,
            name: shown,
            ownBy: "owner",
            domains: domain ? [domain.toLowerCase()] : [],
            role: null,
            position: null,
            about: null,
            files: [],
            folders: [],
          },
        ],
      }
    },
    async ownerCompanyUpdate(ref, change) {
      await write()
      const domains = change.domains ?? []
      if (domains.length > 0 && fail === "domain") throw new CommandError("failed", "organization.domain-held")
      if (domains.some((d) => d.endsWith("gmail.com")))
        throw new CommandError("failed", "organization.domain-free-mail")
      if (change.text != null && fail === "stale") throw new CommandError("failed", "owner.stale")
      company(ref, (c) => ({
        ...c,
        domains: [...new Set([...c.domains, ...domains.map((d) => d.toLowerCase())])]
          .filter((d) => !(change.removedDomains ?? []).includes(d))
          .sort(),
        role: change.role ?? c.role,
        position: change.position ?? c.position,
        about:
          change.text == null
            ? c.about
            : {
                ref: c.about?.ref ?? "note:91",
                text: change.text,
                revision: (c.about?.revision ?? 0) + 1,
                truncated: false,
              },
      }))
    },
    async ownerCompanyRename(ref, name) {
      await write()
      company(ref, (c) => ({ ...c, name }))
    },
    async ownerOrganizationsFind(typed) {
      await delay(250)
      const words = typed
        .toLocaleLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean)
      const items = FOUND.map((name, i) => ({ ref: `organization:${i + 1}`, name })).filter(
        (o) => words.length > 0 && words.every((w) => o.name.toLocaleLowerCase().includes(w)),
      )
      return { items, more: false }
    },
    async ownerFilesAdd(subject) {
      await write()
      filesReady()
      onSubject(subject, (p) => ({
        files: [...p.files, { ref: `document:${next++}`, title: "Proposal", kept: "copy" }],
      }))
      return 1
    },
    async ownerFileRemove(ref) {
      await write()
      filesReady()
      profile = {
        ...profile,
        files: profile.files.filter((f) => f.ref !== ref),
        companies: profile.companies.map((c) => ({ ...c, files: c.files.filter((f) => f.ref !== ref) })),
      }
    },
    async ownerFolderAdd(subject) {
      await write()
      filesReady()
      const source = `import:${subject.replace(":", "-")}-documents`
      onSubject(subject, (p) => ({
        folders: [
          ...p.folders.filter((f) => f.source !== source),
          { source, path: "/home/you/Documents", documents: 18, importedAt: new Date().toISOString() },
        ],
      }))
      return { created: 18, updated: 0, unchanged: 0 }
    },
    async ownerFolderRead(subject, source) {
      await delay(1200)
      filesReady()
      if (fail === "folder") throw new CommandError("failed", "owner.folder-gone")
      onSubject(subject, (p) => ({
        folders: p.folders.map((f) => (f.source === source ? { ...f, importedAt: new Date().toISOString() } : f)),
      }))
      return { created: 0, updated: 2, unchanged: 40 }
    },
  }
}
