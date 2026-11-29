import { linkTargetOf } from "@/domain/links"
import type { QuickHit } from "@/domain/quick-search"
import { openCard } from "@/features/clients"
import { openDocument } from "@/features/documents"
import { openTarget } from "@/features/links"
import { openPerson } from "@/features/people"
import { platform } from "@/platform/bridge"
import { openMeeting } from "@/shared/meeting-open"

/**
 * Takes the owner to a hit the way its own page opens it: a message or a mail in its conversation, a meeting, a
 * document or a CRM card on their pages, a person in Contacts, anything else at its own web address. False when the
 * hit has neither (or is a note, which the window reads itself), so the window keeps it; a browser that would not
 * start rejects, and the window says so.
 */
export async function openHit(hit: QuickHit): Promise<boolean> {
  const ref = hit.ref ?? ""
  switch (hit.way) {
    case "conversation":
      void openTarget(linkTargetOf(ref))
      return true
    case "meeting":
      openMeeting(ref, hit.title ?? "")
      return true
    case "document":
      openDocument(ref, hit.title ?? "")
      return true
    case "card":
      openCard(hit.kind === "lead" ? "lead" : "deal", ref)
      return true
    case "person":
      openPerson(ref)
      return true
    case "link":
      if (!hit.url) return false
      await platform.openUrl(hit.url)
      return true
    case "note":
    case "detail":
      return false
  }
}
