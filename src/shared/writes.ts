import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { type CatalogTool, isCommunity, isOwn, isWirecatPackage, tools } from "@/domain/catalog"
import { platform } from "@/platform/bridge"
import { toolKeys } from "./query"
import { useTools } from "./tools-store"

/** The tools whose `config set writes` is cli-core's switch; a part shares its owner's program, so it is asked once. */
const asked = (t: CatalogTool) => !isCommunity(t) && !isOwn(t) && isWirecatPackage(t) && !t.partOf

const EVERY = ["writes", "every"] as const

/** cli-core's refusal of a turn-on from an agent's run; Rust passes it as the error's whole text (`writes.rs`). */
export const OWNER_ONLY = "permission.owner-only"

/** One tool's "Allow changes" switch, and the one for every tool from the same answer. */
export function useWrites(id: string) {
  return useQuery({ queryKey: toolKeys.writes(id), queryFn: () => platform.writesShow(id) })
}

/**
 * The switch for every tool lives in one shared file, so the first installed tool that reports it answers for all, and
 * the same tool changes it. `null` when the tools that answered are all too old for it; when none answered, the read
 * fails with the last tool's error.
 */
export function useEveryToolWrites() {
  const installs = useTools((s) => s.installs)
  const ids = tools.filter((t) => asked(t) && (installs[t.id]?.length ?? 0) > 0).map((t) => t.id)
  return useQuery({
    queryKey: [...EVERY, ids.join(",")],
    queryFn: async () => {
      let answered = false
      let failure: unknown = null
      for (const id of ids) {
        try {
          const writes = await platform.writesShow(id)
          if (writes.all) return { tool: id, all: writes.all }
          answered = true
        } catch (e) {
          failure = e
        }
      }
      if (!answered && failure) throw failure
      return null
    },
    enabled: ids.length > 0,
  })
}

/** `all` changes the switch for every tool through tool `id`; every tool's answers are read again then. */
export function useSetWrites() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, all, on }: { id: string; all: boolean; on: boolean }) => platform.writesSet(id, all, on),
    onSettled: (_, __, { id, all }) =>
      all
        ? client.invalidateQueries({
            predicate: (q) =>
              q.queryKey[0] === EVERY[0] || q.queryKey[2] === "writes" || q.queryKey[2] === "permissions",
          })
        : Promise.all([
            client.invalidateQueries({ queryKey: toolKeys.writes(id) }),
            client.invalidateQueries({ queryKey: toolKeys.allPermissions(id) }),
            client.invalidateQueries({ queryKey: EVERY }),
          ]),
  })
}
