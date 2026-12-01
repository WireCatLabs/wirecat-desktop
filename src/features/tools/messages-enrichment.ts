import { type Messages, plural } from "@/i18n"
import { uiMessages } from "@/ui/messages"

const en = {
  title: "Rewrite records for better search",
  what: "A hosted model reads each note, document and email and writes short facts and questions about it in other words. Search then finds a record even when you ask in words the record does not use.",
  measured: (rewordedOff: number, rewordedOn: number, ownOff: number, ownOn: number) =>
    `In wcat's tests, a question in other words found its record among the first ten results ${rewordedOn} times in 100 instead of ${rewordedOff}. A question in the record's own words put it first a little less often: ${ownOn} times in 100 instead of ${ownOff}.`,
  off: "Off. Nothing leaves this computer.",
  offCost: (records: string, provider: string, usd: string) =>
    `Turning it on would send ${records} to ${provider}, for about ${usd}.`,
  turnOn: "Turn on",
  consentTitle: "What turning it on sends",
  modelLabel: "Model",
  offer: (provider: string, model: string) => `${provider} ${model}`,
  offerPrice: (input: string, output: string) => `${input} in, ${output} out per million tokens`,
  memoDefault: "wcat's default",
  ownOffer: "Another model at an address",
  ownOfferNote: "A server on this computer (Ollama, LM Studio) or an OpenAI-compatible service",
  ownModelHelp: "Name the model as the server names it, for example llama3.1:8b.",
  addressLabel: "Address (base URL)",
  addressHelp:
    "For example http://localhost:11434/v1 for Ollama on this computer, or https://openrouter.ai/api/v1. A server on another computer needs https.",
  ownNeeds: "Type the model's name and the address. wcat then says what would be sent.",
  counting: "Counting the records and the cost…",
  sends: (records: string) =>
    `The text of every note, document and email in wcat's storage, from every account: ${records} now, and each record added or changed later, at every sync.`,
  to: (provider: string, host: string, model: string) => `It goes to ${provider} (${host}), model ${model}.`,
  toHere: (host: string, model: string) => `It stays on this computer: model ${model} at ${host}.`,
  toAddress: (host: string, model: string) => `It goes to ${host}, model ${model}.`,
  cost: (usd: string, input: string, output: string) =>
    `Rewriting what is here now costs about ${usd} (${input} input and ${output} output tokens).`,
  costUnknown: (input: string, output: string) =>
    `wcat knows no price for this model: ${input} input and ${output} output tokens.`,
  pace: (perSync: string, syncs: string) => `wcat rewrites up to ${perSync} per sync: ${syncs} for what is here.`,
  kept: "The model's facts and questions stay in wcat's storage. Turning it off deletes them.",
  keyMissing: (variable: string) =>
    `No API key found. Add it as ${variable} where wcat runs. Until then nothing is sent, and each sync says so.`,
  keyMissingGeneric: "No API key found. Until you add one, nothing is sent, and each sync says so.",
  agree: (records: string, provider: string) => `Send ${records} to ${provider} and turn on`,
  cancel: "Cancel",
  turningOn: "Turning on…",
  turnedOn: (provider: string) =>
    `Search rewriting is on. The next syncs send the records to ${provider}, and search then finds them by the model's words too.`,
  onSince: (when: string, provider: string, model: string, host: string) =>
    `On since ${when}: ${provider} ${model} (${host}).`,
  onSinceAt: (when: string, model: string, host: string) => `On since ${when}: model ${model} at ${host}.`,
  progress: (enriched: string, records: string) => `${enriched} of ${records} rewritten.`,
  waiting: (records: string, syncs: number, usd: string | null) =>
    `${records} wait: they are rewritten ${syncs === 1 ? "at the next sync" : plural("en", syncs, { other: "over the next # syncs" })}${usd ? `, for about ${usd}` : ""}.`,
  allDone: "Every record is rewritten. New and changed ones are rewritten at each sync.",
  lastSyncDone: (sent: string, enriched: string, failed: number, cost: string | null) =>
    `Last sync: sent ${sent}, ${enriched} rewritten${failed > 0 ? `, ${failed} failed and wait for the next sync` : ""}${cost ? `, cost ${cost}` : ""}.`,
  lastSyncStopped: (reason: string) => `Last sync rewrote nothing: ${reason}`,
  lastSyncFailed: (reason: string) => `Last sync could not rewrite: ${reason}`,
  turnOff: "Turn off",
  offTitle: "Turn off and delete the model's text?",
  offWhat: (records: string) =>
    `wcat deletes the facts and questions the model wrote for ${records}. Search reads only the records' own words again. Turning it on later sends the records again and costs again.`,
  keepOn: "Keep it on",
  offConfirm: "Turn off and delete",
  turningOff: uiMessages.en.turningOff,
  turnedOff: (records: string) => `Off. Deleted the model's text for ${records}. Nothing more is sent.`,
  old: (version: string | null) =>
    `${version ? `wcat ${version}` : "This wcat"} cannot rewrite records yet. It comes with a wcat update.`,
  lessThanCent: "less than $0.01",
  records: (n: number) => plural("en", n, { one: "# record", other: "# records" }),
  syncs: (n: number) => plural("en", n, { one: "# sync", other: "# syncs" }),
  reasons: {
    "enrichment.no-key": "there is no API key, so nothing was sent",
    "enrichment.key-rejected": "the provider refused the API key, so save a new one",
    "enrichment.unreachable": "the provider could not be reached, so the records wait for the next sync",
    "enrichment.rate-limited": "the provider asked to slow down, so the rest goes at the next sync",
    "enrichment.bad-replies": "the model's replies could not be read, so those records wait for the next sync",
    "enrichment.cancelled": "the sync was stopped",
    "enrichment.error": "something went wrong, so the records wait for the next sync",
    "enrichment.local-only": "“Only this computer” is on and the model is elsewhere, so nothing was sent",
    "enrichment.address-refused": "the model's address needs https or a server on this computer, so nothing was sent",
  } as Record<string, string>,
  readFailed: "Could not read the setting.",
  previewFailed: "Could not count what would be sent.",
  failedOn: (message: string) => `Could not turn it on: ${message}`,
  failedOff: (message: string) => `Could not turn it off: ${message}`,
  tryAgain: "Try again",
}

