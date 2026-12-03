import type { OwnerProblem } from "@/domain/crm-owner"
import type { Messages } from "@/i18n"

const en = {
  title: (tool: string) => `Who you are in ${tool}`,
  settingsTitle: (tool: string, profile: string) => `Who you are in ${tool} · ${profile}`,
  lead: (tool: string) =>
    `The ${tool} key belongs to the whole account, not to you. Choose yourself in the list: the sync then copies only your deals, the deals nobody owns, and their contacts and companies.`,
  listLabel: (tool: string) => `Owners in ${tool}`,
  loading: "Reading the owners…",
  empty: (tool: string) =>
    `${tool} lists no active owners in this account. Add yourself as a user there, then read again.`,
  current: "Chosen now",
  noneYet: "Nobody is chosen yet. The sync waits until you choose.",
  save: "Save",
  saving: "Saving…",
  pick: "Choose yourself in the list.",
  partial: (tool: string, n: number) =>
    `${tool} has more active owners than the ${n} shown here. If you are not in the list, ask an admin to check your user in ${tool}.`,
  saved: (name: string) => `Saved. You are ${name}. The next sync copies only your deals and the deals nobody owns.`,
  readAgain: "Read again",
  close: "Close",
  menu: (tool: string) => `Who you are in ${tool}`,
  choose: "Choose who you are",
  problem: {
    missing: (tool: string) => `${tool} is not installed. Install it, then choose.`,
    tooOld: (tool: string) => `This version of ${tool} cannot name who you are yet. Update it, then choose.`,
    unknown: (tool: string) => `${tool} says that owner is no longer active. The list is read again: choose once more.`,
    offline: (tool: string) => `${tool} could not be reached. Check the internet connection, then try again.`,
    signedOut: (tool: string) => `The ${tool} key no longer works. Sign in again, then choose.`,
    failed: (tool: string) => `${tool} did not answer as expected. Try again.`,
  } as Record<OwnerProblem, (tool: string) => string>,
  update: (tool: string) => `Update ${tool}`,
  install: (tool: string) => `Install ${tool}`,
}

const ru: typeof en = {
  title: (tool) => `Кто вы в ${tool}`,
  settingsTitle: (tool, profile) => `Кто вы в ${tool} · ${profile}`,
  lead: (tool) =>
    `Ключ ${tool} принадлежит всему аккаунту, а не вам. Выберите себя в списке: тогда синхронизация скопирует только ваши сделки, сделки без владельца и их контакты и компании.`,
  listLabel: (tool) => `Владельцы в ${tool}`,
  loading: "Читаем владельцев…",
  empty: (tool) =>
    `В этом аккаунте ${tool} нет активных владельцев. Добавьте себя пользователем там и прочитайте список снова.`,
  current: "Выбран сейчас",
  noneYet: "Пока никто не выбран. Синхронизация ждет вашего выбора.",
  save: "Сохранить",
  saving: "Сохраняем…",
  pick: "Выберите себя в списке.",
  partial: (tool, n) =>
    `В ${tool} больше активных владельцев, чем ${n} показанных здесь. Если вас нет в списке, попросите администратора проверить вашего пользователя в ${tool}.`,
  saved: (name) =>
    `Сохранено: вы ${name}. Следующая синхронизация скопирует только ваши сделки и сделки без владельца.`,
  readAgain: "Прочитать снова",
  close: "Закрыть",
  menu: (tool) => `Кто вы в ${tool}`,
  choose: "Выбрать, кто вы",
  problem: {
    missing: (tool) => `${tool} не установлен. Установите его и выберите.`,
    tooOld: (tool) => `Эта версия ${tool} пока не умеет запоминать, кто вы. Обновите ее и выберите.`,
    unknown: (tool) => `${tool} говорит, что этот владелец больше не активен. Список прочитан снова: выберите еще раз.`,
    offline: (tool) => `Не удалось связаться с ${tool}. Проверьте подключение к интернету и попробуйте снова.`,
    signedOut: (tool) => `Ключ ${tool} больше не работает. Войдите снова и выберите.`,
    failed: (tool) => `${tool} ответил не так, как ожидалось. Попробуйте снова.`,
  },
  update: (tool) => `Обновить ${tool}`,
  install: (tool) => `Установить ${tool}`,
}

const es: typeof en = {
  title: (tool) => `Quién eres en ${tool}`,
  settingsTitle: (tool, profile) => `Quién eres en ${tool} · ${profile}`,
  lead: (tool) =>
    `La clave de ${tool} es de toda la cuenta, no tuya. Elígete en la lista: la sincronización copiará solo tus negocios, los que no tienen propietario y sus contactos y empresas.`,
  listLabel: (tool) => `Propietarios en ${tool}`,
  loading: "Leyendo los propietarios…",
  empty: (tool) =>
    `${tool} no tiene propietarios activos en esta cuenta. Añádete allí como usuario y vuelve a leer la lista.`,
  current: "Elegido ahora",
  noneYet: "Aún no hay nadie elegido. La sincronización espera a que elijas.",
  save: "Guardar",
  saving: "Guardando…",
  pick: "Elígete en la lista.",
  partial: (tool, n) =>
    `${tool} tiene más propietarios activos que los ${n} que se muestran aquí. Si no estás en la lista, pide a un administrador que revise tu usuario en ${tool}.`,
  saved: (name) =>
    `Guardado. Eres ${name}. La próxima sincronización copiará solo tus negocios y los que no tienen propietario.`,
  readAgain: "Leer de nuevo",
  close: "Cerrar",
  menu: (tool) => `Quién eres en ${tool}`,
  choose: "Elegir quién eres",
  problem: {
    missing: (tool) => `${tool} no está instalado. Instálalo y luego elige.`,
    tooOld: (tool) => `Esta versión de ${tool} aún no puede guardar quién eres. Actualízala y luego elige.`,
    unknown: (tool) =>
      `${tool} dice que ese propietario ya no está activo. La lista se ha leído de nuevo: elige otra vez.`,
    offline: (tool) => `No se pudo conectar con ${tool}. Comprueba la conexión a internet y vuelve a intentarlo.`,
    signedOut: (tool) => `La clave de ${tool} ya no funciona. Vuelve a iniciar sesión y luego elige.`,
    failed: (tool) => `${tool} no respondió como se esperaba. Vuelve a intentarlo.`,
  },
  update: (tool) => `Actualizar ${tool}`,
  install: (tool) => `Instalar ${tool}`,
}

export const crmOwnerMessages: Messages<typeof en> = { en, ru, es }
