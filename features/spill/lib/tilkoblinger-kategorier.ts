import { land, type Land } from "./geografi"
import { KONTINENT_EN, SPRAK_EN } from "./geografi-en"
import { egenskaper, HAV_EN } from "./geografi-egenskaper"

// The categories for Tilkoblinger's category days, outside the server module so tests can check every one has
// English text. The order matters: the daily shuffle runs over this list.

export type Kategori = {
  id: string
  navn: string
  navnEn: string
  familie: string
  niva: 1 | 2 | 3 | 4
  passer: (l: Land) => boolean
  /**
   * Name categories are judged on the Norwegian names. `passerEn` says whether a country fits by its English name;
   * when a day's group doesn't hold in English, the English label is `navnEnNorsk` instead.
   */
  passerEn?: (l: Land) => boolean
  navnEnNorsk?: string
}

const e = (l: Land) => egenskaper[l.id]
const navnet = (l: Land) => l.navn.toLowerCase()

const KONTINENTER = ["Europa", "Asia", "Afrika", "Nord-Amerika", "Sør-Amerika", "Oseania"] as const
const HAV = ["Middelhavet", "Karibhavet", "Østersjøen", "Svartehavet", "Rødehavet", "Persiabukta", "Sørkinahavet"] as const
const SPRAK = ["spansk", "fransk", "portugisisk", "arabisk", "engelsk", "tysk", "russisk"] as const
const NABOER = ["CN", "DE", "RU", "BR", "FR", "IN", "TR", "SA", "ZA", "AT", "TZ", "CD", "SD"]

