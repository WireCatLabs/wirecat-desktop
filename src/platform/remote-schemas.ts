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

/** The box itself: its version, and whether the keyring its tools keep their sign-ins in is open (`remote::status`). */
export const RemoteBoxSchema = v.object({
  version: v.string(),
  keyring: v.fallback(v.picklist(["unlocked", "locked", "absent", "unknown"]), "unknown"),
  credentialStorage: v.nullable(v.string()),
})

export type BoxStatus = v.InferOutput<typeof RemoteBoxSchema>
