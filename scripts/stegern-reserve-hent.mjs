// Fetches the reserve names of 6/7-Stegern (features/spill/lib/server/stegern-slag.ts) from open data and writes them to
// features/spill/data/stegern-reserve/<file>.json. Run it by hand, never on Vercel.
//
//   node scripts/stegern-reserve-hent.mjs --raa <folder> museum tennisspiller   (no names: every file)
//
// <folder> holds the raw answers (<source>.json). A source already there is not fetched again, so a run that stops can be
// started again, and a changed rule needs no fetching. Delete a raw file to have it fetched anew. Keep it outside git.
// Kartverket's names come from the national file: see scripts/stegern-stedsnavn.mjs, which writes <folder>/stedsnavn.tsv.
//
// A new kind: add its source to KILDER here, its rules and prompts to SLAG in stegern-slag.ts, and run this. The rules
// for short names and tiers are applied when the shards are built (stegern-reserve-bygg.ts), not here.
//
// One row per thing, best known first: [shown name, English name if another, how well known it is, other names, places,
// tags]. Names, places and tags are split by "|". How well known is the number of Wikipedias that have it, where nothing
// else is said. The tags say which narrower prompts it answers (`Slag.krav`); the column is left out where there are none.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const rot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const args = process.argv.slice(2)
if (args[0] !== "--raa" || !args[1]) throw new Error("Bruk: node scripts/stegern-reserve-hent.mjs --raa <mappe> [fil ...]")
const RAA = path.resolve(args.splice(0, 2)[1])
const HODER = { "User-Agent": "wordlist-check/1.0" }
const vent = (ms) => new Promise((ok) => setTimeout(ok, ms))

async function hentTekst(url, valg = {}, forsok = 4) {
  for (let n = 1; ; n++) {
    try {
      const r = await fetch(url, { ...valg, headers: { ...HODER, ...valg.headers }, signal: AbortSignal.timeout(60_000) })
      const t = await r.text()
      if (!r.ok) throw new Error(`${r.status} ${t.slice(0, 300)}`)
      return t
    } catch (e) {
      if (n === forsok) throw e
      await vent(5000 * n)
    }
  }
}

// Wikidata through QLever (University of Freiburg), which answers in a second what query.wikidata.org times out on. It
// gives each client 600 seconds of query time an hour, so one query at a time, and none over all of Wikidata.
const PREFIKS = `PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX wikibase: <http://wikiba.se/ontology#> PREFIX schema: <http://schema.org/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> PREFIX skos: <http://www.w3.org/2004/02/skos/core#> `
/** The rows of a query: ids without their address, texts without quotes and language. */
async function sparql(query) {
  await vent(1500)
  const t = await hentTekst("https://qlever.dev/api/wikidata", { method: "POST", headers: { Accept: "text/tab-separated-values", "Content-Type": "application/sparql-query" }, body: PREFIKS + query })
  const verdi = (x) =>
    x.startsWith("<") ? x.slice(x.lastIndexOf("/") + 1, -1) : x.startsWith('"') ? x.slice(1, x.lastIndexOf('"')).replace(/\\(.)/g, (_, c) => (c === "t" || c === "n" ? " " : c)) : x
  return t.trimEnd().split("\n").slice(1).map((l) => l.split("\t").map(verdi))
}

const SPRAK = ["nb", "nn", "en", "sv", "mul"]
/**
 * Everything `hvor` binds to ?x that has a Norwegian article or at least `min` Wikipedias:
 * { id: { s: Wikipedias, no: its Norwegian article, l: { language: label }, a: [[language, alias]], e, t } }, where `e`
 * holds the labels of what property path `ekstra` leads to (the town an airport serves) and `t` the ids of what `merker`
 * does (its country).
 */
