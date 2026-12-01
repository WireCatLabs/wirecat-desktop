import type { Receipt, ReceiptLine } from "@/platform/records-schemas"
import type { importMessages } from "./messages-import"

type M = typeof importMessages.en

const SHOWN = 50

export function Counts({ r, m, lead }: { r: Receipt; m: M; lead: string | null }) {
  const counts: [keyof M["counts"], number][] = [
    ["created", r.created],
    ["updated", r.updated],
    ["unchanged", r.unchanged],
    ["deleted", r.deleted],
    ["refused", r.refused],
    ["waiting", r.waiting.length],
    ["unmatched", r.unmatched.length],
    ["flagged", r.flagged.length],
  ]
  return (
    <p className="flex flex-wrap gap-x-3 text-[0.9rem] text-ink-soft">
      {lead && <span>{lead}:</span>}
      {counts
        .filter(([key, n]) => n > 0 || key === "created")
        .map(([key, n]) => (
          <span key={key}>
            <span className="font-mono text-ink tabular-nums">{n}</span> {m.counts[key]}
          </span>
        ))}
    </p>
  )
}

export function Lines({ title, lines, m, bad }: { title: string; lines: ReceiptLine[]; m: M; bad?: boolean }) {
  if (lines.length === 0) return null
  return (
    <div>
      <h3 className="text-[0.9rem] font-medium">{title}</h3>
      <ul className="mt-1 flex flex-col gap-0.5 text-[0.9rem]">
        {lines.slice(0, SHOWN).map((l, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two refusals of one record differ only by their place
          <li key={i} className="flex flex-wrap gap-x-2">
            {l.place && (
              <span className="font-mono text-ink-dim">{m.where(l.place.line, l.place.column, l.place.file)}</span>
            )}
            {l.key && <code className="selectable font-mono text-ink">{l.key}</code>}
            <span className={bad ? "text-bad" : "text-ink-soft"}>
              {l.message ?? l.reason ?? (l.missing ? m.waitingFor(l.missing.join(", ")) : l.code)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
