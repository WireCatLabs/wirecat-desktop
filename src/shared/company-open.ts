import { create } from "zustand"
import { useNav } from "./nav"

/**
 * The company whose page is open over the Companies tab. Here and not in the Companies feature so Clients, Contacts and
 * Your data can open one: the company page opens people, and features never import each other both ways.
 */
export const useCompanyOpen = create<{ ref: string | null }>(() => ({ ref: null }))

export const closeCompany = () => useCompanyOpen.setState({ ref: null })

export function openCompany(ref: string) {
  useCompanyOpen.setState({ ref })
  useNav.getState().go("companies")
}
