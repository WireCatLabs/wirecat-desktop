import type { Messages } from "@/i18n"

const upFor = (s: number, day: string, hour: string, minute: string) => {
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const min = Math.floor((s % 3600) / 60)
  return d > 0 ? `${d} ${day} ${h} ${hour}` : h > 0 ? `${h} ${hour} ${min} ${minute}` : `${min} ${minute}`
}

/** The Tools page pointed at another computer over SSH (`box-store.ts`, plan docs/dev/plans/2026-12-13-remote-box.md). */
const en = {
  computer: "Computer",
  here: "This computer",
  guide: "How to set this up",
  onBox: (host: string, version: string | null) =>
    version
      ? `Installs, sign-ins and syncs on this page now run on ${host}, with WireCat ${version} there.`
      : `Installs, sign-ins and syncs on this page now run on ${host}.`,
  connecting: (host: string) => `Connecting to ${host}…`,
  unreachable: "WireCat cannot reach the remote computer.",
  locked: "The keyring on the remote computer is locked, so its tools cannot read their sign-ins.",
  lockedWhy:
    "This is normal after the remote computer restarts. Unlock it once in a terminal on this computer: it asks for the keyring password, which goes to the remote computer only.",
  absent: "The remote computer has no keyring yet, so its tools cannot keep a sign-in.",
  absentWhy: "Run this once in a terminal on this computer: it creates the keyring with a password you choose.",
  copy: "Copy the command",
  checkAgain: "Check again",
  checking: "Checking…",
  files: (value: string) =>
    `The remote computer saves sign-ins to files (WIRECAT_CREDENTIAL_STORAGE=${value} there), where agents on it can read them. Remove that setting on the remote computer to keep them in its keyring.`,
  timersFiles:
    "Timed syncs on the remote computer would not keep sign-ins in its keyring: its timers do not get WIRECAT_CREDENTIAL_STORAGE=keyring. New schedules there are off until they do.",
  timersFilesWhy:
    "Run this once in a terminal on this computer. It gives the remote computer's timers the setting now and after every restart.",
  nolinger: "The remote computer's timers stop when nobody is connected to it, so new schedules there are off.",
  nolingerWhy:
    "Run this once in a terminal on this computer. It asks for your password on the remote computer, because it changes a system setting there.",
  notimers: "WireCat cannot ask the remote computer's systemd about its timers, so new schedules there are off.",
  statusHeading: "Remote computer",
  refresh: "Refresh",
  temperature: "CPU temperature",
  memory: "Memory",
  disk: "Disk",
  uptime: "Running for",
  wifi: "Wi-Fi",
  tailscale: "Tailscale",
  keyring: "Keyring",
  upgrades: "System updates",
  unknown: "unknown",
  freeOf: (free: string, total: string) => `${free} free of ${total}`,
  upFor: (s: number) => upFor(s, "d", "h", "min"),
  noWifi: "not connected",
  tsUp: "connected",
  tsDown: "off",
  keyOpen: "unlocked",
  keyLocked: "locked: unlock it with the command above",
  waiting: (n: number) => (n === 0 ? "none waiting" : n === 1 ? "1 package waiting" : `${n} packages waiting`),
  upgradesWhy:
    "Updates as of the remote computer's last package list refresh. The remote computer installs them on its own.",
  healthFailed: "WireCat could not read the remote computer's state.",
  healthOld: "WireCat on the remote computer is too old to report its health. Update WireCat there to see it.",
  wifiHeading: "Wi-Fi networks near the remote computer",
  needsPackage:
    "The remote computer does not let WireCat change its Wi-Fi yet: over SSH, its NetworkManager asks for a password nobody can type. A setup package that allows it is coming later.",
  noNetworks: "The remote computer sees no Wi-Fi network.",
  secured: "needs a password",
  connected: "connected",
  join: "Join",
  joinNetwork: (ssid: string) => `Join ${ssid}`,
  joining: "Joining…",
  password: (ssid: string) => `Password for ${ssid}`,
  showPassword: "Show the password",
  hidePassword: "Hide the password",
  switchWarn: (host: string, ssid: string) =>
    `When the remote computer moves to ${ssid}, it may leave the network this computer reaches it on, and WireCat may lose the connection to ${host}.`,
  switchTailscale: "Tailscale is on there, so you can still reach the remote computer over Tailscale after the switch.",
  switchNoTailscale:
    "Tailscale is not on there: if the new network is another one, you may not reach the remote computer until you are on that network too. Set up Tailscale on the remote computer first.",
  joined: (ssid: string) => `The remote computer is now on ${ssid}.`,
  joinLost: (ssid: string) =>
    `The connection to the remote computer dropped while it joined ${ssid}. That is expected if the network changed. Reach it over Tailscale or from ${ssid}, then press Refresh.`,
}