async function wikidata(hvor, { min = 0, ekstra, merker } = {}) {
  const valgt = `{ SELECT DISTINCT ?x WHERE { ${hvor} } } ?x wikibase:sitelinks ?s . OPTIONAL { ?ar schema:about ?x ; schema:isPartOf <https://no.wikipedia.org/> ; schema:name ?no } ${min ? `FILTER(?s >= ${min} || BOUND(?no))` : ""}`
  const ut = {}
  for (const [x, s, no] of await sparql(`SELECT ?x ?s ?no WHERE { ${valgt} }`)) ut[x] = { s: Number(s), no: no || "", l: {}, a: [], e: [], t: [] }
  const navn = (f, p) => SPRAK.map((g) => `{ ${f} @${g}@${p} ?n . BIND("${g}" AS ?g) }`).join(" UNION ")
  for (const [x, n, g] of await sparql(`SELECT ?x ?n ?g WHERE { ${valgt} ${navn("?x", "rdfs:label")} }`)) if (ut[x]) ut[x].l[g] = n
  for (const [x, n, g] of await sparql(`SELECT ?x ?n ?g WHERE { ${valgt} ${navn("?x", "skos:altLabel")} }`)) ut[x]?.a.push([g, n])
  if (ekstra) for (const [x, n, g] of await sparql(`SELECT ?x ?n ?g WHERE { ${valgt} ?x ${ekstra} ?p . ${navn("?p", "rdfs:label")} }`)) ut[x]?.e.push([g, n])
  if (merker) for (const [x, t] of await sparql(`SELECT DISTINCT ?x ?t WHERE { ${valgt} ?x ${merker} ?t }`)) ut[x]?.t.push(t)
  return ut
}

/** What each company is (English labels of its types), for `norskSelskap`. */
async function typer(hvor) {
  const ut = {}
  for (const [x, n] of await sparql(`SELECT DISTINCT ?x ?n WHERE { { SELECT DISTINCT ?x WHERE { ${hvor} } } ?x wdt:P31 ?t . ?t @en@rdfs:label ?n }`)) (ut[x] ??= []).push(n)
  return ut
}

let steder = null
/** Kartverket's places (scripts/stegern-stedsnavn.mjs): { knr, kommune, type, viktig (A–M), navn }. */
function stedsnavn() {
  return (steder ??= readFileSync(path.join(RAA, "stedsnavn.tsv"), "utf8")
    .trimEnd()
    .split("\n")
    .map((l) => l.split("\t"))
    .map(([knr, kommune, type, viktig, , , navn]) => ({ knr, kommune, type, viktig, navn: navn.split("|") })))
}

/** Kartverket's valley names: { name: { n: how many places, dalføre: whether one is a main valley } }. */
function daler() {
  const ut = {}
  for (const { type, navn } of stedsnavn()) {
    if (type !== "dal" && type !== "dalføre") continue
    for (const n of navn.filter((x) => /dal(?:en|e|ane|a)?$/.test(x))) {
      const d = (ut[n] ??= { n: 0, dalføre: false })
      d.n++
      d.dalføre ||= type === "dalføre"
    }
  }
  return ut
}

const rens = (n) => n.replace(/\s*\([^)]*\)/g, "").replace(/,.*$/, "").replace(/\|/g, " ").trim()
/** Names in Latin letters only, without repeats (upper and lower case count as one). */
function unike(navn, uten = []) {
  const sett = new Set(uten.map((n) => n.toLowerCase()))
  return navn.map(rens).filter((n) => /\p{Script=Latin}|\d/u.test(n) && !/[^\p{Script=Latin}\p{N}\p{P}\p{S}\s]/u.test(n) && !sett.has(n.toLowerCase()) && sett.add(n.toLowerCase()))
}

/**
 * Rows from Wikidata. `navnOk` may leave out names (codes and the like), `sted` keeps the names of `ekstra`, `andre` says
 * which languages' other names count, and `krav` gives a thing's tags (none: it is left out).
 */
function rader(ting, { navnOk = () => true, sted = false, andre = SPRAK, krav } = {}) {
  return Object.values(ting)
    .sort((a, b) => b.s - a.s)
    .flatMap((v) => {
      const labler = ["nb", "nn", "mul", "en", "sv"].map((g) => v.l[g]).filter(Boolean)
      const vis = unike(v.no ? [v.l.nb ?? v.no, v.no, ...labler] : labler)[0]
      const merker = krav?.(v)
      if (!vis || (krav && !merker.length)) return []
      const en = v.l.en ? unike([v.l.en], [vis])[0] : undefined
      const navn = unike([v.no ?? "", ...labler, ...v.a.filter(([g]) => andre.includes(g)).map((x) => x[1])], [vis, en ?? "", ""]).filter((n) => navnOk(n, v))
      return [[vis, en ?? "", v.s, navn.join("|"), sted ? unike(v.e.map((x) => x[1])).join("|") : "", ...(krav ? [merker.join("|")] : [])]]
    })
}
/** `rader` of people: only the names used here, so no nicknames in English. */
const folk = (ting, valg) => rader(ting, { andre: ["nb", "nn", "mul"], ...valg })
/** What of a source is known enough: `norsk` Wikipedias with a Norwegian article, `ellers` without, any from Norway. */
const kjent = (ting, norsk, ellers) => Object.fromEntries(Object.entries(ting).filter(([, v]) => v.t.includes(NORGE) || v.s >= (v.no ? norsk : ellers)))
const NORGE = "Q20"

