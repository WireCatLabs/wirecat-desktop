import type { Messages } from "@/i18n"

/** Built-in relationship roles in the reader's language, by wcat's id; Memory and the business pages read them. */
const en: Record<string, string> = {
  colleague: "Colleague",
  investor: "Investor",
  mentor: "Mentor",
  family: "Family",
  friend: "Friend",
  employee: "Employee",
  contractor: "Contractor",
  founder: "Founder",
  owner: "Owner",
  manager: "Manager",
  adviser: "Adviser",
  contact: "Contact",
  contributor: "Contributor",
  "client-contact": "Client contact",
  approver: "Approver",
  "decision-maker": "Decision-maker",
  influencer: "Influencer / stakeholder",
}

const ru: typeof en = {
  colleague: "Коллега",
  investor: "Инвестор",
  mentor: "Наставник",
  family: "Семья",
  friend: "Друг",
  employee: "Сотрудник",
  contractor: "Подрядчик",
  founder: "Основатель",
  owner: "Владелец",
  manager: "Руководитель",
  adviser: "Советник",
  contact: "Контакт",
  contributor: "Участник",
  "client-contact": "Контакт клиента",
  approver: "Согласующий",
  "decision-maker": "Принимает решение",
  influencer: "Влияет на решение",
}

const es: typeof en = {
  colleague: "Colega",
  investor: "Inversor",
  mentor: "Mentor",
  family: "Familia",
  friend: "Amigo",
  employee: "Empleada",
  contractor: "Contratista",
  founder: "Fundadora",
  owner: "Propietaria",
  manager: "Directiva",
  adviser: "Asesora",
  contact: "Contacto",
  contributor: "Colaboradora",
  "client-contact": "Contacto del cliente",
  approver: "Aprobadora",
  "decision-maker": "Responsable de decidir",
  influencer: "Influye / parte interesada",
}

export const roleWords: Messages<typeof en> = { en, ru, es }
