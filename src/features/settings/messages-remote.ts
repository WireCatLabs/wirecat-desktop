import type { Messages } from "@/i18n"

/** Settings, WireCat on another computer over SSH (plan docs/dev/plans/2026-12-13-remote-box.md). */
const en = {
  heading: "WireCat on another computer",
  badge: "Experiment",
  intro:
    "See the WireCat tools on another computer you reach over SSH, such as a home server or a computer at the office. That computer needs WireCat Desktop installed. This card only reads. To install, sign in and sync there, switch the Tools page to that computer.",
  guide: "How to set this up",
  address: "SSH address",
  placeholder: "me@my-server.local",
  look: "Look",
  looking: "Connecting…",
  installedOn: (host: string) => `Tools on ${host}`,
  none: "No WireCat tool is installed there yet.",
  notThere: (n: number) =>
    n === 1 ? "1 other tool is not installed there." : `${n} other tools are not installed there.`,
  check: "Check",
  checkProfile: (profile: string) => `Check ${profile}`,
  noProfiles: "No profile yet: sign in on that computer first.",
  signedOut: "signed out",
  checking: "Checking…",
  passed: (s: string) => `The check passed in ${s} s.`,
  failed: (code: string, s: string) => `The check found problems (exit code ${code}, ${s} s).`,
  report: "What the tool answered",
  hidden: "Names, numbers and addresses were hidden on that computer before they were sent here.",
}

const ru: typeof en = {
  heading: "WireCat на другом компьютере",
  badge: "Эксперимент",
  intro:
    "Показывает инструменты WireCat на другом компьютере, к которому вы подключаетесь по SSH, например на домашнем сервере или компьютере в офисе. На нем должен быть установлен WireCat Desktop. Эта карточка только читает. Чтобы устанавливать, входить и синхронизировать там, переключите на него страницу «Инструменты».",
  guide: "Как это настроить",
  address: "Адрес SSH",
  placeholder: "me@my-server.local",
  look: "Посмотреть",
  looking: "Подключение…",
  installedOn: (host: string) => `Инструменты на ${host}`,
  none: "Там пока не установлен ни один инструмент WireCat.",
  notThere: (n: number) => `Еще не установлено там: ${n}.`,
  check: "Проверить",
  checkProfile: (profile: string) => `Проверить ${profile}`,
  noProfiles: "Профилей пока нет: сначала войдите на том компьютере.",
  signedOut: "не выполнен вход",
  checking: "Проверка…",
  passed: (s: string) => `Проверка пройдена за ${s} с.`,
  failed: (code: string, s: string) => `Проверка нашла проблемы (код выхода ${code}, ${s} с).`,
  report: "Что ответил инструмент",
  hidden: "Имена, номера и адреса скрыты на том компьютере до отправки сюда.",
}

const es: typeof en = {
  heading: "WireCat en otro ordenador",
  badge: "Experimento",
  intro:
    "Muestra las herramientas de WireCat en otro ordenador al que te conectas por SSH, como un servidor en casa o un ordenador en la oficina. Ese ordenador necesita WireCat Desktop instalado. Esta tarjeta solo lee. Para instalar, iniciar sesión y sincronizar allí, cambia la página Herramientas a ese ordenador.",
  guide: "Cómo configurarlo",
  address: "Dirección SSH",
  placeholder: "me@my-server.local",
  look: "Ver",
  looking: "Conectando…",
  installedOn: (host: string) => `Herramientas en ${host}`,
  none: "Todavía no hay ninguna herramienta de WireCat instalada allí.",
  notThere: (n: number) =>
    n === 1 ? "1 herramienta más no está instalada allí." : `${n} herramientas más no están instaladas allí.`,
  check: "Comprobar",
  checkProfile: (profile: string) => `Comprobar ${profile}`,
  noProfiles: "Aún no hay perfiles: inicia sesión primero en ese ordenador.",
  signedOut: "sin sesión",
  checking: "Comprobando…",
  passed: (s: string) => `La comprobación pasó en ${s} s.`,
  failed: (code: string, s: string) => `La comprobación encontró problemas (código de salida ${code}, ${s} s).`,
  report: "Lo que respondió la herramienta",
  hidden: "Los nombres, números y direcciones se ocultaron en ese ordenador antes de enviarse aquí.",
}

export const remoteMessages: Messages<typeof en> = { en, ru, es }
