import type { MerEllerMindreCategory } from "../data/types"

const tall = new Intl.NumberFormat("nb-NO")
const tallEn = new Intl.NumberFormat("en-GB")

/** Formats a Mer eller Mindre value. Norwegian is the default and stays as before; English uses "1,234", "8.3", "2.4m", "1.5bn". */
export function formaterVerdi(verdi: number, format: MerEllerMindreCategory["format"], sprak: "no" | "en" = "no") {
  const en = sprak === "en"
  const lokal = en ? "en-GB" : "nb-NO"
  const heltall = en ? tallEn : tall
  switch (format) {
    case "year":
      return String(verdi)
    case "decimal":
      return verdi.toLocaleString(lokal, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    case "integer":
      return heltall.format(Math.round(verdi))
    case "compact": {
      const abs = Math.abs(verdi)
      const kort = (n: number, ord: string) =>
        `${n.toLocaleString(lokal, { maximumFractionDigits: n < 10 ? 1 : 0 })}${en ? "" : " "}${ord}`
      if (abs >= 1e9) return kort(verdi / 1e9, en ? "bn" : "mrd.")
      if (abs >= 1e6) return kort(verdi / 1e6, en ? "m" : "mill.")
      if (abs >= 1e4) return heltall.format(Math.round(verdi))
      if (abs >= 10) return heltall.format(Math.round(verdi))
      return verdi.toLocaleString(lokal, { maximumSignificantDigits: 2 })
    }
  }
}