const ru: typeof en = {
  computer: "Компьютер",
  here: "Этот компьютер",
  guide: "Как это настроить",
  onBox: (host, version) =>
    version
      ? `Установка, вход и синхронизация на этой странице теперь идут на ${host}, там WireCat ${version}.`
      : `Установка, вход и синхронизация на этой странице теперь идут на ${host}.`,
  connecting: (host) => `Подключение к ${host}…`,
  unreachable: "WireCat не может подключиться к удаленному компьютеру.",
  locked: "Хранилище ключей на удаленном компьютере закрыто, поэтому инструменты не могут прочитать свои входы.",
  lockedWhy:
    "Так бывает после перезагрузки удаленного компьютера. Откройте его один раз в терминале на этом компьютере: команда спросит пароль хранилища, он уходит только на удаленный компьютер.",
  absent: "На удаленном компьютере еще нет хранилища ключей, поэтому инструменты не могут сохранить вход.",
  absentWhy: "Выполните это один раз в терминале на этом компьютере: команда создаст хранилище с вашим паролем.",
  copy: "Скопировать команду",
  checkAgain: "Проверить снова",
  checking: "Проверка…",
  files: (value) =>
    `Удаленный компьютер сохраняет входы в файлы (там задано WIRECAT_CREDENTIAL_STORAGE=${value}), где их могут прочитать агенты на нем. Уберите эту настройку на удаленном компьютере, чтобы входы хранились в его хранилище ключей.`,
  timersFiles:
    "Синхронизация по расписанию на удаленном компьютере не будет хранить входы в хранилище ключей: его таймеры не получают WIRECAT_CREDENTIAL_STORAGE=keyring. Новые расписания там выключены, пока это не исправлено.",
  timersFilesWhy:
    "Выполните это один раз в терминале на этом компьютере. Команда передаст настройку таймерам удаленного компьютера сейчас и после каждой перезагрузки.",
  nolinger:
    "Таймеры удаленного компьютера останавливаются, когда к нему никто не подключен, поэтому новые расписания там выключены.",
  nolingerWhy:
    "Выполните это один раз в терминале на этом компьютере. Команда спросит ваш пароль на удаленном компьютере, потому что меняет там системную настройку.",
  notimers:
    "WireCat не может спросить systemd удаленного компьютера о таймерах, поэтому новые расписания там выключены.",
  statusHeading: "Удаленный компьютер",
  refresh: "Обновить",
  temperature: "Температура процессора",
  memory: "Память",
  disk: "Диск",
  uptime: "Работает",
  wifi: "Wi-Fi",
  tailscale: "Tailscale",
  keyring: "Хранилище ключей",
  upgrades: "Обновления системы",
  unknown: "неизвестно",
  freeOf: (free, total) => `свободно ${free} из ${total}`,
  upFor: (s) => upFor(s, "д", "ч", "мин"),
  noWifi: "не подключен",
  tsUp: "подключен",
  tsDown: "выключен",
  keyOpen: "открыто",
  keyLocked: "закрыто: откройте его командой выше",
  waiting: (n) => (n === 0 ? "нет" : `пакетов ждут: ${n}`),
  upgradesWhy:
    "Обновления на момент последнего обновления списка пакетов на удаленном компьютере. Удаленный компьютер ставит их сам.",
  healthFailed: "WireCat не смог прочитать состояние удаленного компьютера.",
  healthOld: "WireCat на удаленном компьютере слишком старый, чтобы сообщить о его состоянии. Обновите там WireCat.",
  wifiHeading: "Сети Wi-Fi рядом с удаленным компьютером",
  needsPackage:
    "Удаленный компьютер пока не дает WireCat менять Wi-Fi: по SSH его NetworkManager спрашивает пароль, который некому ввести. Пакет настройки, который это разрешит, появится позже.",
  noNetworks: "Удаленный компьютер не видит ни одной сети Wi-Fi.",
  secured: "нужен пароль",
  connected: "подключен",
  join: "Подключить",
  joinNetwork: (ssid) => `Подключить к ${ssid}`,
  joining: "Подключение…",
  password: (ssid) => `Пароль от ${ssid}`,
  showPassword: "Показать пароль",
  hidePassword: "Скрыть пароль",
  switchWarn: (host, ssid) =>
    `Когда удаленный компьютер перейдет на ${ssid}, он может уйти из сети, через которую его видит этот компьютер, и WireCat может потерять связь с ${host}.`,
  switchTailscale:
    "На удаленном компьютере включен Tailscale, так что после смены сети он останется доступен через Tailscale.",
  switchNoTailscale:
    "На удаленном компьютере не включен Tailscale: если новая сеть другая, удаленный компьютер может стать недоступен, пока вы сами не окажетесь в ней. Сначала настройте Tailscale на удаленном компьютере.",
  joined: (ssid) => `Удаленный компьютер теперь в сети ${ssid}.`,
  joinLost: (ssid) =>
    `Связь с удаленным компьютером оборвалась, пока он подключался к ${ssid}. Это ожидаемо, если сеть сменилась. Подключитесь к нему через Tailscale или из сети ${ssid} и нажмите «Обновить».`,
}

