import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { addCommunityTools } from "@/domain/catalog"
import { platform } from "@/platform/bridge"
import { OFFICIAL_GTHB } from "@/platform/mock-community"
import type { SignInEvent } from "@/platform/signin-schemas"
import { useOnboarding } from "@/shared/onboarding-store"
import { useSignIn } from "@/shared/signin-store"
import { reduceMotion } from "@/testing/motion"
import { act, render, screen, within } from "@/testing/render"
import { SignInDialog } from "./SignInDialog"

let send: (e: SignInEvent) => void = () => undefined
const pending: (() => void)[] = []
const DEVICE = "https://github.com/login/device"
const INSTALL = "https://github.com/apps/wirecat-app/installations/new"

beforeEach(() => {
  reduceMotion()
  useOnboarding.setState({ open: false })
  addCommunityTools([{ source: "official", entry: OFFICIAL_GTHB }])
  vi.spyOn(platform, "signIn").mockImplementation((_id, _method, _profile, onEvent) => {
    send = (e) => act(() => onEvent(e))
    return new Promise((resolve) => pending.push(resolve))
  })
  vi.spyOn(platform, "signInStop").mockResolvedValue()
})

afterEach(async () => {
  for (let round = 0; round < 5; round++) {
    for (const end of pending.splice(0)) end()
    await act(() => new Promise((done) => setTimeout(done, 0)))
  }
  act(() => useSignIn.getState().close())
  vi.restoreAllMocks()
})

/** gthb's run under `--json`, as cli-core 3.14.5 prints it: the page, then the code with the page as `url`. */
const showCode = () => {
  send({ event: "openUrl", url: DEVICE, purpose: "Enter the sign-in code on GitHub's page" })
  send({
    event: "pairingCode",
    code: "WDJB-MJHT",
    place: `Open ${DEVICE} and enter it there`,
    expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    url: DEVICE,
  })
}

async function startApp(owner?: string) {
  render(<SignInDialog />)
  act(() => useSignIn.getState().start("gthb", "work"))
  const dialog = screen.getByRole("dialog", { name: "Sign in to GitHub" })
  const install = within(dialog).getByRole("button", { name: "Install WireCat App" })
  expect(install).toHaveAttribute("data-external-href", INSTALL)
  if (owner) await userEvent.type(within(dialog).getByLabelText(/Account or organization \(optional\)/), owner)
  await userEvent.click(within(dialog).getByRole("button", { name: "Start sign-in" }))
  await vi.waitFor(() => expect(platform.signIn).toHaveBeenCalled())
  return dialog
}

