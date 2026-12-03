import { type Messages, plural } from "@/i18n"

type Phase = "waiting" | "check" | "resolve" | "fetch" | "setup" | "quiet" | "verify" | "path" | "skills" | "done"

const en = {
  label: "Install progress",
  elapsed: "Time so far",
  looking: (n: number) => (n ? `Looking up packages: ${n} so far` : "Looking up packages"),
  of: (done: number, total: number) =>
    `Downloading ${done} of ${plural("en", total, { one: "# package", other: "# packages" })}`,
  unpacking: (n: number) => `Unpacking packages: ${n} so far`,
  setup: "Setting up on this computer",
  quiet: "Installing",
  waiting: "Waiting for its turn",
  checking: "Checking the package",
  verifying: "Checking that it starts",
  pathing: "Adding it to your PATH",
  skills: "Updating its skills",
  installed: "Installed",
  percent: (n: number) => `${n}%`,
  labelFor: (name: string) => `Installing ${name}`,
  still: (name: string, pct: string, more: number) =>
    `Still installing: ${name} ${pct}${more ? `, ${plural("en", more, { one: "# more waits", other: "# more wait" })}` : ""}`,
  /** What is happening, in one sentence, under the bar. */
  updating: (name: string) => `Updating ${name}`,
  installing: (name: string) => `Installing ${name}`,
  batch: "Progress of all installs and updates",
  /** The place in a run of several: `2 of 7`. */
  place: (n: number, total: number) => `${n} of ${total}`,
  left: {
    almost: "Almost done",
    underMinute: "Less than a minute left",
    minutes: (n: number) => plural("en", n, { one: "About a minute left", other: "About # minutes left" }),
  },
  now: {
    waiting: "One install runs at a time, so this one starts when the one before it ends.",
    check: "Looking up the newest version and checking where npm may install it.",
    resolve: "npm is checking what the tool needs.",
    fetch: "npm is fetching the tool and everything it needs.",
    setup: "Everything is downloaded. npm is putting the tool in place and reports nothing until it is done.",
    quiet: "The package manager reports nothing until it finishes.",
    verify: "The tool is in place. WireCat runs it once to check that it starts.",
    path: "The tool is in place. WireCat adds its folder to your PATH, so terminals and AI apps find it.",
    skills: "It runs. WireCat updates the copies of its skill your agents read.",
    done: "Installed and checked: it starts.",
  } as Record<Phase, string>,
}

export type ProgressText = typeof en

const ru: ProgressText = {
  label: "Ход установки",
  elapsed: "Прошло",
  looking: (n) => (n ? `Ищем пакеты: найдено ${n}` : "Ищем пакеты"),
  // "из 21 пакета", but "из 5 пакетов" and "из 60 пакетов".
  of: (done, total) =>
    `Скачиваем ${done} ${plural("ru", total, { one: "из # пакета", few: "из # пакетов", other: "из # пакетов" })}`,
  unpacking: (n) => `Распаковываем пакеты: ${n}`,
  setup: "Устанавливаем на этот компьютер",
  quiet: "Устанавливаем",
  waiting: "Ждет своей очереди",
  checking: "Проверяем пакет",
  verifying: "Проверяем, что запускается",
  pathing: "Добавляем в PATH",
  skills: "Обновляем его навыки",
  installed: "Установлен",
  percent: (n) => `${n}%`,
  labelFor: (name) => `Установка ${name}`,
  still: (name, pct, more) => `Еще устанавливается: ${name} ${pct}${more ? `, в очереди ${more}` : ""}`,
  updating: (name) => `Обновляется ${name}`,
  installing: (name) => `Устанавливается ${name}`,
  batch: "Ход всех установок и обновлений",
  place: (n: number, total: number) => `${n} из ${total}`,
  left: {
    almost: "Почти готово",
    underMinute: "Осталось меньше минуты",
    minutes: (n: number) =>
      plural("ru", n, {
        one: "Осталось около # минуты",
        few: "Осталось около # минут",
        other: "Осталось около # минут",
      }),
  },
  now: {
    waiting: "Установки идут по одной, поэтому эта начнется, когда закончится предыдущая.",
    check: "Узнаем последнюю версию и проверяем, куда npm может ее установить.",
    resolve: "npm выясняет, что нужно инструменту.",
    fetch: "npm получает инструмент и все, что ему нужно.",
    setup: "Все скачано. npm устанавливает инструмент и ничего не сообщает, пока не закончит.",
    quiet: "Менеджер пакетов ничего не сообщает, пока не закончит.",
    verify: "Инструмент на месте. WireCat запускает его один раз, чтобы проверить.",
    path: "Инструмент на месте. WireCat добавляет его папку в PATH, чтобы его находили терминалы и ИИ-приложения.",
    skills: "Запускается. WireCat обновляет копии его навыка, которые читают ваши агенты.",
    done: "Установлен и проверен: запускается.",
  },
}

const es: ProgressText = {
  label: "Progreso de la instalación",
  elapsed: "Tiempo transcurrido",
  looking: (n) => (n ? `Buscando paquetes: ${n} hasta ahora` : "Buscando paquetes"),
  of: (done, total) => `Descargando ${done} de ${plural("es", total, { one: "# paquete", other: "# paquetes" })}`,
  unpacking: (n) => `Descomprimiendo paquetes: ${n} hasta ahora`,
  setup: "Instalando en este equipo",
  quiet: "Instalando",
  waiting: "Esperando su turno",
  checking: "Comprobando el paquete",
  verifying: "Comprobando que arranca",
  pathing: "Añadiéndola a tu PATH",
  skills: "Actualizando sus habilidades",
  installed: "Instalada",
  percent: (n) => `${n} %`,
  labelFor: (name) => `Instalando ${name}`,
  still: (name, pct, more) => `Aún se instala: ${name} ${pct}${more ? `, ${more} más en espera` : ""}`,
  updating: (name) => `Actualizando ${name}`,
  installing: (name) => `Instalando ${name}`,
  batch: "Progreso de todas las instalaciones y actualizaciones",
  place: (n: number, total: number) => `${n} de ${total}`,
  left: {
    almost: "Casi listo",
    underMinute: "Queda menos de un minuto",
    minutes: (n: number) => plural("es", n, { one: "Queda un minuto", other: "Quedan unos # minutos" }),
  },
  now: {
    waiting: "Las instalaciones van de una en una, así que esta empieza cuando termine la anterior.",
    check: "Buscando la versión más reciente y comprobando dónde puede instalarla npm.",
    resolve: "npm está comprobando qué necesita la herramienta.",
    fetch: "npm está obteniendo la herramienta y todo lo que necesita.",
    setup: "Ya está todo descargado. npm está instalando la herramienta y no informa de nada hasta terminar.",
    quiet: "El gestor de paquetes no informa de nada hasta que termina.",
    verify: "La herramienta ya está en su sitio. WireCat la ejecuta una vez para comprobar que arranca.",
    path: "La herramienta ya está en su sitio. WireCat añade su carpeta a tu PATH para que la encuentren las terminales y las apps de IA.",
    skills: "Ya arranca. WireCat actualiza las copias de su habilidad que leen tus agentes.",
    done: "Instalada y comprobada: arranca.",
  },
}

export const progressMessages: Messages<ProgressText> = { en, ru, es }
