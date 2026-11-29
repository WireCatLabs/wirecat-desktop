import { type Messages, plural } from "@/i18n"

const en = {
  title: "Install the base set",
  text: "wcat links the people, tasks and memories from all your tools. Files makes your notes and documents searchable. Both are checked: untick one if you do not want it.",
  list: "Base tools to install",
  install: (n: number) => plural("en", n, { one: "Install # tool", other: "Install # tools" }),
  replace: (program: string) => `replaces ${program}`,
  notNow: "Not now",
}

const ru: typeof en = {
  title: "Установите базовый набор",
  text: "wcat связывает людей, задачи и воспоминания из всех ваших инструментов. Files делает заметки и документы доступными для поиска. Оба отмечены: снимите отметку, если инструмент не нужен.",
  list: "Базовые инструменты для установки",
  install: (n) =>
    plural("ru", n, {
      one: "Установить # инструмент",
      few: "Установить # инструмента",
      many: "Установить # инструментов",
      other: "Установить # инструмента",
    }),
  replace: (program) => `заменит ${program}`,
  notNow: "Не сейчас",
}

const es: typeof en = {
  title: "Instala el conjunto básico",
  text: "wcat une las personas, tareas y recuerdos de todas tus herramientas. Files permite buscar en tus notas y documentos. Las dos están marcadas: desmarca una si no la quieres.",
  list: "Herramientas básicas para instalar",
  install: (n) => plural("es", n, { one: "Instalar # herramienta", other: "Instalar # herramientas" }),
  replace: (program) => `sustituye a ${program}`,
  notNow: "Ahora no",
}

export const baseMessages: Messages<typeof en> = { en, ru, es }