describe("signing in to GitHub with WireCat App's code", () => {
  it("runs without an owner unless one is typed, and shows the code beside GitHub's page", async () => {
    const dialog = await startApp()
    expect(platform.signIn).toHaveBeenCalledWith("gthb", "app", "work", expect.any(Function), {})
    showCode()
    expect(within(dialog).getByText("WDJB-MJHT")).toBeInTheDocument()
    expect(within(dialog).getByText(/Enter this code on github.com/)).toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "Open github.com" })).toHaveAttribute(
      "data-external-href",
      DEVICE,
    )
    expect(within(dialog).getByRole("button", { name: "Copy the code" })).toBeInTheDocument()
    expect(within(dialog).getByText(/The code works for 15 more minutes/)).toBeInTheDocument()
    expect(within(dialog).queryByText(/on the phone/)).not.toBeInTheDocument()
  })

  it("passes an owner typed in the plan", async () => {
    await startApp("octo-org")
    expect(platform.signIn).toHaveBeenCalledWith("gthb", "app", "work", expect.any(Function), { owner: "octo-org" })
  })

  it("lists the owners the app is on, picks none, and runs again for the one chosen", async () => {
    const dialog = await startApp()
    showCode()
    send({
      event: "failed",
      code: "validation_error",
      reason: "github.owner-choice",
      message: "WireCat App reads octo-org, octo-owner; a profile reads one owner",
      details: { owners: ["octo-org", "octo-owner"], page: null },
    })
    expect(within(dialog).getByText("WireCat App is installed on more than one account.")).toBeInTheDocument()
    const choices = within(dialog).getAllByRole("radio")
    expect(choices.map((c) => (c as HTMLInputElement).checked)).toEqual([false, false])
    expect(within(dialog).queryByRole("button", { name: "Try again" })).not.toBeInTheDocument()
    expect(within(dialog).queryByText(/octo-org, octo-owner/)).not.toBeInTheDocument()
    expect(within(dialog).queryByRole("button", { name: /report/i })).not.toBeInTheDocument()
    await vi.waitFor(() => expect(document.activeElement).toBe(choices[0]))
    await userEvent.click(within(dialog).getByRole("button", { name: "Continue with this one" }))
    expect(within(dialog).getByText("Choose an account or organization first.")).toBeInTheDocument()
    expect(platform.signIn).toHaveBeenCalledTimes(1)
    await userEvent.click(within(dialog).getByLabelText("octo-owner"))
    await userEvent.click(within(dialog).getByRole("button", { name: "Continue with this one" }))
    await vi.waitFor(() => expect(platform.signIn).toHaveBeenCalledTimes(2))
    expect(platform.signIn).toHaveBeenLastCalledWith("gthb", "app", "work", expect.any(Function), {
      owner: "octo-owner",
    })
  })

  it("links WireCat App's install page when the app is on no account", async () => {
    const dialog = await startApp()
    showCode()
    send({
      event: "failed",
      code: "permission_error",
      reason: "github.app-not-installed",
      message: "WireCat App is not installed on any account you can read",
      details: { owners: [], page: INSTALL },
    })
    expect(within(dialog).getByText("WireCat App is not installed where this sign-in can read.")).toBeInTheDocument()
    const install = within(dialog).getByRole("button", { name: "Install WireCat App" })
    expect(install).toHaveAttribute("data-external-href", INSTALL)
  })

  it("says the code expired, and offers a new one", async () => {
    const dialog = await startApp()
    showCode()
    send({ event: "failed", code: "timeout", reason: "oauth.timeout", message: "GitHub sign-in timed out" })
    expect(within(dialog).getByText("The code expired before it was entered.")).toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "Show a new code" })).toBeInTheDocument()
  })
})

describe("signing in to GitHub with a token", () => {
  it("needs the owner beside the token, and sends the token only as stdin", async () => {
    render(<SignInDialog />)
    act(() => {
      useSignIn.getState().start("gthb", "work")
      useSignIn.setState({ method: "token" })
    })
    const dialog = screen.getByRole("dialog", { name: "Sign in to GitHub" })
    expect(within(dialog).getByRole("button", { name: "Use WireCat App instead" })).toBeInTheDocument()
    await userEvent.type(within(dialog).getByLabelText("Token"), "github_pat_example")
    await userEvent.click(within(dialog).getByRole("button", { name: "Start sign-in" }))
    expect(within(dialog).getByText("Type the account or organization first.")).toBeInTheDocument()
    expect(platform.signIn).not.toHaveBeenCalled()
    await userEvent.type(within(dialog).getByLabelText("Account or organization"), "octo org")
    await userEvent.click(within(dialog).getByRole("button", { name: "Start sign-in" }))
    expect(within(dialog).getByText(/Type the name as GitHub shows it/)).toBeInTheDocument()
    await userEvent.clear(within(dialog).getByLabelText("Account or organization"))
    await userEvent.type(within(dialog).getByLabelText("Account or organization"), "octo-org")
    await userEvent.click(within(dialog).getByRole("button", { name: "Start sign-in" }))
    await vi.waitFor(() =>
      expect(platform.signIn).toHaveBeenCalledWith("gthb", "token", "work", expect.any(Function), {
        owner: "octo-org",
        password: "github_pat_example",
      }),
    )
  })
})
