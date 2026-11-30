#!/usr/bin/env node
// Converts the burobiz.ai demo agency week (docs/demo/world.json in burobiz-ai, all made up) into the seed set's shape,
// next to data/. `?showcase=agency` in the browser build reads these files, so the website's screenshots show the
// agency. Listings, Avito chats and calls stay out: WireCat has no page for them (burobiz-ai NEED-64).
//
//   node scripts/sandbox-seed/agency/convert.mjs <world.json>
//   pnpm exec biome format --write scripts/sandbox-seed/agency
import { readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const [source] = process.argv.slice(2)
if (!source) {
  console.error("usage: node scripts/sandbox-seed/agency/convert.mjs <world.json>")
  process.exit(2)
}
const world = JSON.parse(readFileSync(source, "utf8"))
const out = dirname(fileURLToPath(import.meta.url))
const write = (name, value) => writeFileSync(join(out, name), `${JSON.stringify(value, null, 2)}\n`)

// The owner of this WireCat is the broker whose Telegram and WhatsApp hold the messenger chats.
const OWNER = "b1"
const PROFILE = "work"
const ROLES = {
  head: "Руководитель",
  qualifier: "Квалификатор",
  buyer_broker: "Брокер по покупателям",
  seller_broker: "Брокер по продавцам",
}

const MSK = 3 * 3600_000
const day = (iso) => Math.floor((Date.parse(iso) + MSK) / 86400_000)
const now = world.now
const daysAgo = (iso) => day(now) - day(iso)
const hhmm = (iso) => new Date(Date.parse(iso) + MSK).toISOString().slice(11, 16)

const contact = new Map(world.contacts.map((c) => [c.id, c]))
const staff = new Map(world.staff.map((s) => [s.id, s]))
const listing = new Map(world.listings.map((l) => [l.id, l]))
const nameOf = (id) => contact.get(id)?.name ?? staff.get(id)?.name ?? id

// Masked phones (+7 9** ***-57-80) are not numbers a tool could match, so people carry names only.
const people = [
  ...world.staff.map((s) => ({ id: s.id, name: s.name, position: ROLES[s.role] })),
  ...world.contacts.map((c) => ({ id: c.id, name: c.name })),
]
write("people.json", { people, automated: [], companies: [] })

const outcomeOrder = (stages) => [
  ...stages.filter((s) => s.outcome === "open"),
  ...stages.filter((s) => s.outcome === "won"),
  ...stages.filter((s) => s.outcome === "lost"),
]
const stagesOf = (deals) => {
  const seen = new Map()
  for (const d of deals)
    for (const h of d.history ?? [{ stage: d.stage, stage_ru: d.stage_ru }]) {
      const final = h.stage === d.stage
      const outcome = final && d.status !== "open" ? d.status : "open"
      if (!seen.has(h.stage) || outcome !== "open") seen.set(h.stage, { id: h.stage, name: h.stage_ru, outcome })
    }
  return outcomeOrder([...seen.values()]).map(({ id, name }) => ({ id, name }))
}

const LEAD_STAGES = [
  ["in_progress", "В работе", "open"],
  ["qualified", "Передан брокеру", "won"],
  ["no_answer", "Недозвон", "lost"],
  ["no_phone", "Не оставил телефон", "lost"],
  ["duplicate", "Дубль", "lost"],
  ["is_seller", "Продавец", "lost"],
  ["advertising", "Реклама", "lost"],
  ["equipment", "Оборудование", "lost"],
  ["agent", "Агент", "lost"],
  ["already_bought", "Уже купил", "lost"],
  ["wants_object_now", "Хочет сразу на объект", "lost"],
  ["other_city", "Другой город", "lost"],
  ["not_closed", "Не дожал", "lost"],
  ["other", "Другое", "lost"],
]
const CHANNEL = { avito_chat: "Чат Авито", avito_call: "Звонок с Авито", site: "Заявка с сайта" }

const unique = () => {
  const used = new Set()
  return (...variants) => {
    const title = variants.find((t) => !used.has(t)) ?? variants.at(-1)
    used.add(title)
    return title
  }
}
const dealTitle = unique()
const deal = (d) => {
  const where = d.listing ? listing.get(d.listing).title : "оценка бизнеса"
  return {
    id: d.id,
    title: dealTitle(`${where}, ${nameOf(d.contact)}`, `${where}, ${nameOf(d.contact)} (${d.id})`),
    pipeline: d.pipeline,
    stage: d.stage,
    ...(d.amount ? { amount: d.amount.toFixed(2), currency: "RUB" } : {}),
    people: [d.contact],
  }
}
const leadTitle = unique()
write("crm.json", {
  pipelines: [
    { id: "buyers", name: "Покупатели", kind: "deal", stages: stagesOf(world.buyer_deals) },
    { id: "sellers", name: "Продавцы", kind: "deal", stages: stagesOf(world.seller_deals) },
    { id: "leads", name: "Заявки", kind: "lead", stages: LEAD_STAGES.map(([id, name]) => ({ id, name })) },
  ],
  deals: [...world.buyer_deals, ...world.seller_deals].map(deal),
  leads: world.leads.map((l) => {
    const base = `${CHANNEL[l.channel]}: ${nameOf(l.contact)}`
    const about = l.listing ? `${base}, ${listing.get(l.listing).title}` : base
    return {
      id: l.id,
      title: leadTitle(base, about, `${about} (${l.id})`),
      pipeline: "leads",
      stage: l.outcome,
      people: [l.contact],
    }
  }),
})

// world.json has no tasks: each one here is the next step of a deal or lead, or a line of the morning digest.
const tasks = []
const task = (t) => tasks.push(t)
const where = (d) => (d.listing ? listing.get(d.listing).title : "оценка бизнеса")
const dueIn = (iso) => -daysAgo(iso)
const priceRank = (amount) => (amount >= 30_000_000 ? "high" : amount >= 10_000_000 ? "medium" : "low")
for (const d of world.buyer_deals) {
  const who = nameOf(d.contact)
  const base = { project: "BUY", assignee: d.broker }
  if (d.stage === "meeting_set" && d.meeting) {
    const soon = dueIn(d.meeting.at) <= 3 && dueIn(d.meeting.at) >= 0
    const done = Date.parse(d.meeting.at) < Date.parse(now)
    task({
      ...base,
      id: `${d.id}-meeting`,
      title: `Встреча с покупателем: ${where(d)}, ${who}`,
      status: done ? "done" : "todo",
      priority: soon ? "high" : priceRank(d.amount),
      due_in_days: dueIn(d.meeting.at),
    })
  } else if (d.stage === "taken") {
    task({
      ...base,
      id: `${d.id}-call`,
      title: `Позвонить покупателю: ${where(d)}, ${who}`,
      status: "open",
      priority: priceRank(d.amount),
    })
  } else if (d.stage === "contract_signed") {
    task({
      ...base,
      id: `${d.id}-owner`,
      title: `Встреча с собственником по лицензии и персоналу: ${where(d)}`,
      status: "in_progress",
      priority: "high",
      due_in_days: 3,
    })
  } else if (d.status === "won") {
    task({
      ...base,
      id: `${d.id}-keys`,
      title: `Передать ключи и кассу: ${where(d)}, ${who}`,
      status: "done",
      priority: "high",
    })
  } else if (d.status === "lost" && d.closed && daysAgo(d.closed) <= 6) {
    task({ ...base, id: `${d.id}-call`, title: `Позвонить покупателю: ${where(d)}, ${who}`, status: "dismissed" })
  }
}
const SELLER_STEP = {
  new: ["Связаться с продавцом", "open"],
  taken: ["Оценить бизнес продавца", "in_progress"],
  object_in_base: ["Внести объект в базу", "done"],
  changed_mind: ["Оценить бизнес продавца", "dismissed"],
}
for (const d of world.seller_deals) {
  const [step, status] = SELLER_STEP[d.stage]
  const what = d.listing ? `${where(d)}, ${nameOf(d.contact)}` : nameOf(d.contact)
  task({
    id: `${d.id}-step`,
    project: "SELL",
    title: `${step}: ${what}`,
    status,
    priority: "medium",
    assignee: d.broker,
  })
}
const READINESS = { A: "high", B: "medium", C: "low" }
for (const l of world.leads.filter((l) => l.outcome === "in_progress")) {
  task({
    id: `${l.id}-qualify`,
    project: "LEAD",
    title: `Квалифицировать заявку: ${nameOf(l.contact)}${l.listing ? `, ${listing.get(l.listing).title}` : ""}`,
    status: "todo",
    priority: READINESS[l.readiness] ?? "medium",
    assignee: l.qualifier,
  })
}
const digest = world.digest
const worst = staff.get(digest.worst_manager[0])
task({
  id: "digest-not-called",
  project: "LEAD",
  title: `Перезвонить по заявкам без звонка дольше часа: ${digest.leads_not_called_over_hour}`,
  status: "todo",
  priority: "critical",
  assignee: "q1",
  due_in_days: 0,
})
task({
  id: "digest-script-errors",
  project: "BUY",
  title: `Разобрать звонки с ошибками скрипта: ${digest.transcribed_with_errors} из ${digest.transcribed_calls}`,
  status: "in_progress",
  priority: "medium",
  agent: "claude-code",
})
task({
  id: "digest-silent-listings",
  project: "SELL",
  title: `Обновить объявления без чатов за неделю: ${digest.active_listings_without_chats} из ${digest.active_listings}`,
  status: "open",
  priority: "medium",
  assignee: "s1",
})
write("projects.json", {
  projects: [
    { key: "BUY", name: "Покупатели", type: "work" },
    { key: "SELL", name: "Продавцы", type: "work" },
    { key: "LEAD", name: "Заявки", type: "work" },
  ],
  tasks,
  chat_tasks: [],
})

const TOOL = { telegram: "tg", max: "max", whatsapp: "wa" }
const owner = staff.get(OWNER)
const messengers = {}
for (const chat of world.messenger_chats.filter((c) => c.staff === OWNER)) {
  const bin = TOOL[chat.channel]
  messengers[bin] ??= {
    profile: PROFILE,
    account: { id: `seed-${bin}-${OWNER}`, name: owner.name, username: null },
    chats: [],
  }
  messengers[bin].chats.push({
    id: `seed-${bin}-${chat.id}`,
    title: nameOf(chat.contact),
    kind: "dialog",
    with: [chat.contact],
    messages: chat.messages.map((m) => [daysAgo(m.at), hhmm(m.at), m.from === "staff" ? "me" : chat.contact, m.text]),
  })
}
write("messengers.json", { tools: messengers })

const open = tasks.filter((t) => ["open", "todo", "in_progress"].includes(t.status))
const report = {
  format: "wirecat.report/1",
  kind: "morning-digest",
  summary:
    `За ночь ${digest.night_chats} чата, бот ответил на ${digest.night_answered_by_bot}, телефон оставили ${digest.night_phones}. ` +
    `${digest.leads_not_called_over_hour} заявки ждут звонка дольше часа.`,
  sections: [
    {
      kind: "today",
      items: [
        {
          type: "task",
          topic: `${digest.leads_not_called_over_hour} заявки без звонка дольше часа`,
          action: "перезвонить до обеда",
          count: digest.leads_not_called_over_hour,
          priority: "high",
          channel: "crm",
        },
        {
          type: "fact",
          topic: "Ночные чаты",
          detail: `${digest.night_chats} чата, бот ответил на ${digest.night_answered_by_bot}, телефон оставили ${digest.night_phones}`,
          channel: "crm",
        },
      ],
    },
    {
      kind: "crm",
      items: [
        {
          type: "risk",
          topic: "Объекты без чатов за неделю",
          detail: `${digest.active_listings_without_chats} из ${digest.active_listings} активных`,
          channel: "crm",
        },
        {
          type: "risk",
          topic: "Звонки с ошибками скрипта",
          detail: `${digest.transcribed_with_errors} из ${digest.transcribed_calls} расшифрованных, у одного брокера ${digest.worst_manager[1]}`,
          who: worst.name,
          channel: "crm",
        },
      ],
    },
  ],
  scope: {
    from: new Date(Date.parse(digest.at) - 86400_000).toISOString(),
    to: new Date(Date.parse(digest.at)).toISOString(),
    sources: [
      { kind: "telegram", accounts: 1 },
      { kind: "whatsapp", accounts: 1 },
      { kind: "crm", accounts: 1 },
    ],
    counts: { chats: digest.night_chats, mail: 0, tasks: open.length, meetings: 0 },
  },
  tasks: {
    overdue: open.filter((t) => t.due_in_days < 0).length,
    today: open.filter((t) => t.due_in_days === 0).length,
    tomorrow: open.filter((t) => t.due_in_days === 1).length,
    new: 0,
  },
}
const text = [
  "# Утренняя сводка",
  "",
  report.summary,
  "",
  ...report.sections.flatMap((s) => s.items.map((i) => `- ${i.topic}: ${i.detail ?? i.action}`)),
  "",
].join("\n")
write("digests.json", {
  digest: { name: "morning-digest", title: "Утренняя сводка", at: hhmm(digest.at) },
  days: [{ days_ago: daysAgo(digest.at), report, text }],
})
write("seed.json", { version: 1, anchor: now.slice(0, 10) })

console.log(
  `agency: ${people.length} people, ${world.buyer_deals.length + world.seller_deals.length} deals, ` +
    `${world.leads.length} leads, ${tasks.length} tasks, ${Object.values(messengers).flatMap((m) => m.chats).length} chats`,
)
