// Emovi helpers safe for client and server: the hint texts and their English versions.

/** Genre names in the film list (Norwegian) → English. */
export const SJANGER_EN: Record<string, string> = {
  action: "action",
  animasjon: "animation",
  biografi: "biography",
  drama: "drama",
  eventyr: "adventure",
  fantasy: "fantasy",
  komedie: "comedy",
  krig: "war",
  krim: "crime",
  musikal: "musical",
  romantikk: "romance",
  "sci-fi": "sci-fi",
  skrekk: "horror",
  thriller: "thriller",
  western: "western",
}

type HintFilm = { aar: number; regi: string; skuespillere: readonly string[]; sjanger: string }

/** Hint `nr` (1–3) as the server sends it: year, then director and leads, then genre. */
export function hintTekst(film: HintFilm, nr: number) {
  if (nr === 1) return `Fra ${film.aar}`
  if (nr === 2) return `${film.regi} (regi) · ${film.skuespillere.join(", ")}`
  return `Sjanger: ${film.sjanger}`
}

/**
 * English version of a hint from `hintTekst`. Hints are saved as the Norwegian text, so translating on the
 * client keeps old saves and the server unchanged and works when the reader switches language mid-game.
 */
export function hintPaEngelsk(tekst: string) {
  const aar = tekst.match(/^Fra (\d{4})$/)
  if (aar) return `From ${aar[1]}`
  const sjanger = tekst.match(/^Sjanger: (.+)$/)
  if (sjanger) return `Genre: ${SJANGER_EN[sjanger[1]] ?? sjanger[1]}`
  const regi = tekst.match(/^(.+) \(regi\) · (.+)$/)
  if (regi) return `${regi[1].replaceAll(" og ", " and ")} (director) · ${regi[2]}`
  return tekst
}
