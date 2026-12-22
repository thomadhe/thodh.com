// Fetches the reserve names of 6/7-Stegern for one or more kinds of thing (features/spill/lib/server/stegern-slag.ts)
// from open data and writes them to features/spill/data/stegern-reserve/<kind>.json. Run it by hand, never on Vercel.
//
//   node scripts/stegern-reserve-hent.mjs flyplass stadion     fetch from Wikidata (or Kartverket)
//   node scripts/stegern-reserve-hent.mjs --fra <folder> dal   build from raw files saved earlier (<folder>/<source>.json)
//
// A new kind: add its source to KILDER here, its rules and prompts to SLAG in stegern-slag.ts, and run this. The rules
// for short names and tiers are applied when the shards are built (stegern-reserve-bygg.ts), not here.
//
// One row per thing, best known first: [shown name, English name if another, how well known it is, other names, places].
// Names and places are split by "|". How well known is the number of Wikipedias that have it.

import { existsSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const rot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const args = process.argv.slice(2)
const fra = args[0] === "--fra" ? args.splice(0, 2)[1] : null
const HODER = { "User-Agent": "wordlist-check/1.0" }

async function json(url, valg = {}, forsok = 4) {
  for (let n = 1; ; n++) {
    try {
      const r = await fetch(url, { ...valg, headers: { ...HODER, ...valg.headers }, signal: AbortSignal.timeout(60_000) })
      if (!r.ok) throw new Error(`${r.status} ${r.statusText}`)
      return await r.json()
    } catch (e) {
      if (n === forsok) throw e
      await new Promise((ok) => setTimeout(ok, 4000 * n))
    }
  }
}

const sparql = async (query) =>
  (await json("https://query.wikidata.org/sparql", { method: "POST", headers: { Accept: "application/sparql-results+json" }, body: new URLSearchParams({ query, format: "json" }) })).results.bindings

/**
 * Everything `hvor` binds to ?x: { id: { s: sitelinks, l: { language: label }, a: [[language, alias]], e: [[language, name]] } },
 * where `e` holds the labels of what property path `ekstra` leads to (the town an airport serves, a car's make).
 */
async function wikidata(hvor, ekstra) {
  const ut = {}
  for (const x of await sparql(`SELECT ?x ?s WHERE { { SELECT DISTINCT ?x WHERE { ${hvor} } } ?x wikibase:sitelinks ?s }`)) ut[x.x.value.split("/").pop()] = { s: Number(x.s.value), l: {}, a: [], e: [] }
  const id = Object.keys(ut)
  const spr = (v) => `FILTER(LANG(${v}) IN ("nb","nn","en","sv","mul"))`
  for (let i = 0; i < id.length; i += 500) {
    const mer = ekstra ? `UNION { ?x ${ekstra} ?p . ?p rdfs:label ?n ${spr("?n")} BIND("e" AS ?t) }` : ""
    const rader = await sparql(
      `SELECT ?x ?n ?t (LANG(?n) AS ?g) WHERE { VALUES ?x { ${id.slice(i, i + 500).map((q) => `wd:${q}`).join(" ")} } { ?x rdfs:label ?n ${spr("?n")} BIND("l" AS ?t) } UNION { ?x skos:altLabel ?n ${spr("?n")} BIND("a" AS ?t) } ${mer} }`,
    )
    for (const r of rader) {
      const q = ut[r.x.value.split("/").pop()]
      if (r.t.value === "l") q.l[r.g.value] = r.n.value
      else q[r.t.value].push([r.g.value, r.n.value])
    }
  }
  return ut
}

/** What each company is (English labels of its types), for `norskSelskap`. */
async function typer(hvor) {
  const ut = {}
  for (const r of await sparql(`SELECT ?x ?n WHERE { { SELECT DISTINCT ?x WHERE { ${hvor} } } ?x wdt:P31 ?t . ?t rdfs:label ?n FILTER(LANG(?n) = "en") }`)) (ut[r.x.value.split("/").pop()] ??= []).push(r.n.value)
  return ut
}

/** Kartverket's approved valley names: { name: { n: how many places, dalføre: whether one is a main valley } }. */
async function daler() {
  const ut = {}
  for (const ende of ["dal", "dalen", "dale", "dalane", "dala"]) {
    for (let side = 1, sider = 1; side <= sider; side++) {
      const r = await json(`https://ws.geonorge.no/stedsnavn/v1/navn?sok=*${ende}&navneobjekttype=Dal&treffPerSide=500&side=${side}`)
      sider = Math.ceil(r.metadata.totaltAntallTreff / 500)
      for (const x of r.navn) {
        // The API ignores the type parameter.
        if (x.navneobjekttype !== "Dal" && x.navneobjekttype !== "Dalføre") continue
        const d = (ut[x.skrivemåte] ??= { n: 0, dalføre: false })
        d.n++
        d.dalføre ||= x.navneobjekttype === "Dalføre"
      }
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

/** Rows from Wikidata. `navnOk` may leave out names (codes and the like), `sted` keeps the names in `e`. */
function rader(ting, { navnOk = () => true, sted = false } = {}) {
  return Object.values(ting)
    .sort((a, b) => b.s - a.s)
    .flatMap((v) => {
      const labler = ["nb", "nn", "mul", "en", "sv"].map((g) => v.l[g]).filter(Boolean)
      const vis = unike(labler)[0]
      if (!vis) return []
      const en = v.l.en ? unike([v.l.en], [vis])[0] : undefined
      const navn = unike([...labler, ...v.a.map((x) => x[1])], [vis, en ?? ""]).filter((n) => navnOk(n, v))
      return [[vis, en ?? "", v.s, navn.join("|"), sted ? unike(v.e.map((x) => x[1])).join("|") : ""]]
    })
}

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

const KILDER = {
  flyplass: {
    raa: { flyplass: () => wikidata("?x wdt:P238 ?i ; wdt:P31/wdt:P279* wd:Q1248784 .", "wdt:P931") },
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
    raa: { "norsk-dal": daler },
    // No Wikipedias here: a main valley ("dalføre") counts 1, the rest 0.
    lag: (r) =>
      Object.entries(r["norsk-dal"])
        .filter(([n]) => n.length >= 5 && !n.includes("|"))
        .sort(([a, x], [b, y]) => y.dalføre - x.dalføre || y.n - x.n || (a < b ? -1 : 1))
        .map(([n, v]) => [n, "", v.dalføre ? 1 : 0, "", ""]),
  },
}

const valgt = args
if (!valgt.length || valgt.some((s) => !KILDER[s])) throw new Error(`Bruk: node scripts/stegern-reserve-hent.mjs [--fra <mappe>] ${Object.keys(KILDER).join(" ")}`)
for (const slag of valgt) {
  const k = KILDER[slag]
  const raa = {}
  for (const [navn, hent] of Object.entries(k.raa)) {
    const fil = fra && path.join(fra, `${navn}.json`)
    if (fil && !existsSync(fil)) throw new Error(`Fant ikke ${fil}`)
    raa[navn] = fil ? JSON.parse(readFileSync(fil, "utf8")) : await hent()
  }
  const ut = k.lag(raa)
  // One row per line, so a new fetch gives a readable diff.
  writeFileSync(path.join(rot, "features/spill/data/stegern-reserve", `${slag}.json`), `[\n${ut.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`)
  console.log(`${slag}: ${ut.length} rader`)
}
