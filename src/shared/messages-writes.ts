import type { Messages } from "@/i18n"

const en = {
  heading: "Allow changes",
  toolSwitch: (tool: string) => `Allow changes in ${tool}`,
  toolOn: (tool: string) =>
    `Your agent can send, change and delete with ${tool}, as far as each permission and the sign-in allow.`,
  toolOff: (tool: string) => `${tool} only reads. Your agent cannot change anything through it.`,
  overridden: "Changes are off for every WireCat tool in Settings. That switch wins over this one.",
  openSettings: "Open Settings",
  ceilingTool: (tool: string) =>
    `Allow changes is off for ${tool}, so nothing below goes above read only. Turn it on above to use these levels.`,
  ceilingEvery: "Changes are off for every WireCat tool in Settings, so nothing below goes above read only.",
  locked: (from: string) => `Set by ${from} when this tool starts, so it cannot be changed here.`,
  everyHeading: "Changes in every tool",
  everyIntro:
    "One switch for every WireCat tool. Off, no tool sends, changes or deletes anything, whatever its own switch says. Only you can turn it on, here or at a terminal.",
  everySwitch: "Allow changes in every tool",
  everyOn: "On. Each tool follows its own switch and permissions.",
  everyOff: "Off. Every tool only reads.",
  everyNone: "No installed tool has this switch yet. Update your tools to use it.",
  setFailed: "Could not change it.",
  ownerOnly:
    "Only you can turn changes on. If WireCat was started from an AI agent's terminal, open it from the app menu and try again.",
  readFailed: "Could not read whether changes are allowed.",
  looking: "Looking at whether changes are allowed…",
}

const ru: typeof en = {
  heading: "Разрешить изменения",
  toolSwitch: (tool) => `Разрешить изменения в ${tool}`,
  toolOn: (tool) =>
    `Агент может отправлять, менять и удалять через ${tool} в пределах каждого разрешения и прав входа.`,
  toolOff: (tool) => `${tool} только читает. Агент ничего не может изменить через этот инструмент.`,
  overridden: "В настройках изменения выключены для всех инструментов WireCat. Тот переключатель главнее этого.",
  openSettings: "Открыть настройки",
  ceilingTool: (tool) =>
    `Изменения в ${tool} выключены, поэтому уровни ниже не поднимаются выше «только чтение». Включите их выше, чтобы уровни заработали.`,
  ceilingEvery:
    "В настройках изменения выключены для всех инструментов WireCat, поэтому уровни ниже не поднимаются выше «только чтение».",
  locked: (from) => `Задано через ${from} при запуске инструмента, поэтому здесь не меняется.`,
  everyHeading: "Изменения во всех инструментах",
  everyIntro:
    "Один переключатель для всех инструментов WireCat. Когда он выключен, ни один инструмент ничего не отправляет, не меняет и не удаляет, что бы ни говорил его собственный переключатель. Включить его можете только вы, здесь или в терминале.",
  everySwitch: "Разрешить изменения во всех инструментах",
  everyOn: "Включено. Каждый инструмент следует своему переключателю и разрешениям.",
  everyOff: "Выключено. Все инструменты только читают.",
  everyNone: "Ни у одного установленного инструмента пока нет этого переключателя. Обновите инструменты.",
  setFailed: "Не удалось переключить.",
  ownerOnly:
    "Включить изменения можете только вы. Если WireCat запущен из терминала ИИ-агента, откройте его из меню приложений и попробуйте снова.",
  readFailed: "Не удалось прочитать, разрешены ли изменения.",
  looking: "Смотрим, разрешены ли изменения…",
}

const es: typeof en = {
  heading: "Permitir cambios",
  toolSwitch: (tool) => `Permitir cambios en ${tool}`,
  toolOn: (tool) =>
    `Tu agente puede enviar, cambiar y borrar con ${tool}, hasta donde lo permitan cada permiso y el inicio de sesión.`,
  toolOff: (tool) => `${tool} solo lee. Tu agente no puede cambiar nada a través de esta herramienta.`,
  overridden:
    "En Ajustes los cambios están desactivados para todas las herramientas de WireCat. Ese interruptor manda sobre este.",
  openSettings: "Abrir Ajustes",
  ceilingTool: (tool) =>
    `Los cambios están desactivados en ${tool}, así que nada de lo de abajo pasa de solo lectura. Actívalos arriba para usar estos niveles.`,
  ceilingEvery:
    "En Ajustes los cambios están desactivados para todas las herramientas de WireCat, así que nada de lo de abajo pasa de solo lectura.",
  locked: (from) => `Lo fija ${from} al iniciar la herramienta, así que aquí no se puede cambiar.`,
  everyHeading: "Cambios en todas las herramientas",
  everyIntro:
    "Un interruptor para todas las herramientas de WireCat. Desactivado, ninguna herramienta envía, cambia ni borra nada, diga lo que diga su propio interruptor. Solo tú puedes activarlo, aquí o en una terminal.",
  everySwitch: "Permitir cambios en todas las herramientas",
  everyOn: "Activado. Cada herramienta sigue su propio interruptor y sus permisos.",
  everyOff: "Desactivado. Todas las herramientas solo leen.",
  everyNone: "Ninguna herramienta instalada tiene todavía este interruptor. Actualiza tus herramientas para usarlo.",
  setFailed: "No se pudo cambiar.",
  ownerOnly:
    "Solo tú puedes activar los cambios. Si WireCat se abrió desde la terminal de un agente de IA, ábrelo desde el menú de aplicaciones y vuelve a intentarlo.",
  readFailed: "No se pudo leer si los cambios están permitidos.",
  looking: "Mirando si los cambios están permitidos…",
}

export const writesMessages: Messages<typeof en> = { en, ru, es }