const es: typeof en = {
  computer: "Ordenador",
  here: "Este ordenador",
  guide: "Cómo configurarlo",
  onBox: (host, version) =>
    version
      ? `Las instalaciones, los inicios de sesión y las sincronizaciones de esta página se hacen ahora en ${host}, con WireCat ${version}.`
      : `Las instalaciones, los inicios de sesión y las sincronizaciones de esta página se hacen ahora en ${host}.`,
  connecting: (host) => `Conectando con ${host}…`,
  unreachable: "WireCat no puede conectar con el ordenador remoto.",
  locked: "El llavero del ordenador remoto está bloqueado, así que sus herramientas no pueden leer sus sesiones.",
  lockedWhy:
    "Es normal después de reiniciar el ordenador remoto. Desbloquéalo una vez en un terminal de este ordenador: pide la contraseña del llavero, que va solo al ordenador remoto.",
  absent: "El ordenador remoto aún no tiene llavero, así que sus herramientas no pueden guardar una sesión.",
  absentWhy: "Ejecuta esto una vez en un terminal de este ordenador: crea el llavero con la contraseña que elijas.",
  copy: "Copiar el comando",
  checkAgain: "Comprobar de nuevo",
  checking: "Comprobando…",
  files: (value) =>
    `El ordenador remoto guarda las sesiones en archivos (allí está WIRECAT_CREDENTIAL_STORAGE=${value}), donde los agentes de ese ordenador pueden leerlas. Quita ese ajuste en el ordenador remoto para guardarlas en su llavero.`,
  timersFiles:
    "Las sincronizaciones programadas del ordenador remoto no guardarían las sesiones en su llavero: sus temporizadores no reciben WIRECAT_CREDENTIAL_STORAGE=keyring. Los horarios nuevos allí están desactivados hasta que lo reciban.",
  timersFilesWhy:
    "Ejecuta esto una vez en un terminal de este ordenador. Da el ajuste a los temporizadores del ordenador remoto ahora y después de cada reinicio.",
  nolinger:
    "Los temporizadores del ordenador remoto se detienen cuando nadie está conectado, así que los horarios nuevos allí están desactivados.",
  nolingerWhy:
    "Ejecuta esto una vez en un terminal de este ordenador. Pide tu contraseña del ordenador remoto, porque cambia un ajuste del sistema allí.",
  notimers:
    "WireCat no puede preguntar al systemd del ordenador remoto por sus temporizadores, así que los horarios nuevos allí están desactivados.",
  statusHeading: "Ordenador remoto",
  refresh: "Actualizar",
  temperature: "Temperatura de la CPU",
  memory: "Memoria",
  disk: "Disco",
  uptime: "Encendido desde hace",
  wifi: "Wi-Fi",
  tailscale: "Tailscale",
  keyring: "Llavero",
  upgrades: "Actualizaciones del sistema",
  unknown: "desconocido",
  freeOf: (free, total) => `${free} libres de ${total}`,
  upFor: (s) => upFor(s, "d", "h", "min"),
  noWifi: "sin conexión",
  tsUp: "conectado",
  tsDown: "apagado",
  keyOpen: "desbloqueado",
  keyLocked: "bloqueado: desbloquéalo con el comando de arriba",
  waiting: (n) => (n === 0 ? "ninguna pendiente" : n === 1 ? "1 paquete pendiente" : `${n} paquetes pendientes`),
  upgradesWhy:
    "Actualizaciones según la última lista de paquetes del ordenador remoto. El ordenador remoto las instala solo.",
  healthFailed: "WireCat no pudo leer el estado del ordenador remoto.",
  healthOld: "WireCat en el ordenador remoto es demasiado antiguo para informar de su estado. Actualiza WireCat allí.",
  wifiHeading: "Redes Wi-Fi cerca del ordenador remoto",
  needsPackage:
    "El ordenador remoto aún no deja que WireCat cambie su Wi-Fi: por SSH, su NetworkManager pide una contraseña que nadie puede escribir. Un paquete de configuración que lo permita llegará más adelante.",
  noNetworks: "El ordenador remoto no ve ninguna red Wi-Fi.",
  secured: "necesita contraseña",
  connected: "conectado",
  join: "Unirse",
  joinNetwork: (ssid) => `Unirse a ${ssid}`,
  joining: "Uniéndose…",
  password: (ssid) => `Contraseña de ${ssid}`,
  showPassword: "Mostrar la contraseña",
  hidePassword: "Ocultar la contraseña",
  switchWarn: (host, ssid) =>
    `Cuando el ordenador remoto pase a ${ssid}, puede salir de la red por la que este ordenador lo alcanza, y WireCat puede perder la conexión con ${host}.`,
  switchTailscale:
    "Tailscale está activo allí, así que podrás seguir llegando al ordenador remoto por Tailscale tras el cambio.",
  switchNoTailscale:
    "Tailscale no está activo allí: si la red nueva es otra, quizá no alcances el ordenador remoto hasta estar tú también en ella. Configura Tailscale en el ordenador remoto primero.",
  joined: (ssid) => `El ordenador remoto ya está en ${ssid}.`,
  joinLost: (ssid) =>
    `La conexión con el ordenador remoto se cortó mientras se unía a ${ssid}. Es lo esperado si cambió de red. Llega a él por Tailscale o desde ${ssid} y pulsa Actualizar.`,
}

export type BoxMessages = typeof en

export const boxMessages: Messages<BoxMessages> = { en, ru, es }
