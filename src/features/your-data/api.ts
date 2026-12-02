import { useMutation, useQuery } from "@tanstack/react-query"
import type { OwnerRead } from "@/platform/bindings"
import { platform } from "@/platform/bridge"
import { errorText } from "@/shared/errors"
import { queryClient } from "@/shared/query"
import { REFUSALS, type Refusal, yourDataMessages } from "./messages"

export type Ready = Extract<OwnerRead, { kind: "ready" }>

const ownerKey = ["owner"] as const

/** One read for the tab and the Clients card, so a company added on either shows on both. */
export const useOwner = () => useQuery({ queryKey: ownerKey, queryFn: () => platform.ownerRead(), staleTime: 30_000 })

export const readOwnerAgain = () => queryClient().invalidateQueries({ queryKey: ownerKey })

/** A write through wcat or files; the profile is read again after it, whatever it answered. */
export const useOwnerWrite = <A, R>(write: (args: A) => Promise<R>) =>
  useMutation({ mutationFn: (args: A) => write(args), onSettled: () => void readOwnerAgain() })

const isRefusal = (s: string): s is Refusal => (REFUSALS as readonly string[]).includes(s)

/** A refusal in the page's own words when it knows the reason, else in the tool's. */
export const refusalText = (lang: keyof typeof yourDataMessages, e: unknown): string => {
  const said = errorText(e)
  return isRefusal(said) ? yourDataMessages[lang].refusals[said] : said
}
