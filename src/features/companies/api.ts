import { useQuery } from "@tanstack/react-query"
import { platform } from "@/platform/bridge"
import { BUSINESS_KEY } from "@/shared/Relations"
import type { CompanyFilter } from "./messages"

export const useCompanies = (query: string, filter: CompanyFilter) =>
  useQuery({
    queryKey: [...BUSINESS_KEY, "companies", query, filter] as const,
    queryFn: () => platform.companiesList(query, filter),
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  })

export const useCompanyPage = (ref: string | null) =>
  useQuery({
    queryKey: [...BUSINESS_KEY, "company", ref] as const,
    queryFn: () => platform.companyPage(ref ?? ""),
    enabled: ref !== null,
    staleTime: 30_000,
  })
