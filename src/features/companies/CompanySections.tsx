import { FileText, Mail, MessageSquare, Video } from "lucide-react"
import type { ReactNode } from "react"
import { moneyOf } from "@/domain/clients"
import { formatWhen } from "@/domain/runs"
import { openDocument } from "@/features/documents"
import { useLang, useMessages } from "@/i18n"
import type {
  CompanyMoney,
  CompanyPage,
  Coverage as Covered,
  CrmBaseStage,
  CrmCard,
  FileLine,
  FinanceTotal,
} from "@/platform/bindings"
import { CopyRef } from "@/ui/CopyRef"
import { Pill } from "@/ui/Pill"
import { companyMessages } from "./messages"

export function Section({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-[0.5rem]">
      <div>
        <h3 className="font-medium">{title}</h3>
        {help && <p className="text-[0.9rem] text-ink-soft">{help}</p>}
      </div>
      {children}
    </section>
  )
}

const UNSORTED = "__unsorted"

/** The deals and the leads by base stage, each set in its own order; rows on no confirmed stage come last. */
function groups(page: CompanyPage) {
  const keyOf = (card: CrmCard) =>
    card.baseStage ? `${card.ref.startsWith("lead:") ? "lead" : "deal"}:${card.baseStage.ref}` : UNSORTED
  const order = [
    ...page.dealStages.map((s: CrmBaseStage) => `deal:${s.ref}`),
    ...page.leadStages.map((s: CrmBaseStage) => `lead:${s.ref}`),
  ]
  const by = new Map<string, { name: string; cards: CrmCard[] }>()
  for (const card of page.deals) {
    const key = keyOf(card)
    const group = by.get(key) ?? { name: card.baseStage?.name ?? "", cards: [] }
    by.set(key, { ...group, cards: [...group.cards, card] })
  }
  const rank = (key: string) =>
    key === UNSORTED ? Number.MAX_SAFE_INTEGER : order.indexOf(key) + 1 || order.length + 1
  return [...by.entries()].sort(([a], [b]) => rank(a) - rank(b))
}

