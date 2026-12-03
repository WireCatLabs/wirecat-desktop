import { Undo2 } from "lucide-react"
import { useState } from "react"
import { useLang, useMessages } from "@/i18n"
import type { CompanyMerge, CompanyPage } from "@/platform/bindings"
import { errorText } from "@/shared/errors"
import { sourceOf } from "@/shared/SourceIcon"
import { Button } from "@/ui/Button"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { Pill } from "@/ui/Pill"
import { useUnmerge } from "./api"
import { Section } from "./CompanySections"
import { companyMessages } from "./messages"

const sourceName = (source: string) => {
  const [provider = source, ...account] = source.split(":")
  return [sourceOf(provider).name, account.join(":")].filter(Boolean).join(" · ")
}

/** The accounts a company was put together from and the merges that made it one, each held merge with its undo. */
export function Merged({ page }: { page: CompanyPage }) {
  const m = useMessages(companyMessages).merged
  if (page.sources.length < 2 && page.merges.length === 0) return null
  return (
    <Section title={m.title(page.sources.length)} help={m.help}>
      {page.sources.length > 0 && (
        <p className="flex flex-wrap items-center gap-[0.4rem] text-[0.9rem]">
          <span className="text-ink-soft">{m.sources}</span>
          {page.sources.map((s) => (
            <Pill key={s} size="sm">
              {sourceName(s)}
            </Pill>
          ))}
        </p>
      )}
      {page.merges.length > 0 && (
        <ul className="flex flex-col rounded-inset border border-line">
          {page.merges.map((merge) => (
            <MergeLine key={`${merge.merged}-${merge.at ?? ""}`} merge={merge} />
          ))}
        </ul>
      )}
    </Section>
  )
}

function MergeLine({ merge }: { merge: CompanyMerge }) {
  const m = useMessages(companyMessages).merged
  const lang = useLang()
  const [asking, setAsking] = useState(false)
  const undo = useUnmerge()
  const name = merge.name ?? merge.merged
  const said = [
    m.method[merge.method] ?? merge.reason ?? merge.method,
    merge.method === "owner" ? null : merge.author === "owner" ? m.byYou : m.byWirecat,
    merge.at ? new Date(merge.at).toLocaleDateString(lang, { dateStyle: "medium" }) : null,
  ].filter(Boolean)
  return (
    <li className="flex min-w-0 flex-col gap-[0.4rem] border-line px-[0.8rem] py-[0.6rem] not-first:border-t">
      <div className="flex min-w-0 flex-wrap items-center gap-x-[0.6rem] gap-y-[0.3rem] text-[0.92rem]">
        <span className="selectable min-w-0 truncate font-medium">{name}</span>
        <span className="min-w-0 text-ink-soft">{said.join(" · ")}</span>
        <span className="ml-auto flex items-center">
          {merge.undoneAt ? (
            <Pill size="sm">{m.undone}</Pill>
          ) : (
            !asking && (
              <Button
                size="sm"
                icon={<Undo2 className="size-4" aria-hidden />}
                title={m.undoTitle(name)}
                onClick={() => {
                  undo.reset()
                  setAsking(true)
                }}
              >
                {m.undo}
              </Button>
            )
          )}
        </span>
      </div>
      {asking && !merge.undoneAt && (
        <div className="reveal flex flex-wrap items-center gap-[0.5rem]">
          <p className="min-w-0 flex-1 basis-[20rem] text-[0.9rem] text-ink-soft">{m.confirm(name)}</p>
          <Button
            size="sm"
            variant="primary"
            busy={undo.isPending}
            onClick={() => {
              if (!undo.isPending) undo.mutate(merge.merged, { onSuccess: () => setAsking(false) })
            }}
          >
            {m.confirmUndo}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              undo.reset()
              setAsking(false)
            }}
          >
            {m.cancel}
          </Button>
        </div>
      )}
      {undo.isError && (
        <ErrorNotice inline raw={errorText(undo.error)}>
          {m.failed}
        </ErrorNotice>
      )}
    </li>
  )
}
