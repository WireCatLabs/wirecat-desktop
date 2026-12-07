import * as v from "valibot"

export const SignInEventSchema = v.variant("event", [
  v.object({
    event: v.literal("qr"),
    /** The tool's half-block drawing of the code; a login token while it is valid, so it is never logged. */
    text: v.string(),
    expiresAt: v.nullable(v.string()),
    scan: v.nullable(v.string()),
  }),
  v.object({
    event: v.literal("pairingCode"),
    code: v.string(),
    place: v.nullable(v.string()),
    expiresAt: v.nullable(v.string()),
    /** The page to enter the code on, for cli-core's device sign-in; `https://` only, checked in Rust. */
    url: v.optional(v.nullable(v.pipe(v.string(), v.url()))),
  }),
  v.object({ event: v.literal("openUrl"), url: v.pipe(v.string(), v.url()), purpose: v.nullable(v.string()) }),
  v.object({
    event: v.literal("needs"),
    field: v.string(),
    secret: v.boolean(),
    prompt: v.string(),
    hint: v.nullable(v.string()),
  }),
  v.object({ event: v.literal("note"), text: v.string() }),
  v.object({ event: v.literal("progress"), step: v.string(), message: v.nullable(v.string()) }),
  v.object({
    event: v.literal("done"),
    alreadyLinked: v.boolean(),
    received: v.nullable(v.object({ chats: v.number(), messages: v.number(), people: v.number() })),
  }),
  v.object({
    event: v.literal("failed"),
    message: v.string(),
    code: v.nullable(v.string()),
    reason: v.optional(v.nullable(v.string())),
    /** The accounts the refusal lists to pick from and the page that fixes it, each checked in Rust. */
    details: v.optional(
      v.nullable(v.object({ owners: v.array(v.string()), page: v.nullable(v.pipe(v.string(), v.url())) })),
    ),
  }),
  v.object({ event: v.literal("stopped") }),
])

export type SignInEvent = v.InferOutput<typeof SignInEventSchema>

/**
 * What the owner typed before the sign-in starts. Rust passes each only where the catalog's method names its flag;
 * the password goes in the variable the tool reads, never on the command line.
 */
export type SignInInputs = {
  address?: string
  /** An app password, or the whole stdin of a method marked `stdin` (b24's webhook address). */
  password?: string
  /** The text of the owner's own OAuth client JSON, written to a private file for the one run. */
  clientFile?: string
  /** The browser with the tool's own app, for a method whose new profile would otherwise ask a password. */
  oauth?: boolean
  /** A local application's portal and Application ID; its key goes in `password`, on stdin. */
  portal?: string
  appId?: string
  /** The site and the user name an application password belongs to; the password goes in `password`, on stdin. */
  site?: string
  login?: string
  /** The account or organization the sign-in reads, for a method that names cli-core's `--owner`. */
  owner?: string
  /** "Allow changes" was turned off: the method's `readOnly` words ask the provider for reading only. */
  readOnly?: boolean
}
