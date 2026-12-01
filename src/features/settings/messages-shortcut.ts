import type { Messages } from "@/i18n"

/** Settings, the quick search's shortcuts (owner, 2026-11-29). */
const en = {
  heading: "Quick search",
  intro: (inApp: string) =>
    `${inApp} opens quick search inside WireCat. The shortcut below opens it from any app, with WireCat in the background.`,
  switchLabel: "Open quick search from any app",
  current: (keys: string) => `Shortcut: ${keys}`,
  off: "Off. Quick search opens only inside WireCat.",
  change: "Change",
  recording: "Press the new shortcut, or Esc to keep this one",
  reset: "Default",
  needsModifier: "Hold Ctrl, Alt or Cmd with the key: a shortcut for every app must not take a plain key.",
  refused: "This shortcut is taken by the system or another app. Choose another.",
  wayland:
    "This desktop does not let apps take a key from every app. Add a shortcut in your system's keyboard settings that runs this command:",
}

const ru: typeof en = {
  heading: "Быстрый поиск",
  intro: (inApp: string) =>
    `${inApp} открывает быстрый поиск внутри WireCat. Сочетание ниже открывает его из любого приложения, даже когда WireCat в фоне.`,
  switchLabel: "Открывать быстрый поиск из любого приложения",
  current: (keys: string) => `Сочетание: ${keys}`,
  off: "Выключено. Быстрый поиск открывается только внутри WireCat.",
  change: "Изменить",
  recording: "Нажмите новое сочетание или Esc, чтобы оставить это",
  reset: "По умолчанию",
  needsModifier:
    "Зажмите Ctrl, Alt или Cmd вместе с клавишей: сочетание для всех приложений не может быть одной клавишей.",
  refused: "Это сочетание занято системой или другим приложением. Выберите другое.",
  wayland:
    "Этот рабочий стол не дает приложениям занимать клавиши во всех приложениях. Добавьте сочетание в настройках клавиатуры системы, которое запускает эту команду:",
}

const es: typeof en = {
  heading: "Búsqueda rápida",
  intro: (inApp: string) =>
    `${inApp} abre la búsqueda rápida dentro de WireCat. El atajo de abajo la abre desde cualquier aplicación, con WireCat en segundo plano.`,
  switchLabel: "Abrir la búsqueda rápida desde cualquier aplicación",
  current: (keys: string) => `Atajo: ${keys}`,
  off: "Desactivado. La búsqueda rápida solo se abre dentro de WireCat.",
  change: "Cambiar",
  recording: "Pulsa el nuevo atajo, o Esc para mantener este",
  reset: "Predeterminado",
  needsModifier:
    "Mantén Ctrl, Alt o Cmd con la tecla: un atajo para todas las aplicaciones no puede ser una tecla sola.",
  refused: "El sistema u otra aplicación ya usa este atajo. Elige otro.",
  wayland:
    "Este escritorio no deja que las aplicaciones tomen una tecla en todas las aplicaciones. Añade un atajo en los ajustes de teclado del sistema que ejecute este comando:",
}

export const shortcutMessages: Messages<typeof en> = { en, ru, es }
