import type { Messages } from "@/i18n"

const en = {
  label: "Allow changes",
  on: "The sign-in page will ask to let the tool read and change your data. Your agent changes things only as the tool's permissions allow.",
  off: "The sign-in page will ask for reading only. To allow changes later, sign in again.",
  reading: "Checking what this profile's sign-in allows now…",
  unread: "Could not check this profile's access, so changes start off.",
}

const ru: typeof en = {
  label: "Разрешить изменения",
  on: "Страница входа попросит разрешить инструменту читать и менять ваши данные. Агент меняет что-то только в пределах разрешений инструмента.",
  off: "Страница входа попросит доступ только на чтение. Чтобы разрешить изменения позже, войдите снова.",
  reading: "Проверяем, что сейчас разрешает вход этого профиля…",
  unread: "Не удалось проверить доступ этого профиля, поэтому изменения выключены.",
}

const es: typeof en = {
  label: "Permitir cambios",
  on: "La página de inicio de sesión pedirá que la herramienta pueda leer y cambiar tus datos. Tu agente solo cambia algo dentro de los permisos de la herramienta.",
  off: "La página de inicio de sesión pedirá solo acceso de lectura. Para permitir cambios más tarde, vuelve a iniciar sesión.",
  reading: "Comprobando qué permite ahora el inicio de sesión de este perfil…",
  unread: "No se pudo comprobar el acceso de este perfil, así que los cambios empiezan desactivados.",
}

export const accessMessages: Messages<typeof en> = { en, ru, es }
