import type { Messages } from "@/i18n"

/** The Tools page pointed at a WireCat Box over SSH (`box-store.ts`, plan docs/dev/plans/2026-12-13-remote-box.md). */
const en = {
  computer: "Computer",
  here: "This computer",
  onBox: (host: string, version: string | null) =>
    version
      ? `Installs, sign-ins and syncs on this page now run on ${host}, with WireCat ${version} there.`
      : `Installs, sign-ins and syncs on this page now run on ${host}.`,
  connecting: (host: string) => `Connecting to ${host}…`,
  unreachable: "WireCat cannot reach the box.",
  locked: "The keyring on the box is locked, so its tools cannot read their sign-ins.",
  lockedWhy:
    "This is normal after the box restarts. Unlock it once in a terminal on this computer: it asks for the keyring password, which goes to the box only.",
  absent: "The box has no keyring yet, so its tools cannot keep a sign-in.",
  absentWhy: "Run this once in a terminal on this computer: it creates the keyring with a password you choose.",
  copy: "Copy the command",
  checkAgain: "Check again",
  checking: "Checking…",
  files: (value: string) =>
    `The box saves sign-ins to files (WIRECAT_CREDENTIAL_STORAGE=${value} there), where agents on it can read them. Remove that setting on the box to keep them in its keyring.`,
}

const ru: typeof en = {
  computer: "Компьютер",
  here: "Этот компьютер",
  onBox: (host, version) =>
    version
      ? `Установка, вход и синхронизация на этой странице теперь идут на ${host}, там WireCat ${version}.`
      : `Установка, вход и синхронизация на этой странице теперь идут на ${host}.`,
  connecting: (host) => `Подключение к ${host}…`,
  unreachable: "WireCat не может подключиться к боксу.",
  locked: "Хранилище ключей на боксе закрыто, поэтому инструменты не могут прочитать свои входы.",
  lockedWhy:
    "Так бывает после перезагрузки бокса. Откройте его один раз в терминале на этом компьютере: команда спросит пароль хранилища, он уходит только на бокс.",
  absent: "На боксе еще нет хранилища ключей, поэтому инструменты не могут сохранить вход.",
  absentWhy: "Выполните это один раз в терминале на этом компьютере: команда создаст хранилище с вашим паролем.",
  copy: "Скопировать команду",
  checkAgain: "Проверить снова",
  checking: "Проверка…",
  files: (value) =>
    `Бокс сохраняет входы в файлы (там задано WIRECAT_CREDENTIAL_STORAGE=${value}), где их могут прочитать агенты на нем. Уберите эту настройку на боксе, чтобы входы хранились в его хранилище ключей.`,
}

const es: typeof en = {
  computer: "Ordenador",
  here: "Este ordenador",
  onBox: (host, version) =>
    version
      ? `Las instalaciones, los inicios de sesión y las sincronizaciones de esta página se hacen ahora en ${host}, con WireCat ${version}.`
      : `Las instalaciones, los inicios de sesión y las sincronizaciones de esta página se hacen ahora en ${host}.`,
  connecting: (host) => `Conectando con ${host}…`,
  unreachable: "WireCat no puede conectar con el box.",
  locked: "El llavero del box está bloqueado, así que sus herramientas no pueden leer sus sesiones.",
  lockedWhy:
    "Es normal después de reiniciar el box. Desbloquéalo una vez en un terminal de este ordenador: pide la contraseña del llavero, que va solo al box.",
  absent: "El box aún no tiene llavero, así que sus herramientas no pueden guardar una sesión.",
  absentWhy: "Ejecuta esto una vez en un terminal de este ordenador: crea el llavero con la contraseña que elijas.",
  copy: "Copiar el comando",
  checkAgain: "Comprobar de nuevo",
  checking: "Comprobando…",
  files: (value) =>
    `El box guarda las sesiones en archivos (allí está WIRECAT_CREDENTIAL_STORAGE=${value}), donde los agentes del box pueden leerlas. Quita ese ajuste en el box para guardarlas en su llavero.`,
}

export const boxMessages: Messages<typeof en> = { en, ru, es }
