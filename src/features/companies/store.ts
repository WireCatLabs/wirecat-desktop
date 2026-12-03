import { create } from "zustand"
import type { CompanyFilter } from "./messages"

type Companies = {
  query: string
  filter: CompanyFilter
  page: number
  setQuery(query: string): void
  setFilter(filter: CompanyFilter): void
  setPage(page: number): void
}

export const useCompanyList = create<Companies>((set) => ({
  query: "",
  filter: "all",
  page: 1,
  setQuery: (query) => set({ query, page: 1 }),
  setFilter: (filter) => set({ filter, page: 1 }),
  setPage: (page) => set({ page }),
}))