const SELSKAP = "VALUES ?l { wdt:P17 wdt:P495 } ?x ?l wd:Q20 ; wdt:P31/wdt:P279* wd:Q4830453 ."
// A business by one of its types, and by none of these: Wikidata counts universities, dioceses and cups as enterprises.
const FIRMA = /business|company|enterprise|bank\b|brand|airline|brewery|publish|retail|shipping|record label|concern|newspaper|television|radio station|shipyard|holding|insurance|developer|operator|chain|firm|manufacturer|cooperative/i
const IKKE_FIRMA =
  /school|\bclub|municipality|sports? (?:team|competition|organi)|competition|part(?:y|ies)$|parish|diocese|circumscription|union|museum|directorate|government|parliament|association football|federation|choir|universit|college|academ|theatre|congregation|foundation|ministry|police|festival|event|archives?$|scout|hospital|health trust|building|cultural property|website|church|court|army|military|force|county|\bzoo|library|lodge|award|human$|housing coop|opera|ballet|program$|itinerary|voluntary|charit|religious/i

// Wikidata also gives cities and railway stations codes of their own: an airport is called one, or has an ICAO code.
const FLYPLASS = /lufthavn|lufthamn|flyplass|flyg?plats|air ?(?:port|field|base|strip|park|station)|aerodrome|aeropuerto|aéroport|flughafen|heliport|seaplane|jetport/i
function erFlyplass(v) {
  const navn = [...Object.values(v.l), ...v.a.map((x) => x[1])]
  return navn.some((n) => FLYPLASS.test(n) || /^[A-Z]{4}$/.test(n)) && !navn.some((n) => /hauptbahnhof|(?:railway|central|union) station|stasjon/i.test(n) && !FLYPLASS.test(n))
}

