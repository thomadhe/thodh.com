import type { Land } from "./geografi"
import { egenskaper } from "./geografi-egenskaper"

// Havet's categories, outside the server module so tests can check every one has English text.
// The order matters: the daily shuffle runs over this list.

export type Kategori = {
  id: string
  navn: string
  regel: string
  navnEn: string
  regelEn: string
  ikon: string
  poeng: (l: Land) => number
}

const e = (l: Land) => egenskaper[l.id]
const ja = (b: boolean | null | undefined) => (b ? 100 : 0)
const tak = (n: number) => Math.max(0, Math.min(100, Math.round(n)))

export const KATEGORIER: Kategori[] = [
  { id: "naboer", navn: "Naboer", regel: "10 poeng per naboland", navnEn: "Neighbours", regelEn: "10 points per neighbouring country", ikon: "🤝", poeng: (l) => tak(l.naboer.length * 10) },
  { id: "skog", navn: "Skog", regel: "1 poeng per prosent skog", navnEn: "Forest", regelEn: "1 point per percent forest", ikon: "🌲", poeng: (l) => tak(e(l).skogProsent) },
  { id: "ol", navn: "OL-medaljer", regel: "1 poeng per medalje (maks 100)", navnEn: "Olympic medals", regelEn: "1 point per medal (max 100)", ikon: "🏅", poeng: (l) => tak(e(l).olMedaljer) },
  { id: "hdi", navn: "Utvikling", regel: "HDI × 100", navnEn: "Development", regelEn: "HDI × 100", ikon: "📈", poeng: (l) => tak((e(l).hdi ?? 0) * 100) },
  { id: "folk", navn: "Folketall", regel: "1 poeng per million innbyggere", navnEn: "Population", regelEn: "1 point per million people", ikon: "👥", poeng: (l) => tak(l.befolkning / 1e6) },
  { id: "areal", navn: "Størrelse", regel: "1 poeng per 20 000 km²", navnEn: "Size", regelEn: "1 point per 20,000 km²", ikon: "📐", poeng: (l) => tak(l.areal / 20000) },
  { id: "kyst", navn: "Kystlinje", regel: "1 poeng per 100 km kyst", navnEn: "Coastline", regelEn: "1 point per 100 km of coast", ikon: "🌊", poeng: (l) => tak(e(l).kystKm / 100) },
  { id: "fjell", navn: "Fjell", regel: "1 poeng per 50 høydemeter (høyeste punkt)", navnEn: "Mountains", regelEn: "1 point per 50 m of height (highest point)", ikon: "⛰️", poeng: (l) => tak(e(l).hoyestePunktM / 50) },
  { id: "rik", navn: "Rikdom", regel: "1 poeng per 1000 dollar BNP per innbygger", navnEn: "Wealth", regelEn: "1 point per $1,000 GDP per person", ikon: "💰", poeng: (l) => tak((e(l).bnpPerInnbygger ?? 0) / 1000) },
  { id: "alder", navn: "Levealder", regel: "1 poeng per år forventet levealder", navnEn: "Life expectancy", regelEn: "1 point per year of life expectancy", ikon: "🧓", poeng: (l) => tak(e(l).levealder ?? 0) },
  { id: "innland", navn: "Innlandsstat", regel: "100 poeng uten kyst", navnEn: "Landlocked", regelEn: "100 points with no coast", ikon: "🏔️", poeng: (l) => ja(e(l).innlandsstat) },
  { id: "dyr", navn: "Dyr i flagget", regel: "100 poeng hvis flagget har et dyr", navnEn: "Animal on the flag", regelEn: "100 points if the flag has an animal", ikon: "🦅", poeng: (l) => ja(e(l).flaggDyr) },
  { id: "stjerne", navn: "Stjerne i flagget", regel: "100 poeng hvis flagget har en stjerne", navnEn: "Star on the flag", regelEn: "100 points if the flag has a star", ikon: "⭐", poeng: (l) => ja(e(l).flaggStjerne) },
  { id: "tropene", navn: "Tropene", regel: "100 poeng hvis noe av landet ligger i tropene", navnEn: "Tropics", regelEn: "100 points if any of it is in the tropics", ikon: "🌴", poeng: (l) => ja(e(l).tropene) },
  { id: "ild", navn: "Ildringen", regel: "100 poeng i Stillehavets ildring", navnEn: "Ring of Fire", regelEn: "100 points on the Pacific Ring of Fire", ikon: "🌋", poeng: (l) => ja(e(l).ildringen) },
  { id: "monarki", navn: "Kongehus", regel: "100 poeng for monarki", navnEn: "Royals", regelEn: "100 points for a monarchy", ikon: "👑", poeng: (l) => ja(e(l).monarki) },
  { id: "eu", navn: "EU", regel: "100 poeng for EU-medlem", navnEn: "EU", regelEn: "100 points for an EU member", ikon: "🏛️", poeng: (l) => ja(e(l).eu) },
  { id: "nato", navn: "NATO", regel: "100 poeng for NATO-medlem", navnEn: "NATO", regelEn: "100 points for a NATO member", ikon: "🛡️", poeng: (l) => ja(e(l).nato) },
  { id: "venstre", navn: "Venstrekjøring", regel: "100 poeng hvis de kjører på venstre side", navnEn: "Drive on the left", regelEn: "100 points if they drive on the left", ikon: "🚗", poeng: (l) => ja(e(l).venstrekjoring) },
  { id: "samveldet", navn: "Samveldet", regel: "100 poeng for medlem av Samveldet", navnEn: "Commonwealth", regelEn: "100 points for a Commonwealth member", ikon: "🤴", poeng: (l) => ja(e(l).samveldet) },
  { id: "metro", navn: "T-bane", regel: "100 poeng hvis landet har T-bane", navnEn: "Metro", regelEn: "100 points if it has a metro", ikon: "🚇", poeng: (l) => ja(e(l).metro) },
  { id: "olvert", navn: "OL-vert", regel: "100 poeng hvis landet har arrangert OL", navnEn: "Olympic host", regelEn: "100 points if it has hosted the Olympics", ikon: "🏟️", poeng: (l) => ja(e(l).harArrangertOL) },
]

/** Yes/no categories (100 or 0 points); the rest score on a scale. */
export const erJaNei = (k: Pick<Kategori, "regel">) => k.regel.startsWith("100")
