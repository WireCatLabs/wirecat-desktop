import type { Messages } from "@/i18n"

/** wcat's refusals the page words, each with what to do. */
export const SPEECH_REASONS = [
  "ai.owner-only",
  "model.address-refused",
  "ai.setting-invalid",
  "local-only.refused",
  "keyring.unreachable",
] as const
export type SpeechReason = (typeof SPEECH_REASONS)[number]

const en = {
  heading: "Transcription",
  intro:
    "How every WireCat tool turns call and meeting recordings into text: Beeline, Asterisk, Zoom and the others. One setting for all of them; a profile that sets its own transcription keeps it.",
  engine: "Where recordings are transcribed",
  engines: { local: "On this computer", openai: "A speech service" },
  localLine: "Recordings stay on this computer. The tools transcribe with a speech model they download once.",
  serviceLine: "Recordings go to a speech service that works like OpenAI's: OpenAI itself, or one you run or pay for.",
  staysNow: "Now: audio stays on this computer.",
  leavesNow: (host: string) => `Now: audio leaves this computer for ${host}.`,
  defaultNote: "Nothing chosen yet, so the tools use this computer.",
  baseUrl: "Service address",
  baseUrlHelp: (from: string) =>
    `Usually ends in /v1. Leave empty to use ${from}. https, or http only for a service on this computer.`,
  fromAiModel: "the shared AI model's address",
  fromOpenai: "OpenAI's address",
  addressFrom: {
    speech: "the address set here",
    "ai-model": "the shared AI model's address",
    openai: "OpenAI's address",
  },
  usesAddress: (url: string, from: string) => `Sends to ${url}, ${from}.`,
  model: "Speech model",
  modelHelp: "Leave empty for gpt-transcribe.",
  save: "Save",
  saved: "Saved.",
  clear: "Back to the default",
  clearHelp: "Forget this choice: the tools transcribe on this computer, as before anything was chosen.",
  keyHeading: (host: string) => `Key for ${host}`,
  keyStored: (source: string) => `A key is stored (${source}).`,
  keySources: {
    keyring: "in the system keyring",
    file: "in a file only you can read",
    environment: "in the environment",
  },
  keyMissing: "No key is stored. Most services need one.",
  keyUnknown:
    "The system keyring did not answer, so WireCat cannot tell whether a key is kept there. You can still save a key or remove one.",
  key: "API key",
  keyHelp:
    "Goes to wcat once, into the system keyring, or into a file only you can read when there is no keyring. WireCat never shows it again.",
  showKey: "Show the key",
  hideKey: "Hide the key",
  saveKey: "Save the key",
  removeKey: "Remove the key",
  enterKey: "Paste the key first.",
  keySaved: "The key is saved.",
  stillFound:
    "The stored key is removed, but wcat still finds one: it comes from the environment (an API key variable).",
  removedFrom: (places: string) => `The key is removed from ${places}.`,
  removedPlaces: { keyring: "the system keyring", file: "the file only you can read" },
  and: " and ",
  removed: "The key is removed.",
  removedNothing: "No stored key was found, so nothing was removed.",
  keyringMayRemain:
    "The system keyring did not answer, so a copy kept there may remain. Remove the key again when the keyring is open.",
  reasons: {
    "ai.owner-only":
      "Only you can change this, and WireCat was started from an AI agent's terminal. Open WireCat from the app menu and change it there.",
    "model.address-refused":
      "wcat does not take this address. Use https, or http only for a service on this computer, with no user name, key or query in it.",
    "ai.setting-invalid":
      "The saved transcription setting is broken, so the tools cannot use it. Go back to the default, then choose again.",
    "local-only.refused":
      "“Only this computer” is on, so recordings may not go to a service elsewhere. Choose this computer, or turn “Only this computer” off below.",
    "keyring.unreachable":
      "The system keyring did not answer, so the key was not changed. Unlock the keyring (log out and back in if it stays locked), then try again.",
  } satisfies Record<SpeechReason, string>,
  refused: "wcat refused it. Check the key and the address, then try again.",
  saveFailed: "Could not change it.",
  readFailed: "Could not read the transcription setting.",
  looking: "Looking at the transcription setting…",
}

