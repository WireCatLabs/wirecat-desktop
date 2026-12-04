import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { platform } from "@/platform/bridge"
import type { NotificationRuleBody } from "@/platform/tool-notifications-schemas"
import { toolKeys } from "@/shared/query"

// The rules live in wcat's store, which wcat serves; every write is the owner's click and reads the list again.
const RULES = toolKeys.notificationRules("memo")

export const useRules = (enabled: boolean) =>
  useQuery({ queryKey: RULES, queryFn: () => platform.toolNotificationRules(), enabled })

/** One rule as wcat has it now, for the editor; read again each time it opens. */
export const useRule = (name: string | null) =>
  useQuery({
    queryKey: [...RULES, "show", name],
    queryFn: () => platform.toolNotificationRuleShow(name ?? ""),
    enabled: name !== null,
    gcTime: 0,
  })

/** `rules test` of a saved rule: a read, so it runs when the dialog opens. */
export const useRuleTest = (name: string | null) =>
  useQuery({
    queryKey: [...RULES, "test", name],
    queryFn: () => platform.toolNotificationRuleTest(name ?? ""),
    enabled: name !== null,
    gcTime: 0,
  })

function useRulesWrite<A, R>(write: (args: A) => Promise<R>) {
  const client = useQueryClient()
  return useMutation({ mutationFn: write, onSuccess: () => client.invalidateQueries({ queryKey: RULES }) })
}

export const useRuleSave = () =>
  useRulesWrite((a: { name: string; body: NotificationRuleBody; create: boolean; enabled: boolean }) =>
    platform.toolNotificationRuleSave(a.name, a.body, a.create, a.enabled),
  )

export const useRuleEnable = () =>
  useRulesWrite((a: { name: string; enabled: boolean }) => platform.toolNotificationRuleEnable(a.name, a.enabled))

export const useRuleDelete = () => useRulesWrite((name: string) => platform.toolNotificationRuleDelete(name))
