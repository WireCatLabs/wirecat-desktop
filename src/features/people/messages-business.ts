import { type Messages, plural } from "@/i18n"

/** The person's companies, managers and deals on their card (cli-private#565 §4.3, item 2). */
const en = {
  loading: "Reading their companies and deals…",
  failed: "Could not read their companies and deals.",
  old: "This wcat cannot show a person's companies and deals yet. Update wcat on the Tools page.",
  companies: "Companies",
  companiesHelp: "Where they work and in what role. Confirm what a CRM reported, change a role, or say it ended.",
  reportsTo: "Reports to",
  directReports: "Reports to them",
  deals: "Deals and leads",
  dealsHelp: "Their part in each, and the stage it is in.",
  lead: "Lead",
  status: { won: "Won", lost: "Lost" } as Record<string, string>,
  moreDeals: (n: number) => plural("en", n, { one: "and # more", other: "and # more" }),
  openCompany: (name: string) => `Open ${name}`,
  openPerson: (name: string) => `Open ${name}`,
}

const ru: typeof en = {
  loading: "Читаем компании и сделки…",
  failed: "Не удалось прочитать компании и сделки.",
  old: "Эта версия wcat еще не показывает компании и сделки человека. Обновите wcat на странице «Инструменты».",
  companies: "Компании",
  companiesHelp:
    "Где человек работает и в какой роли. Подтвердите то, что сообщила CRM, смените роль или отметьте, что это в прошлом.",
  reportsTo: "Подчиняется",
  directReports: "Подчиняются ему",
  deals: "Сделки и лиды",
  dealsHelp: "Роль человека в каждой и этап, на котором она сейчас.",
  lead: "Лид",
  status: { won: "Выиграна", lost: "Проиграна" },
  moreDeals: (n) => `и еще ${n}`,
  openCompany: (name) => `Открыть ${name}`,
  openPerson: (name) => `Открыть ${name}`,
}

const es: typeof en = {
  loading: "Leyendo sus empresas y tratos…",
  failed: "No se pudieron leer sus empresas y tratos.",
  old: "Esta versión de wcat aún no muestra las empresas y tratos de una persona. Actualiza wcat en la página Herramientas.",
  companies: "Empresas",
  companiesHelp: "Dónde trabaja y con qué rol. Confirma lo que dijo un CRM, cambia un rol o marca que terminó.",
  reportsTo: "Depende de",
  directReports: "Dependen de esta persona",
  deals: "Tratos y leads",
  dealsHelp: "Su papel en cada uno y la etapa en que está.",
  lead: "Lead",
  status: { won: "Ganado", lost: "Perdido" },
  moreDeals: (n) => plural("es", n, { one: "y # más", other: "y # más" }),
  openCompany: (name) => `Abrir ${name}`,
  openPerson: (name) => `Abrir a ${name}`,
}

export const businessMessages: Messages<typeof en> = { en, ru, es }