const ru: typeof en = {
  heading: "Расшифровка",
  intro:
    "Как все инструменты WireCat превращают записи звонков и встреч в текст: Билайн, Asterisk, Zoom и остальные. Одна настройка для всех; профиль со своей настройкой расшифровки оставляет свою.",
  engine: "Где расшифровывать записи",
  engines: { local: "На этом компьютере", openai: "Сервис распознавания" },
  localLine: "Записи остаются на этом компьютере. Инструменты расшифровывают моделью, которую скачивают один раз.",
  serviceLine:
    "Записи уходят в сервис распознавания, который работает как OpenAI: сам OpenAI или сервис, который вы запустили или оплатили.",
  staysNow: "Сейчас: звук остается на этом компьютере.",
  leavesNow: (host: string) => `Сейчас: звук уходит с этого компьютера на ${host}.`,
  defaultNote: "Пока ничего не выбрано, поэтому инструменты расшифровывают на этом компьютере.",
  baseUrl: "Адрес сервиса",
  baseUrlHelp: (from: string) =>
    `Обычно кончается на /v1. Оставьте пустым, и будет ${from}. https, или http только для сервиса на этом компьютере.`,
  fromAiModel: "адрес общей AI-модели",
  fromOpenai: "адрес OpenAI",
  addressFrom: { speech: "адрес, заданный здесь", "ai-model": "адрес общей AI-модели", openai: "адрес OpenAI" },
  usesAddress: (url: string, from: string) => `Отправляет на ${url}: ${from}.`,
  model: "Модель распознавания",
  modelHelp: "Оставьте пустым, и будет gpt-transcribe.",
  save: "Сохранить",
  saved: "Сохранено.",
  clear: "Вернуть как было",
  clearHelp: "Забыть выбор: инструменты расшифровывают на этом компьютере, как до любого выбора.",
  keyHeading: (host: string) => `Ключ для ${host}`,
  keyStored: (source: string) => `Ключ сохранен (${source}).`,
  keySources: {
    keyring: "в системном хранилище ключей",
    file: "в файле, который читаете только вы",
    environment: "в переменной окружения",
  },
  keyMissing: "Ключ не сохранен. Большинству сервисов он нужен.",
  keyUnknown:
    "Системное хранилище ключей не ответило, поэтому WireCat не знает, есть ли там ключ. Сохранить или удалить ключ все равно можно.",
  key: "API-ключ",
  keyHelp:
    "Уходит в wcat один раз, в системное хранилище ключей, а если его нет, в файл, который читаете только вы. WireCat больше его не показывает.",
  showKey: "Показать ключ",
  hideKey: "Скрыть ключ",
  saveKey: "Сохранить ключ",
  removeKey: "Удалить ключ",
  enterKey: "Сначала вставьте ключ.",
  keySaved: "Ключ сохранен.",
  stillFound:
    "Сохраненный ключ удален, но wcat все еще находит ключ: он приходит из переменной окружения (переменной с API-ключом).",
  removedFrom: (places: string) => `Ключ удален: ${places}.`,
  removedPlaces: { keyring: "из системного хранилища ключей", file: "из файла, который читаете только вы" },
  and: " и ",
  removed: "Ключ удален.",
  removedNothing: "Сохраненный ключ не найден, удалять было нечего.",
  keyringMayRemain:
    "Системное хранилище ключей не ответило, поэтому копия ключа там может остаться. Удалите ключ еще раз, когда хранилище будет доступно.",
  reasons: {
    "ai.owner-only":
      "Менять это можете только вы, а WireCat запущен из терминала AI-агента. Откройте WireCat из меню приложений и поменяйте там.",
    "model.address-refused":
      "wcat не принимает этот адрес. Нужен https, или http только для сервиса на этом компьютере, без имени пользователя, ключа и параметров.",
    "ai.setting-invalid":
      "Сохраненная настройка расшифровки сломана, и инструменты не могут ей пользоваться. Верните как было и выберите заново.",
    "local-only.refused":
      "Включено «Только этот компьютер», поэтому записи нельзя отправлять в сервис в другом месте. Выберите этот компьютер или выключите «Только этот компьютер» ниже.",
    "keyring.unreachable":
      "Системное хранилище ключей не ответило, ключ не изменен. Разблокируйте хранилище (если не выходит, выйдите из системы и войдите снова) и попробуйте еще раз.",
  },
  refused: "wcat отказал. Проверьте ключ и адрес и попробуйте еще раз.",
  saveFailed: "Не удалось изменить.",
  readFailed: "Не удалось прочитать настройку расшифровки.",
  looking: "Смотрю настройку расшифровки…",
}

