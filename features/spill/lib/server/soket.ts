import "server-only"

import { soketOppgaver, type SoketOppgave, type SoketVersjon } from "../../data/soket/oppgaver"
import { dagNummer, iRotasjon } from "../dag"

/** Today's search. Only the prompt and the word length go to the page; guesses are checked here. */
export function dagensSok(dato: string) {
  return iRotasjon(soketOppgaver, dagNummer(dato), "soket")
}

/**
 * The version being played. English is its own puzzle with a different answer, so unlike the other games
 * the client says which one it plays (anything but "en" is Norwegian, as before).
 */
export function soketVersjon(sok: SoketOppgave, sprak: unknown): SoketVersjon {
  return sprak === "en" ? sok.en : sok
}
