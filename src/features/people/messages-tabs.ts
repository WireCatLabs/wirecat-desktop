import { type Messages, plural } from "@/i18n"

/** Contacts' three tabs and the filters inside People (owner, 2026-11-25). */
const en = {
  tabsLabel: "Which contacts",
  pageFailed: (why: string) => `Could not read this list: ${why}`,
  bots: (n: number) => plural("en", n, { one: "# bot", other: "# bots" }),
  tabs: { people: "People", bots: "Bots", organizations: "Organizations" },
  peopleFilter: {
    person: "Known",
    stranger: "Not known",
    automated: "Look automated",
    unsorted: "Incomplete",
  } as Record<string, string>,
  botHelp: "Programs that write to you: no-reply and alert addresses, a shop's or a service's mail, messenger bots.",
  automatedPeopleHelp: "People wcat marks by a name or a bulk mailbox, not yet sorted as bots.",
  strangerHelp:
    "People who wrote to you and got no reply, senders you never wrote to, and authors from big groups and channels, " +
    "so nothing ties them to you yet. Someone moves to Known when you write to them, in any messenger or by mail, " +
    "or when you give them a name of your own or a note in tg, wa or max.",
}

const ru: typeof en = {
  tabsLabel: "Какие контакты",
  pageFailed: (why: string) => `Не удалось прочитать этот список: ${why}`,
  bots: (n: number) => plural("ru", n, { one: "# бот", few: "# бота", many: "# ботов", other: "# бота" }),
  tabs: { people: "Люди", bots: "Боты", organizations: "Организации" },
  peopleFilter: {
    person: "Знакомые",
    stranger: "Незнакомые",
    automated: "Похожи на ботов",
    unsorted: "Неполные",
  },
  botHelp:
    "Программы, которые вам пишут: адреса no-reply и уведомлений, письма магазинов и сервисов, боты в мессенджерах.",
  automatedPeopleHelp: "Люди, которых wcat отметил по имени или массовому адресу; в боты они ещё не перенесены.",
  strangerHelp:
    "Люди, которые написали вам и не получили ответа, отправители, которым вы никогда не писали, и авторы из " +
    "больших групп и каналов. Пока их с вами ничего не связывает. Человек переходит в Знакомые, когда вы ему " +
    "пишете, в любом мессенджере или письмом, или когда вы переименовываете его у себя или добавляете заметку " +
    "в tg, wa или max.",
}

const es: typeof en = {
  tabsLabel: "Qué contactos",
  pageFailed: (why: string) => `No se pudo leer esta lista: ${why}`,
  bots: (n: number) => plural("es", n, { one: "# bot", other: "# bots" }),
  tabs: { people: "Personas", bots: "Bots", organizations: "Organizaciones" },
  peopleFilter: {
    person: "Conocidos",
    stranger: "Desconocidos",
    automated: "Parecen bots",
    unsorted: "Incompletos",
  },
  botHelp:
    "Programas que te escriben: direcciones no-reply y de avisos, correo de tiendas y servicios, bots de mensajería.",
  automatedPeopleHelp: "Personas que wcat marca por un nombre o un buzón masivo, aún no pasadas a bots.",
  strangerHelp:
    "Personas que te escribieron y no recibieron respuesta, remitentes a los que nunca escribiste y autores de " +
    "grupos grandes y canales, así que nada los une a ti todavía. Alguien pasa a Conocidos cuando le escribes, en " +
    "cualquier mensajería o por correo, o cuando le pones un nombre a tu gusto o una nota en tg, wa o max.",
}

export const tabMessages: Messages<typeof en> = { en, ru, es }
