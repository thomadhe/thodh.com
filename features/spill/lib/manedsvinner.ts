// The monthly winner celebration on the front page: who won last month, and when to show it.

/** "2026-11" for any day in December 2026. */
export function forrigeManed(iDag: string) {
  const [aar, mnd] = iDag.slice(0, 7).split("-").map(Number)
  return mnd === 1 ? `${aar - 1}-12` : `${aar}-${String(mnd - 1).padStart(2, "0")}`
}

/** The winner pops up during the first week of a month. */
export const FEIRINGSDAGER = 7

export function erFeiringsuke(iDag: string) {
  return Number(iDag.slice(8, 10)) <= FEIRINGSDAGER
}

const MANEDER_NB = ["januar", "februar", "mars", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "desember"]
const MANEDER_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

export function manedsnavn(maned: string, sprak: "no" | "en" = "no") {
  const i = Number(maned.slice(5, 7)) - 1
  return (sprak === "en" ? MANEDER_EN : MANEDER_NB)[i] ?? maned
}
