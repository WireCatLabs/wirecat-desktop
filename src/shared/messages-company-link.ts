import type { Messages } from "@/i18n"

const en = { open: (name: string) => `Open ${name}'s company page` }
const ru: typeof en = { open: (name) => `Открыть страницу компании ${name}` }
const es: typeof en = { open: (name) => `Abrir la página de la empresa ${name}` }

export const companyLinkMessages: Messages<typeof en> = { en, ru, es }