export const kategorier: Kategori[] = [
  ...KONTINENTER.map((k): Kategori => ({ id: `kont-${k}`, navn: `Ligger i ${k}`, navnEn: `In ${KONTINENT_EN[k]}`, familie: "kontinent", niva: 1, passer: (l) => l.kontinent === k })),
  ...NABOER.map((id): Kategori => {
    const nabo = land.find((l) => l.id === id)!
    return { id: `nabo-${id}`, navn: `Grenser til ${nabo.navn}`, navnEn: `Borders ${nabo.en}`, familie: "nabo", niva: 2, passer: (l) => l.naboer.includes(id) }
  }),
  ...HAV.map((h): Kategori => ({ id: `hav-${h}`, navn: `Kyst mot ${h}`, navnEn: `Coast on the ${HAV_EN[h]}`, familie: "hav", niva: 2, passer: (l) => e(l).hav.includes(h) })),
  ...SPRAK.map((s): Kategori => ({
    id: `sprak-${s}`,
    navn: `${s[0].toUpperCase()}${s.slice(1)} er offisielt språk`,
    navnEn: `${SPRAK_EN[s]} is an official language`,
    familie: "sprak",
    niva: 2,
    passer: (l) => e(l).spraak.includes(s),
  })),
  { id: "flagg-stjerne", navn: "Stjerne i flagget", navnEn: "Star on the flag", familie: "flagg", niva: 2, passer: (l) => e(l).flaggStjerne },
  { id: "flagg-mane", navn: "Måne i flagget", navnEn: "Moon on the flag", familie: "flagg", niva: 3, passer: (l) => e(l).flaggManeHalvmane },
  { id: "flagg-dyr", navn: "Dyr i flagget", navnEn: "Animal on the flag", familie: "flagg", niva: 3, passer: (l) => e(l).flaggDyr },
  { id: "flagg-kors", navn: "Kors i flagget", navnEn: "Cross on the flag", familie: "flagg", niva: 2, passer: (l) => e(l).flaggKors },
  { id: "flagg-rodhvit", navn: "Flagget er bare rødt og hvitt", navnEn: "Flag is only red and white", familie: "flagg", niva: 3, passer: (l) => e(l).flaggFarger.length === 2 && e(l).flaggFarger.includes("rød") && e(l).flaggFarger.includes("hvit") },
  { id: "flagg-vertikal", navn: "Loddrette striper i flagget", navnEn: "Vertical stripes on the flag", familie: "flagg", niva: 3, passer: (l) => e(l).flaggVertikaleStriper },
  { id: "innland", navn: "Uten kyst", navnEn: "Landlocked", familie: "geo", niva: 2, passer: (l) => e(l).innlandsstat },
  { id: "oy", navn: "Øyland", navnEn: "Island nation", familie: "geo", niva: 2, passer: (l) => e(l).oy },
  { id: "ekvator", navn: "Ekvator går gjennom landet", navnEn: "The equator runs through it", familie: "geo", niva: 3, passer: (l) => e(l).ekvator },
  { id: "ildringen", navn: "Ligger i Ildringen", navnEn: "On the Ring of Fire", familie: "geo", niva: 4, passer: (l) => e(l).ildringen },
  { id: "monarki", navn: "Har kongehus", navnEn: "Has a royal family", familie: "politikk", niva: 3, passer: (l) => e(l).monarki },
  { id: "venstre", navn: "Kjører på venstre side", navnEn: "Drives on the left", familie: "politikk", niva: 3, passer: (l) => e(l).venstrekjoring },
  { id: "sovjet", navn: "Var en del av Sovjetunionen", navnEn: "Was part of the Soviet Union", familie: "politikk", niva: 2, passer: (l) => e(l).tidligereSovjet },
  { id: "samveldet", navn: "Med i Samveldet", navnEn: "In the Commonwealth", familie: "politikk", niva: 3, passer: (l) => e(l).samveldet },
  { id: "nato", navn: "Med i NATO", navnEn: "In NATO", familie: "org", niva: 2, passer: (l) => e(l).nato },
  { id: "euro", navn: "Bruker euro", navnEn: "Uses the euro", familie: "org", niva: 1, passer: (l) => l.valuta.kode === "EUR" },
  { id: "dollar", navn: "Valutaen heter dollar", navnEn: "Currency called dollar", familie: "valuta", niva: 3, passer: (l) => /dollar/i.test(l.valuta.navn) && l.valuta.kode !== "EUR" },
  { id: "franc", navn: "Valutaen heter franc", navnEn: "Currency called franc", familie: "valuta", niva: 4, passer: (l) => /franc/i.test(l.valuta.navn) },
  {
    id: "stan",
    navn: "Navnet slutter på -stan",
    navnEn: "Name ends in -stan",
    navnEnNorsk: "Name ends in -stan (in Norwegian)",
    familie: "navn",
    niva: 1,
    passer: (l) => navnet(l).endsWith("stan"),
    passerEn: (l) => l.en.toLowerCase().endsWith("stan"),
  },
  {
    id: "fire",
    navn: "Navnet har fire bokstaver",
    navnEn: "Four-letter name",
    navnEnNorsk: "Four letters in Norwegian",
    familie: "navn",
    niva: 4,
    passer: (l) => /^[a-zæøå]{4}$/.test(navnet(l)),
    passerEn: (l) => /^[a-z]{4}$/.test(l.en.toLowerCase()),
  },
  {
    id: "samme-bokstav",
    navn: "Hovedstaden starter på samme bokstav",
    navnEn: "Capital starts with the same letter",
    navnEnNorsk: "Capital starts with the same letter (in Norwegian)",
    familie: "navn",
    niva: 4,
    passer: (l) => Boolean(l.hovedstad) && l.hovedstad[0].toLowerCase() === navnet(l)[0],
    passerEn: (l) => Boolean(l.hovedstadEn) && l.hovedstadEn[0].toLowerCase() === l.en[0].toLowerCase(),
  },
  { id: "ol", navn: "Har arrangert OL", navnEn: "Has hosted the Olympics", familie: "sport", niva: 3, passer: (l) => e(l).harArrangertOL },
  { id: "vm", navn: "Har vunnet fotball-VM", navnEn: "Has won the World Cup", familie: "sport", niva: 2, passer: (l) => e(l).harVunnetFotballVM },
  { id: "atom", navn: "Har atomvåpen", navnEn: "Has nuclear weapons", familie: "politikk", niva: 3, passer: (l) => e(l).atomvapen },
]
