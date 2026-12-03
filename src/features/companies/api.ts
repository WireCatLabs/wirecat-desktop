import { useMutation, useQuery } from "@tanstack/react-query"
import { platform } from "@/platform/bridge"
import { queryClient } from "@/shared/query"
import { BUSINESS_KEY } from "@/shared/Relations"
import type { CompanyFilter } from "./messages"

export const useCompanies = (query: string, filter: CompanyFilter, page: number) =>
  useQuery({
    queryKey: [...BUSINESS_KEY, "companies", query, filter, page] as const,
    queryFn: () => platform.companiesList(query, filter, page),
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

/** The company that comes back is listed again and the kept one loses what it brought, so every business read reloads. */
export const useUnmerge = () =>
  useMutation({
    mutationFn: (merged: string) => platform.companyUnmerge(merged),
    onSuccess: () => queryClient().invalidateQueries({ queryKey: BUSINESS_KEY }),
  })