const es: typeof en = {
  heading: "Transcripción",
  intro:
    "Cómo cada herramienta de WireCat convierte en texto las grabaciones de llamadas y reuniones: Beeline, Asterisk, Zoom y las demás. Un ajuste para todas; un perfil con su propia transcripción la conserva.",
  engine: "Dónde se transcriben las grabaciones",
  engines: { local: "En este equipo", openai: "Un servicio de voz" },
  localLine:
    "Las grabaciones se quedan en este equipo. Las herramientas transcriben con un modelo que descargan una vez.",
  serviceLine:
    "Las grabaciones van a un servicio de voz que funciona como el de OpenAI: OpenAI mismo, o uno que ejecutas o pagas.",
  staysNow: "Ahora: el audio se queda en este equipo.",
  leavesNow: (host: string) => `Ahora: el audio sale de este equipo hacia ${host}.`,
  defaultNote: "Aún no hay nada elegido, así que las herramientas usan este equipo.",
  baseUrl: "Dirección del servicio",
  baseUrlHelp: (from: string) =>
    `Suele terminar en /v1. Déjala vacía para usar ${from}. https, o http solo para un servicio en este equipo.`,
  fromAiModel: "la dirección del modelo de IA compartido",
  fromOpenai: "la dirección de OpenAI",
  addressFrom: {
    speech: "la dirección puesta aquí",
    "ai-model": "la dirección del modelo de IA compartido",
    openai: "la dirección de OpenAI",
  },
  usesAddress: (url: string, from: string) => `Envía a ${url}, ${from}.`,
  model: "Modelo de voz",
  modelHelp: "Déjalo vacío para gpt-transcribe.",
  save: "Guardar",
  saved: "Guardado.",
  clear: "Volver a lo predeterminado",
  clearHelp: "Olvidar la elección: las herramientas transcriben en este equipo, como antes de elegir nada.",
  keyHeading: (host: string) => `Clave para ${host}`,
  keyStored: (source: string) => `Hay una clave guardada (${source}).`,
  keySources: {
    keyring: "en el llavero del sistema",
    file: "en un archivo que solo tú puedes leer",
    environment: "en el entorno",
  },
  keyMissing: "No hay clave guardada. La mayoría de los servicios necesitan una.",
  keyUnknown:
    "El llavero del sistema no respondió, así que WireCat no sabe si hay una clave allí. Aun así puedes guardar una clave o quitarla.",
  key: "Clave de API",
  keyHelp:
    "Va a wcat una sola vez, al llavero del sistema, o a un archivo que solo tú puedes leer si no hay llavero. WireCat no la vuelve a mostrar.",
  showKey: "Mostrar la clave",
  hideKey: "Ocultar la clave",
  saveKey: "Guardar la clave",
  removeKey: "Quitar la clave",
  enterKey: "Pega la clave primero.",
  keySaved: "La clave está guardada.",
  stillFound:
    "La clave guardada se quitó, pero wcat aún encuentra una: viene del entorno (una variable con la clave de API).",
  removedFrom: (places: string) => `La clave se quitó de ${places}.`,
  removedPlaces: { keyring: "el llavero del sistema", file: "el archivo que solo tú puedes leer" },
  and: " y ",
  removed: "La clave se quitó.",
  removedNothing: "No se encontró ninguna clave guardada, así que no se quitó nada.",
  keyringMayRemain:
    "El llavero del sistema no respondió, así que puede quedar una copia allí. Quita la clave de nuevo cuando el llavero esté disponible.",
  reasons: {
    "ai.owner-only":
      "Solo tú puedes cambiar esto, y WireCat se abrió desde la terminal de un agente de IA. Abre WireCat desde el menú de aplicaciones y cámbialo allí.",
    "model.address-refused":
      "wcat no acepta esta dirección. Usa https, o http solo para un servicio en este equipo, sin usuario, clave ni parámetros.",
    "ai.setting-invalid":
      "El ajuste de transcripción guardado está roto y las herramientas no pueden usarlo. Vuelve a lo predeterminado y elige de nuevo.",
    "local-only.refused":
      "«Solo este ordenador» está activado, así que las grabaciones no pueden ir a un servicio externo. Elige este equipo o desactiva «Solo este ordenador» abajo.",
    "keyring.unreachable":
      "El llavero del sistema no respondió, la clave no cambió. Desbloquea el llavero (cierra la sesión y vuelve a entrar si sigue bloqueado) e inténtalo de nuevo.",
  },
  refused: "wcat lo rechazó. Revisa la clave y la dirección e inténtalo de nuevo.",
  saveFailed: "No se pudo cambiar.",
  readFailed: "No se pudo leer el ajuste de transcripción.",
  looking: "Mirando el ajuste de transcripción…",
}

export const speechMessages: Messages<typeof en> = { en, ru, es }
