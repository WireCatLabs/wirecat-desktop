import type { Messages } from "@/i18n"
import type { ExportKind } from "./export-store"

const en = {
  title: "Load an export",
  intro:
    "A copy of your data that another app gave you: a LinkedIn archive, Google Contacts, a calendar (.ics), a " +
    "WhatsApp chat or a folder of tables. wcat reads it on this computer and tells what it is from its files. You " +
    "see what it would add before anything is written.",
  chooseFile: "Choose file",
  chooseFolder: "Choose folder",
  noPath: "Nothing chosen",
  pathNeeded: "Choose the export first: a file or a folder.",
  account: "Account",
  accountExample: "import:linkedin",
  accountHelp:
    "The account these records go into: import: and a name you choose. Loading the same export into the same " +
    "account again adds no copies.",
  accountInvalid: "import: and one word, such as import:linkedin",
  accountNeeded: "Type the account first: import: and a name, such as import:linkedin.",
  suggest: (name: string) => `Use import:${name}`,
  check: "Check",
  import: "Import",
  checking: "Checking the export…",
  importing: "Importing…",
  checkFirst: "Check the export first. Nothing is written until you import.",
  readAs: (what: string) => `wcat reads this as ${what}.`,
  kinds: {
    linkedin: "a LinkedIn archive",
    "google-contacts": "a Google Contacts CSV",
    vcard: "a vCard address book",
    ics: "an .ics calendar",
    whatsapp: "a WhatsApp chat",
  } satisfies Record<ExportKind, string>,
  telegram:
    "This looks like a Telegram Desktop export. It belongs to your Telegram account, so tg loads it into that " +
    "account's own history. In a terminal, put your profile's name in place of <profile>:",
  telegramNoRun: "A Telegram export is loaded by tg, with the line above. Choose another file to check it here.",
  dateOrder: "wcat cannot tell from this chat whether its dates start with the day or the month. Which is it?",
  dayFirst: "Day first (31/12/26)",
  monthFirst: "Month first (12/31/26)",
  me: "Your name as the chat writes it",
  meHelp: "Without it, your own messages are read as received. Check again after you type it.",
  region: "Country for phone numbers",
  regionHelp:
    "Some phone numbers have no country code, so they are kept but not matched to people. Type the country as two " +
    "letters, such as es or gb, and check again.",
  regionInvalid: "Two letters, such as es or gb",
  notices: "What wcat skipped or read in its own way",
  timeZone: (zone: string) => `Times read in ${zone}.`,
  card: (n: number) => `card ${n}`,
  failed: (why: string) => `wcat could not load this export: ${why}`,
}

const ru: typeof en = {
  title: "Загрузить выгрузку",
  intro:
    "Копия ваших данных, которую выдало другое приложение: архив LinkedIn, Google Контакты, календарь (.ics), чат " +
    "WhatsApp или папка таблиц. wcat читает её на этом компьютере и сам понимает по файлам, что это. Вы увидите, что " +
    "добавится, до того как что-то запишется.",
  chooseFile: "Выбрать файл",
  chooseFolder: "Выбрать папку",
  noPath: "Ничего не выбрано",
  pathNeeded: "Сначала выберите выгрузку: файл или папку.",
  account: "Аккаунт",
  accountExample: "import:linkedin",
  accountHelp:
    "Аккаунт, куда попадут записи: import: и имя, которое вы выберете. Повторная загрузка той же выгрузки в тот же " +
    "аккаунт не создаёт копий.",
  accountInvalid: "import: и одно слово, например import:linkedin",
  accountNeeded: "Сначала введите аккаунт: import: и имя, например import:linkedin.",
  suggest: (name) => `Взять import:${name}`,
  check: "Проверить",
  import: "Импортировать",
  checking: "Проверяю выгрузку…",
  importing: "Импортирую…",
  checkFirst: "Сначала проверьте выгрузку. До импорта ничего не записывается.",
  readAs: (what) => `wcat читает это как ${what}.`,
  kinds: {
    linkedin: "архив LinkedIn",
    "google-contacts": "CSV из Google Контактов",
    vcard: "адресную книгу vCard",
    ics: "календарь .ics",
    whatsapp: "чат WhatsApp",
  },
  telegram:
    "Похоже на выгрузку из Telegram Desktop. Она относится к вашему аккаунту Telegram, поэтому её загружает tg, в " +
    "историю этого аккаунта. В терминале подставьте имя профиля вместо <profile>:",
  telegramNoRun: "Выгрузку Telegram загружает tg, строкой выше. Чтобы проверить здесь, выберите другой файл.",
  dateOrder: "По этому чату wcat не может понять, с чего начинаются даты: с дня или с месяца. Как в нём?",
  dayFirst: "Сначала день (31/12/26)",
  monthFirst: "Сначала месяц (12/31/26)",
  me: "Ваше имя, как оно записано в чате",
  meHelp: "Без него ваши собственные сообщения читаются как полученные. Введите имя и проверьте снова.",
  region: "Страна для номеров телефонов",
  regionHelp:
    "У некоторых номеров нет кода страны, поэтому они сохраняются, но не связываются с людьми. Введите страну двумя " +
    "буквами, например ru или es, и проверьте снова.",
  regionInvalid: "Две буквы, например ru или es",
  notices: "Что wcat пропустил или прочитал по-своему",
  timeZone: (zone) => `Время прочитано в поясе ${zone}.`,
  card: (n) => `карточка ${n}`,
  failed: (why) => `wcat не смог загрузить эту выгрузку: ${why}`,
}

