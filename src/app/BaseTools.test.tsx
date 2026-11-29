import userEvent from "@testing-library/user-event"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { useBasePrompt } from "@/features/tools/BaseTools"
import { platform } from "@/platform/bridge"
import { useOnboarding } from "@/shared/onboarding-store"
import { useTools } from "@/shared/tools-store"
import { loadPages } from "@/testing/pages"
import { render, screen, waitFor, within } from "@/testing/render"
import { App } from "./App"

beforeAll(loadPages)

const prompt = () => screen.findByRole("region", { name: "Install the base set" })

function fromMemo() {
  const detect = platform.detectTools.bind(platform)
  vi.spyOn(platform, "detectTools").mockImplementation(async (fresh) =>
    (await detect(fresh)).map((t) =>
      t.id === "memo" ? { ...t, installs: [], switchFrom: "memo" } : t.id === "files" ? { ...t, installs: [] } : t,
    ),
  )
}

function freshComputer() {
  const detect = platform.detectTools.bind(platform)
  vi.spyOn(platform, "detectTools").mockImplementation(async (fresh) =>
    (await detect(fresh)).map((t) => ({ ...t, installs: [], switchFrom: null })),
  )
}

describe("the base set on a computer already set up", () => {
  beforeEach(() => {
    useOnboarding.setState({ status: "done", open: false })
    useBasePrompt.setState({ closed: false })
    useTools.setState({ sessions: {} })
  })
  afterEach(() => vi.restoreAllMocks())

  it("offers the missing Files checked, and installs it only on the owner's click", async () => {
    const install = vi.spyOn(platform, "install").mockResolvedValue()
    const user = userEvent.setup()
    render(<App />)

    const box = await prompt()
    expect(install).not.toHaveBeenCalled()
    expect(within(box).getByRole("checkbox", { name: /Files/ })).toBeChecked()
    expect(within(box).queryByRole("checkbox", { name: /wcat/ })).not.toBeInTheDocument()
    await user.click(within(box).getByRole("button", { name: "Install 1 tool" }))
    await waitFor(() => expect(install).toHaveBeenCalledWith("files", expect.any(Function)))
    await waitFor(() => expect(screen.queryByRole("region", { name: "Install the base set" })).not.toBeInTheDocument())
  })

  it("asks once: after Not now it stays away for the session", async () => {
    const install = vi.spyOn(platform, "install").mockResolvedValue()
    const user = userEvent.setup()
    const { unmount } = render(<App />)
    await user.click(within(await prompt()).getByRole("button", { name: "Not now" }))
    await waitFor(() => expect(screen.queryByRole("region", { name: "Install the base set" })).not.toBeInTheDocument())
    unmount()

    render(<App />)
    await useTools.getState().refresh()
    expect(screen.queryByRole("region", { name: "Install the base set" })).not.toBeInTheDocument()
    expect(install).not.toHaveBeenCalled()
  })

  it("offers both to someone coming from memo, and installs only what stays checked", async () => {
    fromMemo()
    const install = vi.spyOn(platform, "install").mockResolvedValue()
    const user = userEvent.setup()
    render(<App />)

    const box = await screen.findByRole("region", { name: "memo is replaced by wcat and Files" })
    expect(box).toHaveTextContent("memo gets no more updates")
    const wcat = within(box).getByRole("checkbox", { name: /wcat/ })
    expect(wcat).toBeChecked()
    expect(wcat.closest("label")).toHaveTextContent("replaces memo")
    await user.click(within(box).getByRole("checkbox", { name: /Files/ }))
    await user.click(within(box).getByRole("button", { name: "Install 1 tool" }))
    await waitFor(() => expect(install).toHaveBeenCalledWith("memo", expect.any(Function)))
    expect(install).not.toHaveBeenCalledWith("files", expect.any(Function))
  })

  it("is not shown while the first-run setup is open: the setup offers the base set itself", async () => {
    freshComputer()
    useTools.setState({ installs: {}, switchFrom: {} })
    useOnboarding.setState({ status: "new", open: true, step: "choose" })
    render(<App />)

    expect(await screen.findByRole("checkbox", { name: /^Files ?wcat-files/ })).toBeChecked()
    expect(screen.getByRole("checkbox", { name: /^wcat ?wcat-wirecat/ })).toBeChecked()
    expect(screen.getByRole("button", { name: "Install 2 tools" })).toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "Install the base set" })).not.toBeInTheDocument()
  })
})
