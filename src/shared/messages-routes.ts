import type { Messages } from "@/i18n"

export type RouteKind = "telegramBot" | "email"

const en = {
  routeKinds: { telegramBot: "Telegram bot", email: "Mail" } satisfies Record<RouteKind, string>,
  addRoute: "Add",
  routeKind: "Where",
  routeProfileLabel: (kind: RouteKind): string => (kind === "email" ? "Mail account" : "Bot account"),
  routeProfileHint: (kind: RouteKind): string =>
    kind === "email" ? "The mailbox it is sent from." : "The bot that sends it.",
  routeToLabel: (kind: RouteKind): string => (kind === "email" ? "Address" : "Chat or person"),
  routeToHint: (kind: RouteKind): string =>
    kind === "email" ? "Who receives it." : "A chat id, or user:<id> for a private chat with the bot.",
  routeIncomplete: (kind: RouteKind): string =>
    kind === "email" ? "Choose an account and type an address first." : "Choose an account and type a chat id first.",
  removeRoute: (route: string) => `Remove ${route}`,
  ownChat: (profile: string) => `you, in ${profile}`,
  ownMailbox: (profile: string) => `mailbox ${profile}`,
}

const ru: typeof en = {
  routeKinds: { telegramBot: "Telegram-бот", email: "Почта" },
  addRoute: "Добавить",
  routeKind: "Куда",
  routeProfileLabel: (kind) => (kind === "email" ? "Почтовый аккаунт" : "Аккаунт бота"),
  routeProfileHint: (kind) =>
    kind === "email" ? "Ящик, с которого уйдет письмо." : "Бот, от которого придет сообщение.",
  routeToLabel: (kind) => (kind === "email" ? "Адрес" : "Чат или пользователь"),
  routeToHint: (kind) => (kind === "email" ? "Кто получит письмо." : "Id чата или user:<id> для личного чата с ботом."),
  routeIncomplete: (kind) =>
    kind === "email" ? "Сначала выберите аккаунт и введите адрес." : "Сначала выберите аккаунт и введите id чата.",
  removeRoute: (route) => `Убрать ${route}`,
  ownChat: (profile) => `вы, в профиле ${profile}`,
  ownMailbox: (profile) => `ящик ${profile}`,
}

const es: typeof en = {
  routeKinds: { telegramBot: "Bot de Telegram", email: "Correo" },
  addRoute: "Añadir",
  routeKind: "Dónde",
  routeProfileLabel: (kind) => (kind === "email" ? "Cuenta de correo" : "Cuenta del bot"),
  routeProfileHint: (kind) => (kind === "email" ? "El buzón desde el que se envía." : "El bot que lo envía."),
  routeToLabel: (kind) => (kind === "email" ? "Dirección" : "Chat o persona"),
  routeToHint: (kind) =>
    kind === "email" ? "Quién lo recibe." : "Un id de chat, o user:<id> para un chat privado con el bot.",
  routeIncomplete: (kind) =>
    kind === "email"
      ? "Primero elige una cuenta y escribe una dirección."
      : "Primero elige una cuenta y escribe un id de chat.",
  removeRoute: (route) => `Quitar ${route}`,
  ownChat: (profile) => `tú, en ${profile}`,
  ownMailbox: (profile) => `buzón ${profile}`,
}

export const routeMessages: Messages<typeof en> = { en, ru, es }