const es: typeof en = {
  title: "Cargar una exportación",
  intro:
    "Una copia de tus datos que te dio otra aplicación: un archivo de LinkedIn, Contactos de Google, un calendario " +
    "(.ics), un chat de WhatsApp o una carpeta de tablas. wcat la lee en este ordenador y sabe por sus archivos qué " +
    "es. Ves lo que añadiría antes de que se escriba nada.",
  chooseFile: "Elegir archivo",
  chooseFolder: "Elegir carpeta",
  noPath: "Nada elegido",
  pathNeeded: "Elige primero la exportación: un archivo o una carpeta.",
  account: "Cuenta",
  accountExample: "import:linkedin",
  accountHelp:
    "La cuenta donde van estos registros: import: y un nombre que elijas. Cargar la misma exportación otra vez en la " +
    "misma cuenta no añade copias.",
  accountInvalid: "import: y una palabra, por ejemplo import:linkedin",
  accountNeeded: "Escribe primero la cuenta: import: y un nombre, por ejemplo import:linkedin.",
  suggest: (name) => `Usar import:${name}`,
  check: "Comprobar",
  import: "Importar",
  checking: "Comprobando la exportación…",
  importing: "Importando…",
  checkFirst: "Comprueba la exportación primero. No se escribe nada hasta que importes.",
  readAs: (what) => `wcat lo lee como ${what}.`,
  kinds: {
    linkedin: "un archivo de LinkedIn",
    "google-contacts": "un CSV de Contactos de Google",
    vcard: "una libreta de direcciones vCard",
    ics: "un calendario .ics",
    whatsapp: "un chat de WhatsApp",
  },
  telegram:
    "Parece una exportación de Telegram Desktop. Pertenece a tu cuenta de Telegram, así que tg la carga en el " +
    "historial de esa cuenta. En una terminal, pon el nombre de tu perfil en lugar de <profile>:",
  telegramNoRun:
    "Una exportación de Telegram la carga tg, con la línea de arriba. Elige otro archivo para comprobarlo aquí.",
  dateOrder: "wcat no puede saber por este chat si sus fechas empiezan por el día o por el mes. ¿Cuál es?",
  dayFirst: "Primero el día (31/12/26)",
  monthFirst: "Primero el mes (12/31/26)",
  me: "Tu nombre tal como lo escribe el chat",
  meHelp: "Sin él, tus propios mensajes se leen como recibidos. Escríbelo y comprueba otra vez.",
  region: "País de los números de teléfono",
  regionHelp:
    "Algunos números no tienen código de país, así que se guardan pero no se enlazan con personas. Escribe el país " +
    "con dos letras, por ejemplo es o gb, y comprueba otra vez.",
  regionInvalid: "Dos letras, por ejemplo es o gb",
  notices: "Lo que wcat omitió o leyó a su manera",
  timeZone: (zone) => `Horas leídas en ${zone}.`,
  card: (n) => `tarjeta ${n}`,
  failed: (why) => `wcat no pudo cargar esta exportación: ${why}`,
}

export const exportMessages: Messages<typeof en> = { en, ru, es }