const ru: typeof en = {
  title: "Переписывать записи для лучшего поиска",
  what: "Облачная модель читает каждую заметку, документ и письмо и пишет о них короткие факты и вопросы другими словами. Тогда поиск находит запись, даже если вы спрашиваете словами, которых в ней нет.",
  measured: (rewordedOff, rewordedOn, ownOff, ownOn) =>
    `В тестах wcat вопрос другими словами находил свою запись в первой десятке ${rewordedOn} раз из 100 вместо ${rewordedOff}. Вопрос словами самой записи ставил ее первой чуть реже: ${ownOn} раз из 100 вместо ${ownOff}.`,
  off: "Выключено. Ничего не уходит с этого компьютера.",
  offCost: (records, provider, usd) => `Если включить, в ${provider} уйдет ${records}, примерно за ${usd}.`,
  turnOn: "Включить",
  consentTitle: "Что отправится, если включить",
  modelLabel: "Модель",
  offer: (provider, model) => `${provider} ${model}`,
  offerPrice: (input, output) => `${input} за вход, ${output} за выход на миллион токенов`,
  memoDefault: "по умолчанию в wcat",
  ownOffer: "Другая модель по адресу",
  ownOfferNote: "Сервер на этом компьютере (Ollama, LM Studio) или сервис, совместимый с OpenAI",
  ownModelHelp: "Название модели, как его пишет сервер, например llama3.1:8b.",
  addressLabel: "Адрес (base URL)",
  addressHelp:
    "Например, http://localhost:11434/v1 для Ollama на этом компьютере или https://openrouter.ai/api/v1. Серверу на другом компьютере нужен https.",
  ownNeeds: "Введите название модели и адрес. Тогда wcat скажет, что отправится.",
  counting: "Считаю записи и стоимость…",
  sends: (records) =>
    `Текст каждой заметки, документа и письма в хранилище wcat, из всех аккаунтов: сейчас ${records}, а потом каждая новая или измененная запись, при каждой синхронизации.`,
  to: (provider, host, model) => `Он уходит в ${provider} (${host}), модель ${model}.`,
  toHere: (host, model) => `Он остается на этом компьютере: модель ${model} по адресу ${host}.`,
  toAddress: (host, model) => `Он уходит на ${host}, модель ${model}.`,
  cost: (usd, input, output) =>
    `Переписать то, что есть сейчас, стоит около ${usd} (${input} входных и ${output} выходных токенов).`,
  costUnknown: (input, output) => `wcat не знает цену этой модели: ${input} входных и ${output} выходных токенов.`,
  pace: (perSync, syncs) =>
    `За одну синхронизацию wcat переписывает до ${perSync}: для того, что есть сейчас, нужно ${syncs}.`,
  kept: "Факты и вопросы модели хранятся в хранилище wcat. Если выключить, они удаляются.",
  keyMissing: (variable) =>
    `API-ключ не найден. Добавьте его как ${variable} там, где работает wcat. До тех пор ничего не отправляется, и каждая синхронизация об этом скажет.`,
  keyMissingGeneric:
    "API-ключ не найден. Пока вы его не добавите, ничего не отправляется, и каждая синхронизация об этом скажет.",
  agree: (records, provider) => `Отправить ${records} в ${provider} и включить`,
  cancel: "Отмена",
  turningOn: "Включаю…",
  turnedOn: (provider) =>
    `Переписывание включено. Следующие синхронизации отправят записи в ${provider}, и поиск будет находить их и по словам модели.`,
  onSince: (when, provider, model, host) => `Включено с ${when}: ${provider} ${model} (${host}).`,
  onSinceAt: (when, model, host) => `Включено с ${when}: модель ${model} по адресу ${host}.`,
  progress: (enriched, records) => `Переписано ${enriched} из ${records}.`,
  waiting: (records, syncs, usd) =>
    `Ждут: ${records}. Они перепишутся ${syncs === 1 ? "при следующей синхронизации" : `за ${plural("ru", syncs, { one: "# синхронизацию", few: "# синхронизации", many: "# синхронизаций", other: "# синхронизации" })}`}${usd ? `, примерно за ${usd}` : ""}.`,
  allDone: "Все записи переписаны. Новые и измененные переписываются при каждой синхронизации.",
  lastSyncDone: (sent, enriched, failed, cost) =>
    `Последняя синхронизация: отправлено ${sent}, переписано ${enriched}${failed > 0 ? `, не удалось ${failed}, они ждут следующей` : ""}${cost ? `, стоимость ${cost}` : ""}.`,
  lastSyncStopped: (reason) => `Последняя синхронизация ничего не переписала: ${reason}`,
  lastSyncFailed: (reason) => `Последняя синхронизация не смогла переписать: ${reason}`,
  turnOff: "Выключить",
  offTitle: "Выключить и удалить текст модели?",
  offWhat: (records) =>
    `wcat удалит факты и вопросы, которые модель написала для: ${records}. Поиск снова читает только слова самих записей. Если включить позже, записи отправятся снова и это снова будет стоить денег.`,
  keepOn: "Оставить включенным",
  offConfirm: "Выключить и удалить",
  turningOff: uiMessages.ru.turningOff,
  turnedOff: (records) => `Выключено. Текст модели удален для: ${records}. Больше ничего не отправляется.`,
  old: (version) =>
    `${version ? `wcat ${version}` : "Эта версия wcat"} пока не умеет переписывать записи. Это придет с обновлением wcat.`,
  lessThanCent: "меньше $0.01",
  records: (n) => plural("ru", n, { one: "# запись", few: "# записи", many: "# записей", other: "# записи" }),
  syncs: (n) =>
    plural("ru", n, {
      one: "# синхронизацию",
      few: "# синхронизации",
      many: "# синхронизаций",
      other: "# синхронизации",
    }),
  reasons: {
    "enrichment.no-key": "нет API-ключа, поэтому ничего не отправлено",
    "enrichment.key-rejected": "провайдер отклонил API-ключ, нужно сохранить новый",
    "enrichment.unreachable": "провайдер недоступен, поэтому записи ждут следующей синхронизации",
    "enrichment.rate-limited": "провайдер попросил притормозить, поэтому остальное уйдет при следующей синхронизации",
    "enrichment.bad-replies": "ответы модели не удалось прочитать, поэтому эти записи ждут следующей синхронизации",
    "enrichment.cancelled": "синхронизацию остановили",
    "enrichment.error": "что-то пошло не так, и записи ждут следующей синхронизации",
    "enrichment.local-only":
      "включено «Только этот компьютер», а модель на другом компьютере, поэтому ничего не отправлено",
    "enrichment.address-refused":
      "адресу модели нужен https или сервер на этом компьютере, поэтому ничего не отправлено",
  },
  readFailed: "Не удалось прочитать настройку.",
  previewFailed: "Не удалось посчитать, что отправится.",
  failedOn: (message) => `Не удалось включить: ${message}`,
  failedOff: (message) => `Не удалось выключить: ${message}`,
  tryAgain: "Попробовать снова",
}

