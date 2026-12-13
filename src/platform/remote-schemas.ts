import * as v from "valibot"

/**
 * Another computer's answers (`remote.rs`). Its Desktop may be another version than this one, so its answers are
 * checked here, where a local answer is trusted to the generated types.
 */
const InstallSchema = v.object({
  path: v.string(),
  version: v.nullable(v.string()),
  manager: v.string(),
  problem: v.nullable(v.string()),
})

export const RemoteToolsSchema = v.array(
  v.object({ id: v.string(), installs: v.array(InstallSchema), switchFrom: v.nullable(v.string()) }),
)

export const RemoteProfilesSchema = v.nullable(
  v.array(v.object({ name: v.string(), signedIn: v.nullable(v.boolean()) })),
)

export const RemoteDiagnosisSchema = v.object({
  command: v.string(),
  exitCode: v.nullable(v.number()),
  durationMs: v.number(),
  report: v.nullable(v.unknown()),
  stderr: v.string(),
})

/**
 * What a tool's timer on the box starts with (`remote::timers`): the keyring setting of the box's systemd user manager
 * and whether its user lingers. `null` when systemd did not answer; missing from a box older than schedules there.
 */
const TimersSchema = v.nullable(
  v.object({ credentialStorage: v.nullable(v.string()), linger: v.nullable(v.boolean()) }),
)

/** The box itself: its version, and whether the keyring its tools keep their sign-ins in is open (`remote::status`). */
export const RemoteBoxSchema = v.object({
  version: v.string(),
  keyring: v.fallback(v.picklist(["unlocked", "locked", "absent", "unknown"]), "unknown"),
  credentialStorage: v.nullable(v.string()),
  timers: v.optional(TimersSchema),
})

/** Why the box refuses a new schedule, as `remote::timer_refusal` decides; null when it would take one. */
export function timersProblem(status: BoxStatus | null): "notimers" | "files" | "nolinger" | null {
  if (!status || status.timers === undefined) return null
  if (status.timers === null) return "notimers"
  if (status.timers.credentialStorage !== "keyring") return "files"
  return status.timers.linger === false ? "nolinger" : null
}

export type BoxStatus = v.InferOutput<typeof RemoteBoxSchema>

const SpaceSchema = v.nullable(v.object({ available: v.number(), total: v.number() }))

/**
 * The box itself (`box_health::health`): each field is null where its program is missing or did not answer. `canJoin`
 * is false while NetworkManager asks polkit for a password nobody can type (no wirecat-box package yet).
 */
export const BoxHealthSchema = v.object({
  temperatureC: v.nullable(v.number()),
  memory: SpaceSchema,
  disk: SpaceSchema,
  uptimeS: v.nullable(v.number()),
  tailscale: v.nullable(v.boolean()),
  upgrades: v.nullable(v.number()),
  wifi: v.nullable(
    v.object({
      networks: v.array(v.object({ ssid: v.string(), signal: v.number(), security: v.string(), active: v.boolean() })),
      canJoin: v.nullable(v.boolean()),
    }),
  ),
})

export type BoxHealth = v.InferOutput<typeof BoxHealthSchema>
