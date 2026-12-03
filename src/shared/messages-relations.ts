import type { Messages } from "@/i18n"

/** The owner's decisions on one relationship where a company's page or a person's page shows it. */
const en = {
  confirm: "Confirm",
  reject: "Turn down",
  changeRole: "Change role",
  end: "Ended",
  endTitle: "Say it no longer holds, from today. It stays, marked ended.",
  save: "Save",
  cancel: "Cancel",
  roleLabel: (name: string) => `${name}'s role`,
  noRole: "No role",
  failed: "wcat did not save it.",
  from: (source: string) => `from ${source}`,
  until: (day: string) => `until ${day}`,
  kinds: {
    "member-of": "Member",
    "reports-to": "Reports to",
    "customer-of": "Customer",
    "partner-of": "Partner",
    "related-to": "Related",
  } as Record<string, string>,
}

const ru: typeof en = {
  confirm: "Подтвердить",
  reject: "Отклонить",
  changeRole: "Сменить роль",
  end: "Больше не так",
  endTitle: "Отметить, что это больше не так, с сегодняшнего дня. Связь останется, с отметкой о завершении.",
  save: "Сохранить",
  cancel: "Отмена",
  roleLabel: (name) => `Роль: ${name}`,
  noRole: "Без роли",
  failed: "wcat не сохранил это.",
  from: (source) => `из ${source}`,
  until: (day) => `до ${day}`,
  kinds: {
    "member-of": "Участник",
    "reports-to": "Подчиняется",
    "customer-of": "Клиент",
    "partner-of": "Партнер",
    "related-to": "Связь",
  },
}

const es: typeof en = {
  confirm: "Confirmar",
  reject: "Rechazar",
  changeRole: "Cambiar rol",
  end: "Ya no es así",
  endTitle: "Marcar que ya no es así, desde hoy. Se queda, marcada como terminada.",
  save: "Guardar",
  cancel: "Cancelar",
  roleLabel: (name) => `Rol de ${name}`,
  noRole: "Sin rol",
  failed: "wcat no lo guardó.",
  from: (source) => `de ${source}`,
  until: (day) => `hasta ${day}`,
  kinds: {
    "member-of": "Miembro",
    "reports-to": "Depende de",
    "customer-of": "Cliente",
    "partner-of": "Socio",
    "related-to": "Relación",
  },
}

export const relationMessages: Messages<typeof en> = { en, ru, es }