const es: typeof en = {
  title: "Reescribir registros para buscar mejor",
  what: "Un modelo en la nube lee cada nota, documento y correo y escribe hechos y preguntas breves sobre ellos con otras palabras. Así la búsqueda encuentra un registro aunque preguntes con palabras que el registro no usa.",
  measured: (rewordedOff, rewordedOn, ownOff, ownOn) =>
    `En las pruebas de wcat, una pregunta con otras palabras encontró su registro entre los diez primeros resultados ${rewordedOn} veces de 100 en lugar de ${rewordedOff}. Una pregunta con las palabras del propio registro lo puso primero algo menos: ${ownOn} veces de 100 en lugar de ${ownOff}.`,
  off: "Desactivado. Nada sale de este ordenador.",
  offCost: (records, provider, usd) => `Al activarlo se enviarían ${records} a ${provider}, por unos ${usd}.`,
  turnOn: "Activar",
  consentTitle: "Qué se envía al activarlo",
  modelLabel: "Modelo",
  offer: (provider, model) => `${provider} ${model}`,
  offerPrice: (input, output) => `${input} de entrada, ${output} de salida por millón de tokens`,
  memoDefault: "predeterminado de wcat",
  ownOffer: "Otro modelo en una dirección",
  ownOfferNote: "Un servidor en este ordenador (Ollama, LM Studio) o un servicio compatible con OpenAI",
  ownModelHelp: "Escribe el modelo como lo nombra el servidor, por ejemplo llama3.1:8b.",
  addressLabel: "Dirección (base URL)",
  addressHelp:
    "Por ejemplo http://localhost:11434/v1 para Ollama en este ordenador, o https://openrouter.ai/api/v1. Un servidor en otro ordenador necesita https.",
  ownNeeds: "Escribe el nombre del modelo y la dirección. wcat dirá entonces qué se enviaría.",
  counting: "Contando los registros y el coste…",
  sends: (records) =>
    `El texto de cada nota, documento y correo del almacenamiento de wcat, de todas las cuentas: ${records} ahora, y cada registro nuevo o cambiado después, en cada sincronización.`,
  to: (provider, host, model) => `Va a ${provider} (${host}), modelo ${model}.`,
  toHere: (host, model) => `Se queda en este ordenador: modelo ${model} en ${host}.`,
  toAddress: (host, model) => `Va a ${host}, modelo ${model}.`,
  cost: (usd, input, output) =>
    `Reescribir lo que hay ahora cuesta unos ${usd} (${input} tokens de entrada y ${output} de salida).`,
  costUnknown: (input, output) =>
    `wcat no conoce el precio de este modelo: ${input} tokens de entrada y ${output} de salida.`,
  pace: (perSync, syncs) => `wcat reescribe hasta ${perSync} por sincronización: ${syncs} para lo que hay ahora.`,
  kept: "Los hechos y preguntas del modelo se guardan en el almacenamiento de wcat. Al desactivarlo se borran.",
  keyMissing: (variable) =>
    `No se encontró ninguna clave de API. Añádela como ${variable} donde se ejecuta wcat. Hasta entonces no se envía nada y cada sincronización lo dice.`,
  keyMissingGeneric:
    "No se encontró ninguna clave de API. Hasta que añadas una, no se envía nada y cada sincronización lo dice.",
  agree: (records, provider) => `Enviar ${records} a ${provider} y activar`,
  cancel: "Cancelar",
  turningOn: "Activando…",
  turnedOn: (provider) =>
    `La reescritura está activada. Las próximas sincronizaciones envían los registros a ${provider}, y la búsqueda los encuentra también por las palabras del modelo.`,
  onSince: (when, provider, model, host) => `Activado desde ${when}: ${provider} ${model} (${host}).`,
  onSinceAt: (when, model, host) => `Activado desde ${when}: modelo ${model} en ${host}.`,
  progress: (enriched, records) => `${enriched} de ${records} reescritos.`,
  waiting: (records, syncs, usd) =>
    `${records} en espera: se reescriben ${syncs === 1 ? "en la próxima sincronización" : `en ${plural("es", syncs, { other: "# sincronizaciones" })}`}${usd ? `, por unos ${usd}` : ""}.`,
  allDone: "Todos los registros están reescritos. Los nuevos y cambiados se reescriben en cada sincronización.",
  lastSyncDone: (sent, enriched, failed, cost) =>
    `Última sincronización: ${sent} enviados, ${enriched} reescritos${failed > 0 ? `, ${failed} fallaron y esperan a la siguiente` : ""}${cost ? `, coste ${cost}` : ""}.`,
  lastSyncStopped: (reason) => `La última sincronización no reescribió nada: ${reason}`,
  lastSyncFailed: (reason) => `La última sincronización no pudo reescribir: ${reason}`,
  turnOff: "Desactivar",
  offTitle: "¿Desactivar y borrar el texto del modelo?",
  offWhat: (records) =>
    `wcat borra los hechos y preguntas que el modelo escribió para ${records}. La búsqueda vuelve a leer solo las palabras de los registros. Si lo activas más tarde, los registros se envían otra vez y vuelve a costar.`,
  keepOn: "Dejarlo activado",
  offConfirm: "Desactivar y borrar",
  turningOff: uiMessages.es.turningOff,
  turnedOff: (records) => `Desactivado. Se borró el texto del modelo de ${records}. No se envía nada más.`,
  old: (version) =>
    `${version ? `wcat ${version}` : "Esta versión de wcat"} aún no puede reescribir registros. Llegará con una actualización de wcat.`,
  lessThanCent: "menos de 0,01 US$",
  records: (n) => plural("es", n, { one: "# registro", other: "# registros" }),
  syncs: (n) => plural("es", n, { one: "# sincronización", other: "# sincronizaciones" }),
  reasons: {
    "enrichment.no-key": "no hay clave de API, así que no se envió nada",
    "enrichment.key-rejected": "el proveedor rechazó la clave de API, así que guarda una nueva",
    "enrichment.unreachable":
      "no se pudo contactar con el proveedor, así que los registros esperan a la próxima sincronización",
    "enrichment.rate-limited": "el proveedor pidió ir más despacio, así que el resto va en la próxima sincronización",
    "enrichment.bad-replies":
      "no se pudieron leer las respuestas del modelo, así que esos registros esperan a la próxima sincronización",
    "enrichment.cancelled": "se detuvo la sincronización",
    "enrichment.error": "algo salió mal y los registros esperan a la próxima sincronización",
    "enrichment.local-only": "«Solo este ordenador» está activado y el modelo está en otro, así que no se envió nada",
    "enrichment.address-refused":
      "la dirección del modelo necesita https o un servidor en este ordenador, así que no se envió nada",
  },
  readFailed: "No se pudo leer el ajuste.",
  previewFailed: "No se pudo contar lo que se enviaría.",
  failedOn: (message) => `No se pudo activar: ${message}`,
  failedOff: (message) => `No se pudo desactivar: ${message}`,
  tryAgain: "Reintentar",
}

export const enrichmentMessages: Messages<typeof en> = { en, ru, es }
export type EnrichmentText = typeof en
