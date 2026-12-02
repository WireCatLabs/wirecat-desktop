import { FilePlus2, FileText, Folder, FolderOpen, RefreshCw, X } from "lucide-react"
import { useEffect, useState } from "react"
import { gapFromRead } from "@/domain/needs"
import { formatDate, useLang, useMessages } from "@/i18n"
import type { FilesTool, FolderRead, OwnerFile, OwnerFolder } from "@/platform/bindings"
import { platform } from "@/platform/bridge"
import { ToolNeeded } from "@/shared/ToolNeeded"
import { Button } from "@/ui/Button"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { readOwnerAgain, refusalText, useOwnerWrite } from "./api"
import { yourDataMessages } from "./messages"

const DAY = 86_400_000
/** Folders read again this session because their last read was over a day old: once each, not on every refetch. */
const refreshed = new Set<string>()
/**
 * Those reads run one after another, owner's and company's alike: each import holds the store's write lock. They are
 * quiet, since nobody clicked: the new count and date show, and a failure waits for the owner's own Read again.
 */
let queue: Promise<unknown> = Promise.resolve()
const readLater = (subject: string, source: string) => {
  if (refreshed.has(source)) return
  refreshed.add(source)
  queue = queue
    .then(() => platform.ownerFolderRead(subject, source))
    .catch(() => undefined)
    .then(() => readOwnerAgain())
}

type Props = {
  subject: string
  files: readonly OwnerFile[]
  folders: readonly OwnerFolder[]
  folderLabel: string
  tool: FilesTool
}

/** The files and the folder about the owner or a company, through the files CLI. */
export function Attachments({ subject, files, folders, folderLabel, tool }: Props) {
  const m = useMessages(yourDataMessages)
  if (tool.kind !== "ready") {
    const gap = gapFromRead(tool, "files")
    return (
      <div className="flex flex-col gap-2 border-line border-t pt-3">
        <p className="text-[0.9rem] text-ink-soft">{m.filesTool}</p>
        {gap && <ToolNeeded gap={gap} inline />}
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-4 border-line border-t pt-3">
      <Files subject={subject} files={files} />
      <Folders subject={subject} folders={folders} label={folderLabel} />
    </div>
  )
}

function Files({ subject, files }: { subject: string; files: readonly OwnerFile[] }) {
  const m = useMessages(yourDataMessages)
  const lang = useLang()
  const add = useOwnerWrite(platform.ownerFilesAdd)
  const remove = useOwnerWrite(platform.ownerFileRemove)
  const error = add.error ?? remove.error
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium text-[0.95rem] text-ink">{m.files}</h3>
        <Button
          size="sm"
          busy={add.isPending}
          icon={<FilePlus2 className="size-4" aria-hidden />}
          onClick={() => add.mutate(subject)}
        >
          {m.addFiles}
        </Button>
      </div>
      {files.length === 0 ? (
        <p className="text-[0.88rem] text-ink-dim">{m.noFiles}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line rounded-control border border-line">
          {files.map((f) => {
            const title = f.title ?? m.untitled
            return (
              <li key={f.ref} className="flex items-center gap-2 px-3 py-1.5 text-[0.92rem]">
                <FileText className="size-4 shrink-0 text-ink-dim" aria-hidden />
                <span className="selectable min-w-0 flex-1 truncate text-ink">{title}</span>
                <span className="shrink-0 text-[0.82rem] text-ink-dim">
                  {f.kept === "copy" ? m.copyKept : m.textKept}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={m.removeFile(title)}
                  busy={remove.isPending && remove.variables === f.ref}
                  icon={<X className="size-4" aria-hidden />}
                  onClick={() => remove.mutate(f.ref)}
                />
              </li>
            )
          })}
        </ul>
      )}
      {add.data !== undefined && add.data > 0 && !error && (
        <p role="status" className="text-[0.88rem] text-ink-soft">
          {m.filesAdded(add.data)}
        </p>
      )}
      {error && <ErrorNotice inline>{refusalText(lang, error)}</ErrorNotice>}
    </div>
  )
}

function Folders({ subject, folders, label }: { subject: string; folders: readonly OwnerFolder[]; label: string }) {
  const m = useMessages(yourDataMessages)
  const lang = useLang()
  const add = useOwnerWrite(platform.ownerFolderAdd)
  const again = useOwnerWrite((source: string) => platform.ownerFolderRead(subject, source))
  const stale = folders
    .filter((f) => !f.importedAt || Date.now() - Date.parse(f.importedAt) > DAY)
    .map((f) => f.source)
    .join("\n")
  useEffect(() => {
    for (const source of stale.split("\n").filter(Boolean)) readLater(subject, source)
  }, [stale, subject])
  // What the owner's own last click gave, so an older answer never hides a newer one.
  const [last, setLast] = useState<"add" | "again">("add")
  const shown = last === "add" ? add : again
  const read: FolderRead | null | undefined = shown.data
  const error = shown.error
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium text-[0.95rem] text-ink">{label}</h3>
        <Button
          size="sm"
          busy={add.isPending}
          icon={<FolderOpen className="size-4" aria-hidden />}
          onClick={() => {
            setLast("add")
            add.mutate(subject)
          }}
        >
          {m.chooseFolder}
        </Button>
      </div>
      {folders.length === 0 ? (
        <p className="text-[0.88rem] text-ink-dim">{m.noFolder}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line rounded-control border border-line">
          {folders.map((f) => (
            <li key={f.source} className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-[0.92rem]">
              <Folder className="size-4 shrink-0 text-ink-dim" aria-hidden />
              <code className="selectable min-w-0 flex-1 break-all font-mono text-[0.85rem] text-ink">
                {f.path ?? f.source}
              </code>
              <span className="shrink-0 text-[0.82rem] text-ink-dim">
                {m.documents(f.documents)}
                {f.importedAt &&
                  `, ${m.lastRead(formatDate(f.importedAt, { dateStyle: "medium", timeStyle: "short" }, lang))}`}
              </span>
              <Button
                size="sm"
                variant="ghost"
                busy={again.isPending && again.variables === f.source}
                icon={<RefreshCw className="size-4" aria-hidden />}
                onClick={() => {
                  setLast("again")
                  again.mutate(f.source)
                }}
              >
                {again.isPending && again.variables === f.source ? m.reading : m.readAgain}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {read && !error && (
        <p role="status" className="text-[0.88rem] text-ink-soft">
          {m.folderRead(read.created, read.updated)}
        </p>
      )}
      {error && <ErrorNotice inline>{refusalText(lang, error)}</ErrorNotice>}
    </div>
  )
}