export function Deals({ page }: { page: CompanyPage }) {
  const m = useMessages(companyMessages).page
  const lang = useLang()
  return (
    <Section title={m.deals} help={m.dealsHelp}>
      {page.deals.length === 0 ? (
        <p className="text-[0.9rem] text-ink-soft">{m.noDeals}</p>
      ) : (
        <div className="flex flex-col gap-[0.8rem]">
          {groups(page).map(([key, { name, cards }]) => (
            <div key={key} className="flex flex-col gap-[0.3rem]">
              <h4 className="font-medium text-[0.88rem] text-ink-soft uppercase tracking-wide">
                {key === UNSORTED ? m.unsorted : name}
                <span className="ml-2 font-mono text-ink-dim normal-case">{cards.length}</span>
              </h4>
              <ul className="flex flex-col rounded-inset border border-line">
                {cards.map((d) => (
                  <li
                    key={d.ref}
                    className="flex min-w-0 flex-wrap items-center gap-x-[0.6rem] gap-y-1 border-line px-[0.8rem] py-[0.45rem] text-[0.95rem] not-first:border-t"
                  >
                    <span className="selectable min-w-0 truncate">{d.title}</span>
                    <span className="text-[0.88rem] text-ink-soft">
                      {[
                        d.ref.startsWith("lead:") ? m.lead : null,
                        d.stage,
                        d.amount && d.currency ? moneyOf(d.amount, d.currency, lang) : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    {m.status[d.status] && (
                      <Pill size="sm" tone={d.status === "won" ? "brand" : "neutral"}>
                        {m.status[d.status]}
                      </Pill>
                    )}
                    <span className="ml-auto">
                      <CopyRef value={d.ref} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {page.dealsMore && <p className="text-[0.9rem] text-ink-dim">{m.moreDeals}</p>}
    </Section>
  )
}

function Totals({ title, rows, words }: { title: string; rows: FinanceTotal[]; words: Record<string, string> }) {
  const m = useMessages(companyMessages).page
  const lang = useLang()
  if (rows.length === 0) return null
  return (
    <div className="flex flex-col gap-[0.2rem]">
      <h4 className="text-[0.92rem] text-ink-soft">{title}</h4>
      <ul className="flex flex-col gap-[0.15rem] text-[0.95rem]">
        {rows.map((t) => (
          <li key={`${t.status}-${t.currency}`} className="flex flex-wrap items-baseline gap-x-[0.6rem]">
            <span className="font-medium tabular-nums">{moneyOf(t.total, t.currency, lang)}</span>
            <span className="text-ink-soft">{words[t.status] ?? t.status}</span>
            <span className="text-[0.85rem] text-ink-dim">{m.rows(t.rows)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Money({ money }: { money: CompanyMoney }) {
  const m = useMessages(companyMessages).page
  const none = money.invoices.length === 0 && money.payments.length === 0
  return (
    <Section title={m.money} help={m.moneyHelp}>
      {none ? (
        <p className="text-[0.9rem] text-ink-soft">{m.noMoney}</p>
      ) : (
        <div className="grid gap-[0.8rem] sm:grid-cols-2">
          <Totals title={m.invoices} rows={money.invoices} words={m.invoiceStatus} />
          <Totals title={m.payments} rows={money.payments} words={m.paymentStatus} />
        </div>
      )}
      {money.unconfirmed > 0 && <p className="text-[0.9rem] text-ink-dim">{m.unconfirmed(money.unconfirmed)}</p>}
      {!money.complete && <p className="text-[0.9rem] text-warn-ink">{m.incomplete}</p>}
    </Section>
  )
}

const TOUCH_ICONS: Record<string, ReactNode> = {
  message: <MessageSquare className="size-4 shrink-0 text-ink-dim" aria-hidden />,
  mail: <Mail className="size-4 shrink-0 text-ink-dim" aria-hidden />,
  meeting: <Video className="size-4 shrink-0 text-ink-dim" aria-hidden />,
}

export function History({ page }: { page: CompanyPage }) {
  const m = useMessages(companyMessages).page
  const lang = useLang()
  const now = new Date()
  const more = page.historyTotal - page.history.length
  return (
    <Section title={m.history} help={m.historyCounts(page.messages, page.mail, page.meetings)}>
      {page.history.length === 0 ? (
        <p className="text-[0.9rem] text-ink-soft">{m.noHistory}</p>
      ) : (
        <ul className="flex flex-col gap-[0.55rem]">
          {page.history.map((t) => (
            <li key={t.ref} className="flex min-w-0 items-start gap-[0.6rem] text-[0.95rem]">
              <span className="mt-[0.2rem]" title={m.touch[t.kind] ?? t.kind}>
                {TOUCH_ICONS[t.kind] ?? TOUCH_ICONS.message}
              </span>
              <span className="flex min-w-0 flex-col">
                {t.title && <span className="selectable truncate font-medium">{t.title}</span>}
                {t.text && <span className="selectable line-clamp-2 text-ink-soft">{t.text}</span>}
              </span>
              {t.at && (
                <span className="ml-auto shrink-0 font-mono text-[0.85rem] text-ink-dim tabular-nums">
                  {formatWhen(t.at, now, lang)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {more > 0 && <p className="text-[0.9rem] text-ink-dim">{m.moreHistory(more)}</p>}
    </Section>
  )
}

export function Files({ files }: { files: FileLine[] }) {
  const m = useMessages(companyMessages).page
  return (
    <Section title={m.files}>
      {files.length === 0 ? (
        <p className="text-[0.9rem] text-ink-soft">{m.noFiles}</p>
      ) : (
        <ul className="flex flex-col gap-[0.3rem]">
          {files.map((f) => {
            const name = f.title ?? f.path ?? f.ref
            return (
              <li key={f.ref} className="flex min-w-0 items-center gap-[0.5rem] text-[0.95rem]">
                <FileText className="size-4 shrink-0 text-ink-dim" aria-hidden />
                {f.ref.startsWith("document:") ? (
                  <button
                    type="button"
                    aria-label={m.openFile(name)}
                    onClick={() => openDocument(f.ref, name)}
                    className="min-w-0 cursor-pointer truncate rounded-rack text-left hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
                  >
                    {name}
                  </button>
                ) : (
                  <span className="selectable min-w-0 truncate">{name}</span>
                )}
                <CopyRef value={f.ref} />
              </li>
            )
          })}
        </ul>
      )}
    </Section>
  )
}

export function Coverage({ coverage }: { coverage: Covered }) {
  const m = useMessages(companyMessages).page
  return (
    <Section title={m.coverage}>
      <p className="text-[0.9rem] text-ink-soft">
        {coverage.accounts.length > 0 ? m.accounts(coverage.accounts.join(", ")) : m.noAccounts}
      </p>
      {coverage.notRead.length > 0 && (
        <ul className="flex flex-col gap-[0.15rem] text-[0.9rem] text-ink-soft">
          {coverage.notRead.map((n) => (
            <li key={n.source}>
              <span className="font-medium text-ink">{m.notRead}</span> · {n.source}: {n.reason}
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