// Districts of Norway by municipality, for "et sted i ...". Where a district has no fixed border, the wider one.
const DISTRIKTER = {
  finnmark: (k) => k.knr.startsWith("56"),
  lofoten: /^(?:Vågan|Vestvågøy|Flakstad|Moskenes|Værøy|Røst)$/,
  osterdalen: /^(?:Folldal|Tynset|Tolga|Os|Alvdal|Rendalen|Stor-Elvdal|Åmot|Engerdal|Trysil|Elverum)$/,
  hardanger: /^(?:Ulvik|Eidfjord|Ullensvang|Kvam|Kvinnherad)$/,
  grenland: /^(?:Skien|Porsgrunn|Bamble|Siljan|Drangedal)$/,
  namdalen: /^(?:Namsos|Grong|Overhalla|Høylandet|Namsskogan|Røyrvik|Lierne|Nærøysund|Leka|Flatanger|Bindal)$/,
  haugalandet: /^(?:Haugesund|Karmøy|Tysvær|Bokn|Utsira|Vindafjord|Etne|Sveio)$/,
  lista: /^(?:Farsund|Lindesnes)$/,
  stavanger: /^Stavanger$/,
  gudbrandsdalen: /^(?:Dovre|Lesja|Skjåk|Lom|Vågå|Nord-Fron|Sel|Sør-Fron|Ringebu|Øyer|Gausdal|Lillehammer)$/,
  fosen: /^(?:Ørland|Åfjord|Indre Fosen|Osen)$/,
  solor: /^(?:Grue|Åsnes|Våler|Kongsvinger|Nord-Odal|Sør-Odal|Eidskog)$/,
}
// What people call a place: where they live first, then islands, fjords and what else is large enough to be known.
const BOSTED = /^(?:by|bydel|tettsted|tettsteddel|tettbebyggelse|bygdelagBygd|grend|boligfelt|landskapsområde|kommune|administrativBydel)$/
const NATUR = /^(?:øyISjø|øygruppeISjø|fjord|sundISjø|vågISjø|vikISjø|halvøy|halvøyISjø|nesISjø|dal|dalføre|innsjø|vann|vidde|fjellområde|fjell|foss|isbre|strandISjø|verneområde)$/
const ANLEGG = /^(?:alpinanlegg|fornøyelsespark|turisthytte|flyplass|severdighet|stasjon|fyrstasjon|museumGalleriBibliotek|idrettsanlegg)$/
const GARD = /^(?:gard|navnegard)$/
// In a city also its quays, parks, islets and crossings are places people know.
const I_BYEN = /^(?:kai|park|holmeISjø|øyISjø|vegkryss|torg|nesISjø)$/
const viktighet = (v) => v.charCodeAt(0) - 64
/** "A" to "M" as 1 to 13: a village is 8 (H) or more, a farm mostly 5 or 7. */
function norskeSteder() {
  const alle = stedsnavn()
  // A farm name found all over the country (Nygård, Bakken) says nothing about this district.
  const garder = new Map()
  for (const k of alle) if (GARD.test(k.type) || k.type === "bruk") for (const n of k.navn) garder.set(n, (garder.get(n) ?? new Set()).add(k.knr))
  // A town or municipality of the same name elsewhere is what people mean: Trondheim is no farm in Hardanger.
  const byer = new Map()
  for (const k of alle) if (/^(?:by|tettsted|kommune)$/.test(k.type) && k.viktig >= "I") for (const n of k.navn) byer.set(n, [...(byer.get(n) ?? []), k])
  const ut = new Map()
  const legg = (n, k, merke) => {
    if (n.length < 2 || /[,(\d]/.test(n) || !/^\p{Lu}/u.test(n)) return
    // A hill, valley or bay is less known than a village of the same importance.
    const v = Math.min(viktighet(k.viktig), NATUR.test(k.type) && k.viktig <= "H" ? 7 : 13)
    const r = ut.get(n) ?? { v: 0, andre: new Set(), merker: new Set() }
    if (v > r.v) r.v = v
    r.merker.add(merke)
    ut.set(n, r)
  }
  const distrikter = Object.entries(DISTRIKTER)
  for (const k of alle) {
    const by = k.type === "by" || k.type === "tettsted"
    if (by && k.knr.startsWith("50")) for (const n of k.navn) legg(n, k, "by-trondelag")
    if (by && /^(?:11|15|46)/.test(k.knr)) for (const n of k.navn) legg(n, k, "by-vestlandet")
    const v = viktighet(k.viktig)
    const bosted = BOSTED.test(k.type)
    const gard = GARD.test(k.type)
    // Nature from G (fjords, larger bays) and H (hills, valleys, lakes), in all of Finnmark only the largest.
    if (!(bosted || gard || (ANLEGG.test(k.type) && v >= 3) || (k.kommune === "Stavanger" && I_BYEN.test(k.type)) || (NATUR.test(k.type) && v >= (/ISjø$|^fjord$/.test(k.type) ? 7 : 8)))) continue
    for (const [id, d] of distrikter) {
      if (!(d instanceof RegExp ? d.test(k.kommune) : d(k)) || (id === "finnmark" && v < 9 && NATUR.test(k.type))) continue
      const her = (x) => (d instanceof RegExp ? d.test(x.kommune) : d(x))
      for (const n of k.navn) if ((bosted && v >= 8) || !byer.has(n) || byer.get(n).some(her)) if (!gard || garder.get(n).size <= 30) legg(k.type === "kommune" ? n.replace(/ kommune$/, "") : n, k, id)
    }
  }
  return [...ut].sort(([a, x], [b, y]) => y.v - x.v || (a < b ? -1 : 1)).map(([n, r]) => [n, "", r.v, "", "", [...r.merker].sort().join("|")])
}
/** Kartverket's names of one type from an importance on, as things the way `wikidata` gives them (`s`: known as `s` Wikipedias). */
function kartverket(type, fra, s) {
  const ut = {}
  for (const k of stedsnavn()) if (k.type === type && k.viktig >= fra) for (const n of k.navn) ut[`K${n}`] = { s, no: "", l: { nb: n }, a: [], e: [], t: [NORGE] }
  return ut
}
/** Several sources as one. A thing in two keeps the first; a Kartverket name Wikidata has too is left out. */
function samlet(...kilder) {
  const ut = {}
  const navn = new Set()
  for (const k of kilder) {
    for (const [id, v] of Object.entries(k)) {
      if (ut[id]) ut[id].t = [...new Set([...ut[id].t, ...v.t])]
      else if (!id.startsWith("K") || !navn.has(v.l.nb)) ut[id] = v
    }
    for (const v of Object.values(k)) for (const n of [v.no, ...Object.values(v.l)]) navn.add(n)
  }
  return ut
}

const yrke = (...q) => `VALUES ?o { ${q.map((x) => `wd:${x}`).join(" ")} } ?x wdt:P106 ?o .`
const type = (...q) => `VALUES ?o { ${q.map((x) => `wd:${x}`).join(" ")} } ?x wdt:P31/wdt:P279* ?o .`
const sjanger = (...q) => `VALUES ?o { ${q.map((x) => `wd:${x}`).join(" ")} } ?x wdt:P136 ?o . VALUES ?p { wd:Q5 wd:Q215380 wd:Q5741069 wd:Q9212979 wd:Q281643 wd:Q2088357 } ?x wdt:P31 ?p .`
// People by citizenship, things by country.
const BORGER = "wdt:P27"
const LAND = "wdt:P17"
const AMERIKA = ["Q30", "Q16", "Q96", "Q155", "Q414", "Q298", "Q739", "Q717", "Q419", "Q736", "Q750", "Q733", "Q77", "Q734", "Q730", "Q3769", "Q774", "Q783", "Q792", "Q811", "Q800", "Q804", "Q242", "Q241", "Q790", "Q786", "Q766"]
const EUROPA = ["Q20", "Q34", "Q35", "Q33", "Q189", "Q145", "Q27", "Q142", "Q183", "Q31", "Q55", "Q32", "Q39", "Q40", "Q38", "Q29", "Q45", "Q228", "Q347", "Q36", "Q213", "Q214", "Q28", "Q218", "Q219", "Q41", "Q222", "Q221", "Q224", "Q225", "Q403", "Q236", "Q1246", "Q215", "Q212", "Q184", "Q217", "Q191", "Q211", "Q37", "Q233", "Q237", "Q238", "Q235"]
const har = (v, liste) => liste.some((q) => v.t.includes(q))
const BYER = { "new-york": "Q60", paris: "Q90", barcelona: "Q1492", bergen: "Q26793" }
// Buildings and places people visit: structures, parks, squares, streets, quarters, statues.
const SEVERDIGHET = ["Q811979", "Q22698", "Q174782", "Q79007", "Q123705", "Q860861", "Q33506", "Q570116"]

const KILDER = {
  flyplass: {
    raa: { flyplass: () => wikidata("?x wdt:P238 ?i ; wdt:P31/wdt:P279* wd:Q1248784 .", { ekstra: "wdt:P931" }) },
    // Codes: only the three-letter ones (JFK), of large airports.
    lag: (r) => rader(Object.values(r.flyplass).filter(erFlyplass), { sted: true, navnOk: (n, v) => !/^[A-Z]{3,4}$/.test(n) || (n.length === 3 && v.s >= 30) }),
  },
  stadion: {
    raa: { stadion: () => wikidata("?x wdt:P31/wdt:P279* wd:Q483110 ; wikibase:sitelinks ?sl . FILTER(?sl>=2)") },
    lag: (r) => rader(r.stadion),
  },
  bilmodell: {
    raa: { bilmodell: () => wikidata("VALUES ?t { wd:Q3231690 wd:Q59773381 wd:Q850270 wd:Q10429667 } ?x wdt:P31 ?t ; wikibase:sitelinks ?sl . FILTER(?sl>=2)") },
    lag: (r) => rader(r.bilmodell),
  },
  "norsk-fotballspiller": {
    raa: { "norsk-fotballspiller": () => wikidata("?x wdt:P106 wd:Q937857 ; wdt:P27 wd:Q20 .") },
    lag: (r) => rader(r["norsk-fotballspiller"]),
  },
  "svensk-artist": {
    raa: {
      "svensk-band": () => wikidata("VALUES ?l { wdt:P495 wdt:P17 } ?x ?l wd:Q34 ; wdt:P31/wdt:P279* wd:Q215380 ."),
      "svensk-person": () =>
        wikidata("VALUES ?o { wd:Q177220 wd:Q639669 wd:Q488205 wd:Q2252262 wd:Q36834 wd:Q753110 wd:Q2865819 wd:Q183945 wd:Q130857 wd:Q855091 } ?x wdt:P106 ?o ; wdt:P27 wd:Q34 ; wikibase:sitelinks ?sl . FILTER(?sl>=2)"),
    },
    lag: (r) => rader({ ...r["svensk-band"], ...r["svensk-person"] }),
  },
  "norsk-selskap": {
    raa: { "norsk-selskap": () => wikidata(SELSKAP), "norsk-selskap-type": () => typer(SELSKAP) },
    lag: (r) =>
      rader(Object.fromEntries(Object.entries(r["norsk-selskap"]).filter(([q]) => (r["norsk-selskap-type"][q] ?? []).some((t) => FIRMA.test(t)) && !r["norsk-selskap-type"][q].some((t) => IKKE_FIRMA.test(t))))),
  },
  "norsk-dal": {
    raa: {},
    // No Wikipedias here: a main valley ("dalføre") counts 1, the rest 0.
    lag: () =>
      Object.entries(daler())
        .filter(([n]) => n.length >= 5 && !n.includes("|"))
        .sort(([a, x], [b, y]) => y.dalføre - x.dalføre || y.n - x.n || (a < b ? -1 : 1))
        .map(([n, v]) => [n, "", v.dalføre ? 1 : 0, "", ""]),
  },
  "norsk-sted": { raa: {}, lag: norskeSteder },
  etternavn: {
    // Statistics Norway's table 12891: last names 200 people or more have, with how many. From 300 it is common enough.
    raa: {
      "ssb-etternavn": async () =>
        JSON.parse(
          await hentTekst("https://data.ssb.no/api/v0/no/table/12891", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ query: [{ code: "Etternavn", selection: { filter: "all", values: ["*"] } }, { code: "Tid", selection: { filter: "item", values: ["2025"] } }], response: { format: "json-stat2" } }),
          }),
        ),
    },
    lag: ({ "ssb-etternavn": r }) => {
      const { index, label } = r.dimension.Etternavn.category
      return Object.entries(index)
        .map(([k, i]) => [label[k], "", r.value[i] ?? 0, "", ""])
        .filter((x) => x[2] >= 300)
        .sort((a, b) => b[2] - a[2])
    },
  },
  "norsk-handballspiller": { raa: { haandball: () => wikidata("?x wdt:P106 wd:Q12840545 ; wdt:P27 wd:Q20 .") }, lag: (r) => folk(r.haandball) },
  tennisspiller: { raa: { tennis: () => wikidata(yrke("Q10833314"), { min: 10, merker: BORGER }) }, lag: (r) => folk(kjent(r.tennis, 5, 14)) },
  syklist: { raa: { syklist: () => wikidata(yrke("Q2309784", "Q15117395", "Q19799599"), { min: 12, merker: BORGER }) }, lag: (r) => folk(kjent(r.syklist, 9, 18)) },
  golfspiller: { raa: { golf: () => wikidata(yrke("Q11303721"), { min: 8, merker: BORGER }) }, lag: (r) => folk(kjent(r.golf, 4, 10)) },
  bokser: { raa: { bokser: () => wikidata(yrke("Q11338576"), { min: 12, merker: BORGER }) }, lag: (r) => folk(kjent(r.bokser, 8, 16)) },
  friidrettsutover: { raa: { friidrett: () => wikidata(yrke("Q11513337"), { min: 15, merker: BORGER }) }, lag: (r) => folk(kjent(Object.fromEntries(Object.entries(r.friidrett).filter(([, v]) => v.s >= 2)), 14, 22)) },
  "utenlandsk-fotballspiller": {
    raa: { fotball: () => wikidata("?x wdt:P106 wd:Q937857 ; wikibase:sitelinks ?sl . FILTER(?sl >= 18)", { merker: BORGER }) },
    lag: (r) => folk(Object.fromEntries(Object.entries(r.fotball).filter(([, v]) => !v.t.includes(NORGE) && v.s >= (v.no ? 24 : 34)))),
  },
  rapper: { raa: { rapper: () => wikidata(yrke("Q2252262"), { min: 10, merker: BORGER }), hiphop: () => wikidata(sjanger("Q11401", "Q6010"), { min: 10, merker: "(wdt:P27|wdt:P495)" }) }, lag: (r) => rader(kjent(samlet(r.rapper, r.hiphop), 4, 14)) },
  filmkomponist: {
    raa: { filmkomponist: () => wikidata(yrke("Q1415090"), { min: 12, merker: BORGER }), filmmusikk: () => wikidata("{ SELECT ?x (COUNT(DISTINCT ?f) AS ?n) WHERE { ?f wdt:P86 ?x ; wdt:P31 wd:Q11424 . } GROUP BY ?x } FILTER(?n >= 3)", { min: 25, merker: BORGER }) },
    lag: (r) => folk(kjent(samlet(r.filmkomponist, r.filmmusikk), 6, 18)),
  },
  jazzmusiker: { raa: { jazz: () => wikidata(yrke("Q15981151"), { min: 12, merker: BORGER }), "jazz-sjanger": () => wikidata("?x wdt:P136 wd:Q8341 ; wdt:P31 wd:Q5 .", { min: 15, merker: "(wdt:P27|wdt:P495)" }) }, lag: (r) => rader(kjent(samlet(r.jazz, r["jazz-sjanger"]), 8, 18)) },
  countryartist: { raa: { country: () => wikidata(sjanger("Q83440"), { min: 10, merker: "(wdt:P27|wdt:P495)" }) }, lag: (r) => rader(kjent(r.country, 4, 14)) },
  "elektronisk-artist": {
    raa: { dj: () => wikidata(yrke("Q130857"), { min: 10, merker: BORGER }), elektronisk: () => wikidata(sjanger("Q9778", "Q20502", "Q170611", "Q7164560", "Q221772", "Q193355", "Q20378", "Q58339", "Q1298934"), { min: 10, merker: "(wdt:P27|wdt:P495)" }) },
    lag: (r) => rader(kjent(samlet(r.dj, r.elektronisk), 5, 14)),
  },
  barnebokforfatter: { raa: { barnebok: () => wikidata(yrke("Q4853732"), { min: 10, merker: BORGER }) }, lag: (r) => folk(kjent(r.barnebok, 5, 18)) },
  "fantasy-forfatter": { raa: { sf: () => wikidata(yrke("Q18844224"), { min: 8, merker: BORGER }), "sf-sjanger": () => wikidata("VALUES ?o { wd:Q24925 wd:Q132311 } ?x wdt:P136 ?o ; wdt:P31 wd:Q5 .", { min: 10, merker: BORGER }) }, lag: (r) => folk(kjent(samlet(r.sf, r["sf-sjanger"]), 5, 14)) },
  museum: { raa: { museum: () => wikidata(type("Q33506"), { min: 12, merker: LAND }) }, lag: (r) => rader(kjent(r.museum, 6, 18)) },
  slott: { raa: { slott: () => wikidata(type("Q23413", "Q16560", "Q751876"), { min: 12, merker: LAND }) }, lag: (r) => rader(kjent(r.slott, 6, 18)) },
  musikkfestival: { raa: { festival: () => wikidata(type("Q868557"), { min: 8, merker: LAND }) }, lag: (r) => rader(kjent(r.festival, 3, 10)) },
  fornoyelsespark: { raa: { fornoyelsespark: () => wikidata(type("Q194195", "Q740326", "Q2416723"), { min: 6, merker: LAND }) }, lag: (r) => rader(samlet(kjent(r.fornoyelsespark, 3, 8), kartverket("fornøyelsespark", "C", 1))) },
  kanal: { raa: { kanal: () => wikidata(type("Q12284"), { min: 7, merker: LAND }) }, lag: (r) => rader(kjent(r.kanal, 3, 9)) },
  foss: { raa: { foss: () => wikidata(type("Q34038"), { min: 6, merker: LAND }) }, lag: (r) => rader(samlet(kjent(r.foss, 3, 8), kartverket("foss", "F", 1))) },
  fjellkjede: { raa: { fjellkjede: () => wikidata(type("Q46831"), { min: 12, merker: LAND }) }, lag: (r) => rader(kjent(r.fjellkjede, 5, 18)) },
  oygruppe: { raa: { oygruppe: () => wikidata(type("Q33837", "Q1402592"), { min: 10, merker: LAND }) }, lag: (r) => rader(kjent(r.oygruppe, 4, 16)) },
  innsjo: { raa: { innsjo: () => wikidata("?x wdt:P31/wdt:P279* wd:Q23397 ; wikibase:sitelinks ?sl . FILTER(?sl >= 6)", { merker: LAND }) }, lag: (r) => rader(Object.fromEntries(Object.entries(r.innsjo).filter(([, v]) => !v.t.includes(NORGE) && v.s >= (v.no ? 7 : 20)))) },
  elv: {
    raa: { elv: () => wikidata(type("Q4022"), { min: 12, merker: LAND }) },
    lag: (r) =>
      rader(samlet(Object.fromEntries(Object.entries(r.elv).filter(([, v]) => v.t.includes(NORGE) || v.s >= (v.no ? 10 : 22))), kartverket("elv", "H", 1)), {
        krav: (v) => [har(v, AMERIKA) && "amerika", v.t.length && !har(v, EUROPA) && "utenfor-europa", v.t.includes(NORGE) && "norge"].filter(Boolean),
      }),
  },
  fotballklubb: {
    raa: { klubb: () => wikidata(type("Q476028"), { min: 10, merker: LAND }), "skotsk-klubb": () => wikidata("?x wdt:P31/wdt:P279* wd:Q476028 ; wdt:P131* wd:Q22 .", { min: 4 }) },
    lag: (r) => {
      for (const v of Object.values(r["skotsk-klubb"])) v.t.push("Q22")
      const land = { Q29: "spania", Q38: "italia", Q183: "tyskland", Q31: "belgia", Q39: "sveits", Q347: "sveits", Q40: "osterrike", Q22: "skottland" }
      return rader(samlet(r["skotsk-klubb"], Object.fromEntries(Object.entries(r.klubb).filter(([, v]) => v.s >= (v.no ? 6 : 12)))), { krav: (v) => [...new Set(v.t.map((q) => land[q]).filter(Boolean))] })
    },
  },
  flytype: { raa: { fly: () => wikidata(type("Q15056993", "Q15056995", "Q15126161"), { min: 14 }) }, lag: (r) => rader(kjent(r.fly, 5, 22)) },
  romfartoy: { raa: { romfart: () => wikidata(type("Q40218", "Q26529", "Q25956", "Q148578", "Q643962", "Q7217761", "Q26540"), { min: 9 }) }, lag: (r) => rader(kjent(r.romfart, 4, 13)) },
  filmselskap: { raa: { filmselskap: () => wikidata(type("Q1762059", "Q375336"), { min: 7, merker: LAND }) }, lag: (r) => rader(kjent(r.filmselskap, 3, 9)) },
  motorsykkelmerke: { raa: { mc: () => wikidata("{ ?x wdt:P31/wdt:P279* wd:Q15081030 } UNION { ?x wdt:P1056 wd:Q34493 }") }, lag: (r) => rader(kjent(r.mc, 1, 3)) },
  magasin: { raa: { magasin: () => wikidata(type("Q41298"), { min: 14, merker: "(wdt:P17|wdt:P495)" }) }, lag: (r) => rader(kjent(r.magasin, 4, 20)) },
  sykkelritt: { raa: { ritt: () => wikidata(type("Q15091377"), { min: 7, merker: LAND }) }, lag: (r) => rader(kjent(Object.fromEntries(Object.entries(r.ritt).filter(([, v]) => !Object.values(v.l).some((n) => /\b(?:1[89]|20)\d\d\b|etappe|stage \d/i.test(n)))), 3, 9)) },
  eplesort: { raa: { eple: () => wikidata(type("Q15731356")) }, lag: (r) => rader(r.eple) },
  severdighet: {
    raa: Object.fromEntries(Object.entries(BYER).map(([by, q]) => [`severdighet-${by}`, () => wikidata(`?x wdt:P131* wd:${q} ; wikibase:sitelinks ?sl . FILTER(?sl >= ${by === "bergen" ? 1 : 8}) ${type(...SEVERDIGHET)}`)])),
    lag: (r) => {
      for (const [k, x] of Object.entries(r)) for (const v of Object.values(x)) v.t = [k.slice(12)]
      return rader(samlet(...Object.values(r)), { krav: (v) => (v.no || v.s >= (v.t.includes("bergen") ? 3 : 12) ? v.t : []) })
    },
  },
  skip: { raa: { skip: () => wikidata(type("Q11446"), { min: 12 }) }, lag: (r) => rader(kjent(r.skip, 2, 14)) },
  flyselskap: { raa: { flyselskap: () => wikidata(type("Q46970"), { min: 4 }) }, lag: (r) => rader(kjent(r.flyselskap, 1, 4), { navnOk: (n) => !/^[A-Z0-9]{2,3}$/.test(n) }) },
}

const valgt = args.length ? args : Object.keys(KILDER)
const ukjent = valgt.filter((x) => !KILDER[x])
if (ukjent.length) throw new Error(`Ukjent: ${ukjent.join(", ")}. Kjenner ${Object.keys(KILDER).join(" ")}`)
mkdirSync(RAA, { recursive: true })
for (const navn of valgt) {
  const k = KILDER[navn]
  const raa = {}
  for (const [kilde, hent] of Object.entries(k.raa)) {
    const fil = path.join(RAA, `${kilde}.json`)
    if (!existsSync(fil)) writeFileSync(fil, JSON.stringify(await hent()))
    raa[kilde] = JSON.parse(readFileSync(fil, "utf8"))
  }
  const ut = k.lag(raa)
  // One row per line, so a new fetch gives a readable diff.
  writeFileSync(path.join(rot, "features/spill/data/stegern-reserve", `${navn}.json`), `[\n${ut.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`)
  console.log(`${navn}: ${ut.length} rader`)
}
