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
      if (!r.ok) throw Object.assign(new Error(`${r.status} ${t.slice(0, 300)}`), { vent: Number(r.headers.get("retry-after")) * 1000 })
      return t
    } catch (e) {
      console.error(`  ${new URL(url).host}: ${String(e.message).replace(/\s+/g, " ").slice(0, 160)}`)
      if (n === forsok) throw e
      await vent(e.vent ? e.vent + 1000 : 5000 * n)
    }
  }
}

// Wikidata answers from query.wikidata.org, and when that fails from QLever (University of Freiburg), which is faster but
// gives each address 30 seconds of query time a minute and 600 an hour. Both want simple queries: what a thing is first,
// then its names by id.
const PREFIKS = `PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX wikibase: <http://wikiba.se/ontology#> PREFIX schema: <http://schema.org/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> PREFIX skos: <http://www.w3.org/2004/02/skos/core#> PREFIX bd: <http://www.bigdata.com/rdf#> PREFIX mwapi: <https://www.mediawiki.org/ontology#API/> `
/** The rows of a query: ids without their address, texts without quotes and language. */
async function sparql(query) {
  await vent(1000)
  const sporr = (adresse, forsok) => hentTekst(adresse, { method: "POST", headers: { Accept: "text/tab-separated-values", "Content-Type": "application/sparql-query" }, body: PREFIKS + query }, forsok)
  let t = ""
  for (let n = 0; !t; n++) {
    try {
      t = await sporr(n % 2 ? "https://qlever.dev/api/wikidata" : "https://query.wikidata.org/sparql", 1)
    } catch (e) {
      if (n === 15) throw e
      await vent(n % 2 ? 5000 : e.vent || 1000)
    }
  }
  const verdi = (x) =>
    x.startsWith("<") ? x.slice(x.lastIndexOf("/") + 1, -1) : x.startsWith('"') ? x.slice(1, x.lastIndexOf('"')).replace(/\\(.)/g, (_, c) => (c === "t" || c === "n" ? " " : c)) : x
  console.error(`  ${t.length >> 10} kB: ${query.slice(0, 90)}`)
  return t.trimEnd().split("\n").slice(1).map((l) => l.split("\t").map(verdi))
}

/** Query `hva` about each of these ids (?x), some at a time: asked together with what they are, it reads every label there is. */
async function forHver(id, felt, hva) {
  const svar = []
  for (let i = 0; i < id.length; i += 1500) svar.push(...(await sparql(`SELECT DISTINCT ${felt} WHERE { VALUES ?x { ${id.slice(i, i + 1500).map((q) => `wd:${q}`).join(" ")} } ${hva} }`)))
  return svar
}

const SPRAK = ["nb", "nn", "en", "sv", "mul"]
/** The names (?n) a property gives, in those languages (?g). */
const NAVN = (f) => `${f} ?n . BIND(LANG(?n) AS ?g) FILTER(?g IN (${SPRAK.map((g) => `"${g}"`).join(", ")}))`
/**
 * Everything `hvor` binds to ?x that has a Norwegian article (and `fra` Wikipedias) or at least `min` Wikipedias:
 * { id: { s: Wikipedias, no: its Norwegian article, l: { language: label }, a: [[language, alias]], e, t } }, where `e`
 * holds the labels of what property path `ekstra` leads to (the town an airport serves) and `t` the ids of what `merker`
 * does (its country). `hvor` may also be a list of ids. With `punkt`, `p` is where it is: [latitude, longitude].
 */
async function wikidata(hvor, { min = 0, fra = min ? 2 : 0, ekstra, merker, punkt } = {}) {
  const ut = {}
  const hent = (felt, hva) => forHver(Object.keys(ut), felt, hva)
  for (const [x, s] of await (Array.isArray(hvor) ? forHver(hvor, "?x ?s", "?x wikibase:sitelinks ?s") : sparql(`SELECT DISTINCT ?x ?s WHERE { ${hvor} ?x wikibase:sitelinks ?s ${fra ? `FILTER(?s >= ${fra})` : ""} }`))) ut[x] = { s: Number(s), no: "", l: {}, a: [], e: [], t: [] }
  for (const [x, no] of await hent("?x ?no", "?ar schema:about ?x ; schema:isPartOf <https://no.wikipedia.org/> ; schema:name ?no")) ut[x].no = no
  for (const [x, v] of Object.entries(ut)) if (v.s < min && !v.no) delete ut[x]
  for (const [x, n, g] of await hent("?x ?n ?g", NAVN("?x rdfs:label"))) ut[x].l[g] = n
  for (const [x, n, g] of await hent("?x ?n ?g", NAVN("?x skos:altLabel"))) ut[x].a.push([g, n])
  if (ekstra) for (const [x, n, g] of await hent("?x ?n ?g", NAVN(`?x ${ekstra} ?p . ?p rdfs:label`))) ut[x].e.push([g, n])
  if (merker) for (const [x, t] of await hent("?x ?t", `?x ${merker} ?t`)) ut[x].t.push(t)
  if (punkt)
    for (const [x, p] of await hent("?x ?p", "?x wdt:P625 ?p")) {
      const [lon, lat] = p.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? []
      if (lat !== undefined) ut[x].p ??= [lat, lon]
    }
  return ut
}

/** What is in categories of the Norwegian Wikipedia, and in theirs `under` steps down, for what Wikidata has no type for. */
async function kategori(navn, under = 0) {
  const id = new Set()
  for (let sett = navn; sett.length; under--) {
    const neste = []
    for (const k of sett)
      for (const [x, tittel] of await sparql(`SELECT ?x ?t WHERE { SERVICE wikibase:mwapi { bd:serviceParam wikibase:endpoint "no.wikipedia.org" ; wikibase:api "Generator" ; mwapi:generator "categorymembers" ; mwapi:gcmtitle "Kategori:${k}" ; mwapi:gcmlimit "max" . ?x wikibase:apiOutputItem mwapi:item . ?t wikibase:apiOutput mwapi:title } }`))
        if (tittel.startsWith("Kategori:")) neste.push(tittel.slice(9))
        else if (x && !/^(?:Mal|Portal|Liste over)/.test(tittel)) id.add(x)
    sett = under > 0 ? neste : []
  }
  const ut = await wikidata(`VALUES ?x { ${[...id].map((q) => `wd:${q}`).join(" ")} } `)
  // Known enough here to be left in, as what is from Norway (see `kjent`).
  for (const v of Object.values(ut)) v.t = [NORGE]
  return ut
}

/** What each company is (English labels of its types), for `norskSelskap`. */
async function typer(hvor) {
  const ut = {}
  for (const [x, n] of await sparql(`SELECT DISTINCT ?x ?n WHERE { ${hvor} ?x wdt:P31 ?t . ?t rdfs:label ?n FILTER(LANG(?n) = "en") }`)) (ut[x] ??= []).push(n)
  return ut
}

/** [id, article] of the species and groups with a Norwegian article. */
const norskeArter = () => sparql("SELECT ?x ?no WHERE { ?x wdt:P31 wd:Q16521 . ?ar schema:about ?x ; schema:isPartOf <https://no.wikipedia.org/> ; schema:name ?no }")
/** Those whose article is not under the scientific name: as `wikidata`, with the scientific names of all they belong to as tags. */
async function arter(norske) {
  const latin = new Map()
  const over = new Map()
  let nye = norske.map(([x]) => x)
  while (nye.length) {
    for (const [x, n] of await forHver(nye, "?x ?n", "?x wdt:P225 ?n")) latin.set(x, n)
    for (const [x, o] of await forHver(nye, "?x ?o", "?x wdt:P171 ?o")) over.set(x, [...(over.get(x) ?? []), o])
    for (const x of nye) if (!over.has(x)) over.set(x, [])
    nye = [...new Set(nye.flatMap((x) => over.get(x)))].filter((x) => !over.has(x))
  }
  const ut = {}
  for (const [x, no] of norske) {
    if (!latin.has(x) || no === latin.get(x)) continue
    const t = new Set()
    const ko = [x]
    while (ko.length) {
      for (const o of over.get(ko.pop()) ?? []) {
        if (t.has(o)) continue
        t.add(o)
        ko.push(o)
      }
    }
    ut[x] = { s: 1, no, l: {}, a: [], e: [], t: [...t].map((o) => latin.get(o)).filter(Boolean) }
  }
  const id = Object.keys(ut)
  for (const [x, s] of await forHver(id, "?x ?s", "?x wikibase:sitelinks ?s")) ut[x].s = Number(s)
  for (const [x, n, g] of await forHver(id, "?x ?n ?g", NAVN("?x rdfs:label"))) ut[x].l[g] = n
  for (const [x, n, g] of await forHver(id, "?x ?n ?g", NAVN("?x skos:altLabel"))) ut[x].a.push([g, n])
  for (const [x, n, g] of await forHver(id, "?x ?n ?g", `?x wdt:P1843 ?n . BIND(LANG(?n) AS ?g) FILTER(?g IN ("nb", "nn", "no"))`)) ut[x].a.push([g === "no" ? "nb" : g, n])
  return ut
}

let steder = null
/** Kartverket's places (scripts/stegern-stedsnavn.mjs): { knr, kommune, type, viktig (A–M), lat, lon, navn }. */
function stedsnavn() {
  return (steder ??= readFileSync(path.join(RAA, "stedsnavn.tsv"), "utf8")
    .trimEnd()
    .split("\n")
    .map((l) => l.split("\t"))
    .map(([knr, kommune, type, viktig, lat, lon, navn]) => ({ knr, kommune, type, viktig, lat: Number(lat), lon: Number(lon), navn: navn.split("|") })))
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

const rens = (n) => n.replace(/^(?:Category:|IMO ).*|^\d+ IPI$/, "").replace(/^«([^»]*)»$/, "$1").replace(/\s*\([^)]*\)/g, "").replace(/,.*$/, "").replace(/\|/g, " ").trim()
/** Names in Latin letters only, without repeats (upper and lower case count as one). */
function unike(navn, uten = []) {
  const sett = new Set(uten.map((n) => n.toLowerCase()))
  return navn.map(rens).filter((n) => /\p{Script=Latin}|\d/u.test(n) && !/[^\p{Script=Latin}\p{N}\p{P}\p{S}\s]/u.test(n) && !sett.has(n.toLowerCase()) && sett.add(n.toLowerCase()))
}

/**
 * Rows from Wikidata. `navnOk` may leave out names (codes and the like), `sted` keeps the names of `ekstra`, `andre` says
 * which languages' other names count, and `krav` gives a thing's tags (none: it is left out).
 */
// Other names in Wikidata that are another place's: [the one shown, the name that is not its own].
const IKKE_SITT = { Sion: "Sverresborg", "Kiryat Gat": "Tel Aviv", Malayer: "Khorramabad", Tiran: "Tehran", Darayeh: "Diriyah", Nakhodkabukta: "Gulf of America", Beckenham: "Bromley", Stephen: "Spalding", Cabadbaran: "Calamba", Burhou: "Brecqhou", "Nuneaton Town F.C.": "The Boro", "Stevenage FC": "The Boro", Münsterdomen: "St Paul’s Cathedral", "Ribe domkirke": "Vor Frue Kirke", "John Mackintosh Square": "Plaza Mayor", "University of South Carolina": "USC", "Universidade de Santiago de Compostela": "USC", "National Taiwan Normal University": "NTNU", "Technical University of Moldova": "TUM", UCLouvain: "UCL", "Central Michigan University": "CMU", "Britannia Royal Naval College": "Dartmouth" }
const bare = (n) => n.normalize("NFKD").toLowerCase().replace(/^the |[^\p{L}]/gu, "")
function rader(ting, { navnOk = () => true, sted = false, andre = SPRAK, krav } = {}) {
  return Object.values(ting)
    .sort((a, b) => b.s - a.s)
    .flatMap((v) => {
      const labler = ["nb", "nn", "mul", "en", "sv"].map((g) => v.l[g]).filter(Boolean)
      const vis = unike(v.no ? [v.l.nb ?? v.no, v.no, ...labler] : labler)[0]
      const merker = krav?.(v)
      if (!vis || (krav && !merker.length)) return []
      const en = v.l.en ? unike([v.l.en], [vis])[0] : undefined
      const navn = unike([v.no ?? "", ...labler, ...v.a.filter(([g]) => andre.includes(g)).map((x) => x[1])], [vis, en ?? "", ""]).filter((n) => navnOk(n, v) && !(IKKE_SITT[vis] && bare(n) === bare(IKKE_SITT[vis])))
      return [[vis, en ?? "", v.s, navn.join("|"), sted ? unike(v.e.map((x) => x[1])).join("|") : "", ...(krav ? [merker.join("|")] : [])]]
    })
}
/** `rader` of people: only the names used here, so no nicknames in English. */
const folk = (ting, valg) => rader(ting, { andre: ["nb", "nn", "mul"], ...valg })
/** What of a source is known enough: `norsk` Wikipedias with a Norwegian article, `ellers` without, any from Norway. */
const kjent = (ting, norsk, ellers) => Object.fromEntries(Object.entries(ting).filter(([, v]) => v.t.includes(NORGE) || v.s >= (v.no ? norsk : ellers)))
const NORGE = "Q20"
/** A source without the things with such a name. */
const utenNavn = (ting, re) => Object.fromEntries(Object.entries(ting).filter(([, v]) => !Object.values(v.l).some((n) => re.test(n))))
/**
 * Parks and gardens by their names: Wikidata also counts ruins, zoos and theme parks as parks, and the prompt's own list
 * says no to national parks (Yellowstone) and to Disneyland.
 */
const PARK = /park|parc\b|parque|garden|hage\b|hagen\b|have\b|haven\b|jardin|jardim|giardin|garten|gärten|trädgård|lunden\b|anlegget|heath|common\b|\bgreen\b|\bbois de|\bvilla |high line|coulée|tiergarten|arboret|djurgården|skogen\b|kalemegdan|pincio|retiro|chapultepec|casa de campo|primrose hill|national mall|keukenhof|presidio/i
const IKKE_PARK = /na[ts]jonal(?:e )?(?:natur)?park|national ?(?:nature |forest )?park|parque nacional|parc national|parco nazionale|provincial|state park|regional|natur(?:e|al)?[ -]?park|naturreservat|wildlife|safari|zoo|dyrepark|dyrehage|tierpark|tiergarten schön|zoolog|disney|walibi|astérix|europa-park|universal|legoland|six flags|ferrari|amusement|theme park|fornøyelses|vannpark|water ?park|archa?eolog|arkeolog|\bruin|muse(?:um|e)|necropolis|mausoleum|techno|science park|industri|business park|stadion|stadium|geopark|\bgeo|film|mini-?|bird park|casale|hearst|adriana|neverland|cahokia|marsmarken|goryōkaku|caserta|kirke|church|cemetery|akropolis|planet|marine|thorpe park|heide.park|hansa.?park|siam park|tusenfryd|hunderfossen|sommerland|loro parque|atracciones|shima spain|kongeparken|polar park|apenheul|palmitos|santa ?park|luna park|spreepark|ocean park|djurpark|lancaster park|rucker park|jigokudani|villa (?:of|jovis|commedia)|alhambra|adirondack|sørlandsparken|charcoal|guiana|pumalín|mágico/i
/** What Wikidata counts as churches, but nobody would: ancient halls, mosques that were churches, palaces and hospitals. */
const IKKE_KIRKE = /^(?!.*(?:hagia|chora|kariye|cordoba)).*(?:mosque|moské|camii?\b)|hospital|sykehus|lambeth palace|palace of|catacomb|katakomb|basilica (?:iulia|julia|aemilia|ulpia)|maxentius|panth[eé]on|cenacle|museum|aula palatina|synagog|bell tower|school|college\b/i
/** Without what is only known where it lies: in Norway under `fra` Wikipedias ("en kjent gate" is not Traktorveien), unless its name is like `ellers`. */
const norskFra = (fra, ting, ellers) => Object.fromEntries(Object.entries(ting).filter(([, v]) => !v.t.includes(NORGE) || v.s >= fra || (ellers && Object.values(v.l).some((n) => ellers.test(n)))))
/** What Wikidata counts as streets, but is a square, a bridge, a motorway, a park or a part of a town. */
const IKKE_GATE = /plass\b|plads|square|platz\b|piazza|\bplace d|\bplaza|nytorv|torget\b|maydoni|stachus|viktualienmarkt|karlova ves|bro(?:en)?\b|bridge|most\b|brücke|autobahn|motorway|autostrad|highway|dálnice|\bmkad\b|^m\d+$|^a\d+ |périphérique|bypass|busway|ring road|riksvei|docklands|hafencity|madero|akihabara|minato mirai|nymphenburg|national mall|binnenhof|underground|universit|park$|sambódromo|mur de huy|esplanadparken|bulvar$|coulée|grinda|langkaia|central axis|bur dubai|freedom|terrasse$/i
/** What Wikidata counts as squares, but is a bullring, a mosque, a monument or a bridge. */
const IKKE_PLASS = /toros|bullring|al-aqsa|moské|mosque|amphitheat|amfiteater|las ventas|vistalegre|herzl|mansudae|comb of|bridge|roundabout|umschlagplatz|national mall|bharat|panth[eé]on/i
/** A street in Oslo by its name, and a building there: nobody goes to see Sannergata, and it is no building. */
const VEI = /(?:gate|gata|gaten|vei|veien|vegen|all[eé]|all[eé]en|svingen|stien|bakken|faret|stubben|kroken|terrassen?|ringen|gangen|smuget|stredet?|tunet|chauss[eé]en|jordet|hellinga|toppen|kleiva|skrenten)(?: \(Oslo\))?$/i
const BYGNING = /^(?!.*(?:park(?:en)?|plass|banen|sletta|tjern|vannet|stredet|gravlund|løypa|skogen|hagen)$).*(?:hus(?:et|ene)?\b|bygg|bygning|skole|kirke|kapell|muse(?:um|et)|teat|slott|hotel|plaza|ambassade|hall|arena|stadion|amfi|\bbad\b|badet|tårn|fengsel|sykehus|stasjon|gård|villa|kino|bank|senter|sentret|galleri|borg|festning|bibliotek|bolig|kvartal|palass|paleet|paléet|paviljong|kloster|universitet|høyskole|akademi|residens|moské|synagog|scene|stua\b|stue\b|løkke|fabrikk|bryggeri|mølle|loft|låve|katedral|opera|blokk|barcode|stortinget|børs|sentrum|politi|rådhus|spektrum|kongsgård|gravkapell|radisson|grand|tinghus|nyland|depot|theat|\bfyr\b|terminal|the thief|chat noir|neuf|domus|krematorium|lageret|apotek|verksted|komplekset|seteren|filminstitutt|asylet|hospital|trikkestall|\s\d+$)/i
/** An underground station or a small railway station: nobody goes to London to see Alperton. */
const erLitenStasjon = (v) => {
  const navn = [v.no ?? "", ...Object.values(v.l), ...v.a.map((x) => x[1])]
  return navn.some((n) => /undergrunnsstasjon|tube station|underground station|metro station|métro|\bDLR\b|tunnelbanestasjon/i.test(n)) || (v.s < 26 && navn.some((n) => /stasjon$|railway station|train station/i.test(n)))
}
/** One year's race or festival, and one stage. */
const AAR = /\b(?:1[89]|20)\d\d\b|etappe|stage \d/i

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
  // By number: there is a Våler in Østfold too.
  solor: (k) => /^34(?:01|1[4-9])$/.test(k.knr),
  nordmore: (k) => /^(?:Kristiansund|Averøy|Gjemnes|Tingvoll|Sunndal|Surnadal|Smøla|Aure|Rindal)$/.test(k.kommune) || (k.kommune === "Heim" && k.lon < 9.05) || (k.kommune === "Hustadvika" && k.lon > 7.28),
  sunnfjord: (k) => /^(?:Sunnfjord|Askvoll|Fjaler|Hyllestad)$/.test(k.kommune) || (k.kommune === "Kinn" && k.lat < 61.75),
  hedmarken: /^(?:Hamar|Ringsaker|Løten|Stange)$/,
  kristiansand: /^Kristiansand$/,
  tromso: /^Tromsø$/,
  "vest-telemark": /^(?:Seljord|Kviteseid|Nissedal|Fyresdal|Tokke|Vinje)$/,
  jaren: (k) => /^(?:Hå|Klepp|Time|Gjesdal|Sola|Randaberg)$/.test(k.kommune) || (k.kommune === "Sandnes" && k.lon < 6) || (k.kommune === "Stavanger" && k.lat < 59.02),
  valdres: /^(?:Sør-Aurdal|Etnedal|Nord-Aurdal|Vestre Slidre|Øystre Slidre|Vang)$/,
  "gauldal-orkdal": /^(?:Midtre Gauldal|Melhus|Holtålen|Orkland|Rennebu|Skaun)$/,
  "follo-indre-ostfold": (k) => /^(?:Indre Østfold|Marker|Rakkestad|Skiptvet|Aremark|Nordre Follo|Ås|Vestby|Frogn|Nesodden|Enebakk)$/.test(k.kommune) || k.knr === "3114",
  sogn: /^(?:Sogndal|Aurland|Lærdal|Årdal|Vik|Luster|Høyanger|Gulen|Solund|Hyllestad)$/,
  "hadeland-toten": /^(?:Gran|Lunner|Jevnaker|Østre Toten|Vestre Toten)$/,
  hallingdal: /^(?:Flå|Nesbyen|Gol|Hemsedal|Ål|Hol)$/,
  numedal: /^(?:Flesberg|Rollag|Nore og Uvdal|Kongsberg)$/,
  innherred: /^(?:Steinkjer|Inderøy|Levanger|Verdal|Snåase - Snåsa|Frosta)$/,
  ryfylke: (k) => /^(?:Strand|Hjelmeland|Suldal|Sauda|Kvitsøy)$/.test(k.kommune) || (k.kommune === "Stavanger" && k.lat > 59.02) || (k.kommune === "Sandnes" && k.lon > 6) || (k.kommune === "Tysvær" && k.lon > 5.6) || (k.kommune === "Vindafjord" && k.lat < 59.57),
  romerike: (k) => /^32(?:05|09|2[2468]|3[0248]|4[02])$/.test(k.knr) && k.knr !== "3234",
}
const FYLKE = { "by-trondelag": /^50/, "by-vestlandet": /^(?:11|15|46)/, "by-sorlandet": /^42/, "by-ostlandet": /^(?:03|3[1-4]|39|40)/ }
// The woods around Oslo: Nordmarka with Krokskogen, Lillomarka and Romeriksåsene, Østmarka, and Vestmarka. What people know
// there are lakes, hills, cabins and old farms.
const iMarka = ({ lat, lon }) => (lat > 59.955 && lat < 60.33 && lon > 10.33 && lon < 10.95) || (lat > 59.75 && lat < 59.93 && lon > 10.84 && lon < 11.06) || (lat > 59.84 && lat < 59.96 && lon > 10.3 && lon < 10.47)
const MARKA = /^(?:tjern|vann|innsjø|ås|høyde|topp|fjell|dam|seterStøl|setervoll|turisthytte|gard|navnegard|gammelBosettingsplass|bygdelagBygd|grend|landskapsområde|verneområde)$/
const iOslofjorden = ({ lat, lon }) => lat > 58.93 && lat < 59.93 && lon > 10.3 && lon < 11.1
const OY = /^(?:øyISjø|holmeISjø|holmegruppeISjø|øygruppeISjø)$/
const VEGER = { e6: ["6"], "e39-e18": ["39", "18"] }
/** The way of a European road through Norway as [latitude, longitude], from the National Road Database (Statens vegvesen, NLOD). */
async function vegpunkter(nr) {
  const sett = new Set()
  for (let start = ""; ; ) {
    const j = JSON.parse(await hentTekst(`https://nvdbapiles.atlas.vegvesen.no/vegnett/api/v4/veglenkesekvenser/segmentert?vegsystemreferanse=EV${nr}&antall=500&srid=4326&detaljniva=VT,VTKB${start && `&start=${encodeURIComponent(start)}`}`, { headers: { Accept: "application/json", "X-Client": "wordlist-check" } }, 12))
    for (const o of j.objekter) for (const m of o.geometri.wkt.matchAll(/([\d.]+) ([\d.]+)(?: -?[\d.]+)?/g)) sett.add(`${Number(m[1]).toFixed(2)},${Number(m[2]).toFixed(2)}`)
    const neste = j.metadata?.neste?.start
    if (!j.objekter.length || !neste || neste === start) return [...sett].map((x) => x.split(",").map(Number))
    start = neste
  }
}
// What people call a place: where they live first, then islands, fjords and what else is large enough to be known.
const BOSTED = /^(?:by|bydel|tettsted|tettsteddel|tettbebyggelse|bygdelagBygd|grend|boligfelt|landskapsområde|kommune|administrativBydel)$/
const NATUR = /^(?:øyISjø|øygruppeISjø|fjord|sundISjø|vågISjø|vikISjø|halvøy|halvøyISjø|nesISjø|dal|dalføre|innsjø|vann|vidde|fjellområde|fjell|foss|isbre|strandISjø|verneområde)$/
const ANLEGG = /^(?:alpinanlegg|fornøyelsespark|turisthytte|flyplass|severdighet|stasjon|fyrstasjon|museumGalleriBibliotek|idrettsanlegg|industriområde|militærtByggAnlegg|sykehus|kraftstasjon|hotell)$/
// The larger lakes, rivers, waterfalls, gorges and hills, by type and importance.
const VANN = /^(?:innsjø[E-M]|vann[F-M]|elv[I-M]|foss[F-M]|botn[E-M]|juv[F-M]|ås[F-M])$/
const GARD = /^(?:gard|navnegard)$/
// In a city also its quays, parks, islets and crossings are places people know.
const I_BY = /^(?:Stavanger|Kristiansand|Tromsø)$/
const I_BYEN = /^(?:kai|park|holmeISjø|øyISjø|vegkryss|torg|nesISjø)$/
const DELT = /^(?:Nordre|Nørdre|Nedre|Øvre|Øvste|Søndre|Søre|Nedste|Nigard|Oppigard|Østre|Austre|Vestre|Mellom|Midtre|Store|Vesle|Lille|Ytre|Indre|Heimre|Gamle|Ny|Nye|Utigard|Innigard|Sygard|Norigard) /
const viktighet = (v) => v.charCodeAt(0) - 64
/** "A" to "M" as 1 to 13: a village is 8 (H) or more, a farm mostly 5 or 7. */
function norskeSteder(raa) {
  const alle = stedsnavn()
  // Along a road: a village within 2.5 km, part of a town within one, a municipality with its centre within eight.
  const veger = Object.entries(VEGER).map(([id, nr]) => {
    const ruter = new Map()
    for (const [lat, lon] of nr.flatMap((x) => raa[`veg-${x}`])) for (const i of [-1, 0, 1]) for (const j of [-2, -1, 0, 1, 2]) {
      const r = `${Math.floor(lat * 10) + i} ${Math.floor(lon * 10) + j}`
      ruter.set(r, [...(ruter.get(r) ?? []), [lat, lon]])
    }
    const naer = (k, km) => (ruter.get(`${Math.floor(k.lat * 10)} ${Math.floor(k.lon * 10)}`) ?? []).some(([lat, lon]) => Math.hypot((lat - k.lat) * 111, (lon - k.lon) * 111 * Math.cos((k.lat * Math.PI) / 180)) <= km)
    return [id, (k) => BOSTED.test(k.type) && (viktighet(k.viktig) >= 8 || k.type === "grend") && naer(k, k.type === "kommune" ? 8 : /^(?:bydel|tettsteddel|tettbebyggelse|boligfelt|administrativBydel)$/.test(k.type) ? 1 : 2.5)]
  })
  // A farm name found all over the country (Nygård, Bakken) says nothing about this district.
  const garder = new Map()
  for (const k of alle) if (GARD.test(k.type) || k.type === "bruk") for (const n of k.navn) garder.set(n, (garder.get(n) ?? new Set()).add(k.knr))
  // A town or municipality of the same name elsewhere is what people mean: Trondheim is no farm in Hardanger.
  const byer = new Map()
  for (const k of alle) if (/^(?:by|tettsted|kommune)$/.test(k.type) && k.viktig >= "I") for (const n of k.navn) byer.set(n, [...(byer.get(n) ?? []), k])
  const ut = new Map()
  const legg = (n, k, merke) => {
    if (n.length < 2 || /[,(\d]|naturrese|vernområde/.test(n) || !/^\p{Lu}/u.test(n)) return
    // "Søndre Balangrud" is one farm of several: Balangrud is the place.
    if (GARD.test(k.type) && DELT.test(n)) return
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
    if (by) for (const [id, re] of Object.entries(FYLKE)) if (re.test(k.knr)) for (const n of k.navn) legg(n, k, id)
    if (MARKA.test(k.type) && iMarka(k)) for (const n of k.navn) legg(n, k, "oslomarka")
    if (OY.test(k.type) && iOslofjorden(k)) for (const n of k.navn) legg(n, k, "oy-oslofjorden")
    if (k.type === "øygruppeISjø") for (const n of k.navn) legg(n, k, "oygruppe")
    if (k.type === "adressenavn" && k.knr === "0301") for (const n of k.navn) if (!/(?:øya|kalven|parken|holmen|marka)$/.test(n)) legg(n, k, "gate-oslo")
    for (const [id, langs] of veger) if (langs(k)) for (const n of k.navn) legg(n, k, id)
    const v = viktighet(k.viktig)
    const bosted = BOSTED.test(k.type)
    const gard = GARD.test(k.type)
    // Nature from G (fjords, larger bays) and H (hills, valleys, lakes), in all of Finnmark only the largest.
    if (!(bosted || gard || (ANLEGG.test(k.type) && v >= 3) || (I_BY.test(k.kommune) && I_BYEN.test(k.type)) || (NATUR.test(k.type) && v >= (/ISjø$|^fjord$/.test(k.type) ? 7 : 8)) || VANN.test(k.type + k.viktig) || (I_BY.test(k.kommune) && k.type === "vann"))) continue
    for (const [id, d] of distrikter) {
      if (!(d instanceof RegExp ? d.test(k.kommune) : d(k)) || (id === "finnmark" && v < 9 && !BOSTED.test(k.type) && !GARD.test(k.type))) continue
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

const enAv = (egenskap, q) => q.map((x) => `{ ?x ${egenskap} wd:${x} }`).join(" UNION ") + " "
const yrke = (...q) => enAv("wdt:P106", q)
const type = (...q) => enAv("wdt:P31/wdt:P279*", q)
const sjanger = (...q) => `${enAv("wdt:P136", q)} VALUES ?p { wd:Q5 wd:Q215380 wd:Q5741069 wd:Q9212979 wd:Q281643 wd:Q2088357 } ?x wdt:P31 ?p .`
/** Each artist's genres (English labels), for `iSjanger`. */
async function sjangrene(...kilder) {
  const ut = Object.fromEntries(kilder.flatMap((k) => Object.keys(k)).map((x) => [x, []]))
  for (const [x, n] of await forHver(Object.keys(ut), "?x ?n", `?x wdt:P136 ?g . ?g rdfs:label ?n FILTER(LANG(?n) = "en")`)) ut[x].push(n)
  return ut
}
/**
 * The artists with a good part of their genres in `re`. One tag among eight is no answer: Wikidata has some EDM on Justin
 * Bieber and some jazz on Madonna. Without any genre only `yrket` counts, for one with few other claims to fame.
 */
const iSjanger = (ting, sjangrer, re, yrket = {}, del = 0.34) =>
  Object.fromEntries(
    Object.entries(ting).filter(([x, v]) => {
      const g = sjangrer[x] ?? []
      return g.length ? g.filter((n) => re.test(n)).length / g.length >= del : v.t.includes(NORGE) || (yrket[x] && v.s < 30)
    }),
  )
const HIPHOP = /hip.?hop|\brap\b|\btrap\b|rapping|drill|grime|crunk|g-funk/i
const JAZZ = /jazz|swing|bop\b|big band|dixieland|bossa nova/i
const COUNTRY = /country|rockabilly|bluegrass|americana|honky|outlaw|western|old-time/i
const ELEKTRO = /electro|techno|house|trance|dubstep|drum and bass|edm|eurodance|ambient|synth|trip hop|downtempo|intelligent dance|breakbeat|big beat|industrial|jungle|garage|hardstyle|hardcore|rave|chill|disco|dance music|turntabl|bass|idm|new age/i
// People by citizenship, things by country.
const BORGER = "wdt:P27"
const LAND = "wdt:P17"
const AMERIKA = ["Q30", "Q16", "Q96", "Q155", "Q414", "Q298", "Q739", "Q717", "Q419", "Q736", "Q750", "Q733", "Q77", "Q734", "Q730", "Q3769", "Q774", "Q783", "Q792", "Q811", "Q800", "Q804", "Q242", "Q241", "Q790", "Q786", "Q766"]
const EUROPA = ["Q20", "Q34", "Q35", "Q33", "Q189", "Q145", "Q27", "Q142", "Q183", "Q31", "Q55", "Q32", "Q39", "Q40", "Q38", "Q29", "Q45", "Q228", "Q347", "Q36", "Q213", "Q214", "Q28", "Q218", "Q219", "Q41", "Q222", "Q221", "Q224", "Q225", "Q403", "Q236", "Q1246", "Q215", "Q212", "Q184", "Q217", "Q191", "Q211", "Q37", "Q233", "Q237", "Q238", "Q235"]
const har = (v, liste) => liste.some((q) => v.t.includes(q))
// Electronic music, house, techno, dubstep, drum and bass, ambient, trip hop, electro, downtempo, electro house, electronica,
// EDM, IDM, big beat, progressive house, tropical house, future bass. No synth-pop: that is Duran Duran.
const ELEKTRONISK = ["Q9778", "Q20502", "Q170611", "Q20474", "Q188994", "Q193207", "Q205560", "Q217597", "Q251192", "Q627906", "Q817138", "Q851213", "Q660984", "Q858579", "Q915152", "Q18342587", "Q22908553"]
const BYER = { "new-york": "Q60", paris: "Q90", barcelona: "Q1492", bergen: "Q26793", berlin: "Q64", london: "Q23306", stockholm: "Q506250", roma: "Q220", oslo: "Q585", kobenhavn: "Q504125" }
// Buildings and places people visit: structures, parks, squares, streets, quarters, statues.
const SEVERDIGHET = ["Q811979", "Q22698", "Q174782", "Q79007", "Q123705", "Q860861", "Q33506", "Q570116"]

const stor = (n) => n[0].toUpperCase() + n.slice(1)
const DYREGRUPPER = { rovdyr: ["Carnivora"], drovtygger: ["Ruminantia", "Bovidae", "Cervidae", "Giraffidae", "Moschidae", "Tragulidae", "Antilocapridae"], andefugl: ["Anatidae"] }

// Where the towns of the prompts "en by i ..." are: countries, or parts of them (GeoNames' codes), and from how many people.
const BYOMRADER = {
  andalucia: [2000, "ES.51"], bayern: [5000, "DE.02"], california: [5000, "US.CA"], florida: [5000, "US.FL"], provence: [1000, "FR.93", "MC"], toscana: [1000, "IT.16"],
  england: [5000, "GB.ENG"], skottland: [500, "GB.SCT"], irland: [1000, "IE", "GB.NIR"], "ungarn-tsjekkia": [5000, "HU", "CZ"], "sor-afrika": [5000, "ZA"], ukraina: [10000, "UA"],
  "indonesia-filippinene": [20000, "ID", "PH"], "thailand-vietnam": [7000, "TH", "VN"], russland: [20000, "RU"], "island-faeroyene": [0, "IS", "FO"],
  midtosten: [20000, "IR", "IQ", "SY", "IL", "JO", "LB", "PS", "KW", "OM", "QA", "SA", "AE", "YE", "BH", "CY", "EG", "TR"], "nord-afrika": [20000, "EG", "LY", "DZ", "MA", "TN", "SD", "EH"],
  balkan: [10000, "BA", "HR", "ME", "MK", "AL", "XK", "BG", "RS", "SI", "RO", "GR"],
}
/**
 * The towns there by GeoNames (cities500.txt in the raw folder, from https://download.geonames.org/export/dump/, CC BY 4.0),
 * with their names from Wikidata. The tags are the regions; Istanbul and Edirne are on the Balkans too.
 */
async function byId() {
  const merker = new Map()
  for (const r of readFileSync(path.join(RAA, "cities500.txt"), "utf8").trimEnd().split("\n").map((l) => l.split("\t"))) {
    if (r[7] === "PPLX") continue
    const m = Object.entries(BYOMRADER).filter(([, [min, ...hvor]]) => Number(r[14]) >= min && (hvor.includes(r[8]) || hvor.includes(`${r[8]}.${r[10]}`))).map(([id]) => id)
    if (r[8] === "TR" && /^(?:Istanbul|Edirne|Tekirdağ|Kırklareli|Çorlu)$/.test(r[1])) m.push("balkan")
    if (m.length) merker.set(r[0], m)
  }
  const id = [...merker.keys()]
  const hvem = new Map()
  for (let i = 0; i < id.length; i += 1000) for (const [x, g] of await sparql(`SELECT ?x ?g WHERE { VALUES ?g { ${id.slice(i, i + 1000).map((g) => `"${g}"`).join(" ")} } ?x wdt:P1566 ?g }`)) hvem.set(x, merker.get(g))
  return Object.fromEntries(hvem)
}
async function byer(hvem) {
  const ut = await wikidata(Object.keys(hvem))
  for (const [x, v] of Object.entries(ut)) v.t = hvem[x]
  return ut
}

const IKKE_BY = /universit|\bLLC\b|\bmine\b|center\b|\bdistrict\b|airport|hotel| \d+$/i
/**
 * Many towns have their articles on the municipality, which GeoNames does not point at: Siena would be a place one
 * Wikipedia has, and Arezzo none at all. So a town of 20,000 people is at least as known as one 40 Wikipedias have, and so
 * on, and what Wikidata lacks is added by GeoNames' own name.
 */
function medFolketall(ting) {
  const steder = new Map()
  for (const l of readFileSync(path.join(RAA, "cities500.txt"), "utf8").trimEnd().split("\n")) {
    const k = l.split("\t")
    if (k[7] === "PPLX") continue
    const n = Number(k[14])
    for (const [id, [min, ...hvor]] of Object.entries(BYOMRADER))
      if (n >= min && (hvor.includes(k[8]) || hvor.includes(`${k[8]}.${k[10]}`))) {
        const sted = { n, id, navn: [k[1], k[2]], ny: true }
        for (const navn of sted.navn) if (!(steder.get(`${id} ${navn}`)?.n >= n)) steder.set(`${id} ${navn}`, sted)
      }
  }
  const kjent = (n) => (n >= 200000 ? 130 : n >= 100000 ? 100 : n >= 50000 ? 70 : n >= 20000 ? 40 : 0)
  const ut = { ...ting }
  for (const v of Object.values(ting))
    for (const t of v.t)
      for (const navn of [v.no, ...Object.values(v.l), ...v.a.map((x) => x[1])]) {
        const sted = steder.get(`${t} ${navn}`)
        if (!sted) continue
        sted.ny = false
        v.s = Math.max(v.s, kjent(sted.n))
      }
  for (const [k, { n, id, navn, ny }] of steder) if (ny) ut[k] = { s: kjent(n), no: "", l: { mul: navn[0], en: navn[1] }, a: [], e: [], t: [id] }
  return ut
}

/** What there is to see in a city, of what `min` Wikipedias have. */
async function iByen(by, min) {
  const alle = await sparql(`SELECT DISTINCT ?x WHERE { ?x wdt:P131* wd:${by} ; wikibase:sitelinks ?s . FILTER(?s >= ${min}) }`)
  const sett = await forHver(alle.map(([x]) => x), "?x", `VALUES ?o { ${SEVERDIGHET.map((q) => `wd:${q}`).join(" ")} } ?x wdt:P31/wdt:P279* ?o .`)
  return wikidata(`VALUES ?x { ${sett.map(([x]) => `wd:${x}`).join(" ")} } `)
}

// Clubs of Scotland, Wales and Northern Ireland outside the English leagues, women's teams, and those always in the Premier League.
const IKKE_ENGELSK =
  /women|ladies|\bLFC\b|W\.?F\.?C|Scot|Linfield|Glentoran|Cliftonville|Crusaders|Portadown|Coleraine|Ballymena|Glenavon|Dungannon|Larne|Newry|Carrick|Derry|Lisburn|New Saints|Bangor|Rhyl|Llanelli|Barry|Aberystwyth|Connah|Bala|Newtown|Caernarfon|Cefn|Penybont|Flint|Haverfordwest|Carmarthen|Airbus|Port Talbot|Neath|^(?:Arsenal|Aston Villa|Chelsea|Everton|Liverpool|Manchester|Newcastle United|Tottenham|Brighton|Brentford|Fulham|Crystal Palace|A?FC Bournemouth|Nottingham Forest)\b/i
/** Whether something is within latitudes a to b and longitudes c to d. */
const innen = (v, a, b, c, d) => Boolean(v.p) && v.p[0] >= a && v.p[0] <= b && v.p[1] >= c && v.p[1] <= d
/** In the Alps: not the Jura and the Vosges, the Black Forest and the hills north of the Alps, the Apennines, Karst or the plain by Vienna. */
const iAlpene = (v) => {
  if (!innen(v, 43.6, 48.1, 5, 16.25)) return false
  const [b, l] = v.p
  // The line from Lyon by Geneva and Bern to Schaffhausen.
  const jura = [[5, 45.5], [6.1, 46.25], [7, 46.9], [8.1, 47.4], [8.7, 47.62], [16.25, 48.1]]
  const n = jura.findIndex(([x]) => l < x)
  const [[x0, y0], [x1, y1]] = [jura[n - 1], jura[n]]
  return b < y0 + ((y1 - y0) * (l - x0)) / (x1 - x0) && !(b < 44.9 && l > 8.2) && !(b < 45.95 && l > 13.6)
}
// Lakes near the Baltic Sea, whose islands are not in it: Peipus, Storsjön, Mälaren, Hjälmaren, Vättern and Vänern.
const I_INNSJO = [[57.8, 59.1, 26.9, 28.3], [62.5, 64, 13.5, 15.5], [59.25, 59.65, 15.9, 17.95], [59.1, 59.35, 15.2, 16.4], [57.7, 58.9, 14, 15], [58.3, 59.5, 12.3, 14.2]]
const IKKE_OY = /national park|ghetto|reefs|^sealand$|^kriegers flak$/i
/** Which narrower prompts an island answers, by country and position. */
function oymerker(v) {
  const britisk = har(v, ["Q145", "Q785", "Q25230", "Q9676"]) && innen(v, 49, 61.5, -14, 2.5) && v.no !== "Irland (øy)" && v.l.en !== "Ireland"
  const baltisk = har(v, ["Q34", "Q35", "Q33", "Q191", "Q211", "Q37", "Q36", "Q183", "Q159"]) && innen(v, 53.6, 65.95, 9.4, 30.5) && (v.p[1] > 12.4 || v.p[0] < 56.3) && !innen(v, 60.3, 65, 24.5, 31) && !I_INNSJO.some((x) => innen(v, ...x))
  const atlantisk = v.t.includes("Q97") || (har(v, ["Q189", "Q4628", "Q27", "Q1011", "Q1039", "Q223"]) && !innen(v, 70, 84, -30, 0)) || (britisk && innen(v, 49, 61.5, -14, -4.9)) || innen(v, 27, 40, -32, -13)
  return [britisk && "storbritannia", baltisk && "ostersjoen", v.t.includes("Q34") && "sverige", v.t.includes("Q224") && "kroatia", v.t.includes("Q38") && "italia", atlantisk && "atlanterhavet", (innen(v, 27.4, 29.5, -18.4, -13.2) || innen(v, 36.8, 40, -31.5, -24.8) || innen(v, 30, 33.3, -17.4, -15.7)) && "makaronesia"].filter(Boolean)
}
// Wikidata counts ports, dry docks and seaside towns as bays too: one is called a bay.
const BUKT = /bukt|bugt|\bvike?n?\b|vike?n$|golf|gulf|\bbay\b|bight|bah[íi]a|ba[íi]a|\bbaie\b|lagun|flói|horn\b|the wash/i
const IKKE_BUKT = /\bport\b|\bporto?\b|havn\b|harbou?r|naval|\bbase\b|station|dockyard|golf club|shipyard|terminal|marina\b/i
const ASIA = ["Q148", "Q668", "Q17", "Q252", "Q881", "Q869", "Q819", "Q424", "Q836", "Q833", "Q928", "Q843", "Q902", "Q837", "Q917", "Q889", "Q794", "Q796", "Q858", "Q43", "Q801", "Q810", "Q822", "Q219060", "Q851", "Q805", "Q842", "Q878", "Q232", "Q265", "Q874", "Q813", "Q863", "Q711", "Q423", "Q884", "Q865", "Q230", "Q399", "Q227", "Q854", "Q921", "Q574"]
const AFRIKA = ["Q79", "Q1049", "Q958", "Q115", "Q986", "Q1045", "Q114", "Q1036", "Q924", "Q1037", "Q967", "Q974", "Q971", "Q1000", "Q983", "Q1009", "Q929", "Q657", "Q1032", "Q1033", "Q962", "Q945", "Q117", "Q1008", "Q1014", "Q1044", "Q1006", "Q1007", "Q1041", "Q1005", "Q1025", "Q912", "Q965", "Q1028", "Q262", "Q948", "Q1016", "Q916", "Q953", "Q954", "Q1020", "Q1029", "Q963", "Q1030", "Q258", "Q1013", "Q1050", "Q1019"]

// Wikidata calls Charles Dickens a naturalist and Kant a physicist: the English or Norwegian description must say so too.
const FAG = {
  basketball: /basket/i,
  ishockey: /hockey/i,
  // Many players have trained a youth team for a while.
  fotballtrener: /coach|manager|trener|trainer/i,
  fysiker: /physic|fysik|astronom|(?<!computer |political |social |rocket )scientist|electrical engineer/i,
  kjemiker: /chem|kjemi|kemi|pharmac/i,
  matematiker: /math|matemat|logician|statistic|geomet|polymath|physicist|astronom|computer scien/i,
  biolog: /biolog|natural(?!ized|ised)|botan|zoolog|ornitholog|entomolog|ecolog|genetic|ethol|primatolog|physiolog|paleont|palaeont|bacteri|virolog|naturforsk|naturvit|mycolog|anatom|marin|explorer|scientist|conservation|environmental|phycolog|lichen|herpetolog|embryol|lepidopter|oceanograph|polymath/i,
}
const beskrivelser = async (ting) => {
  const ut = {}
  for (const [x, d] of await forHver(Object.keys(ting), "?x ?d", '?x schema:description ?d . FILTER(LANG(?d) IN ("en", "nb"))')) ut[x] = `${ut[x] ?? ""} ${d}`
  return ut
}
/** The people of a field (occupations `q`), by what their descriptions say (Sepp Blatter once played ice hockey), that at least `norsk` or `ellers` Wikipedias have. */
const fagfolk = (fag, q, min, fra, norsk, ellers) => ({
  raa: { [fag]: () => wikidata(yrke(...q), { min, fra, merker: BORGER }), [`${fag}-hva`]: (raa) => beskrivelser(raa[fag]) },
  lag: (r) => folk(Object.fromEntries(Object.entries(kjent(r[fag], norsk, ellers)).filter(([x]) => !r[`${fag}-hva`][x] || FAG[fag].test(r[`${fag}-hva`][x])))),
})
// The category has his ridge, his class of frigate and his passport too.
const IKKE_POLFARER = /^\d|nansen(?:pass|iaflaske|flaske|ryggen|bassenget|øya|ia)|kontoret|ekspedisjon|expedition|klassen|\bKNM\b|museum/i

const KILDER = {
  by: { raa: { "by-id": byId, by: (raa) => byer(raa["by-id"]) }, lag: (r) => rader(utenNavn(medFolketall(r.by), IKKE_BY), { krav: (v) => v.t }) },
  oy: { raa: { oy: () => wikidata(type("Q23442"), { min: 9, fra: 3, merker: "(wdt:P17|wdt:P206)", punkt: true }), "oy-sverige": () => wikidata("?x wdt:P31 wd:Q23442 ; wdt:P17 wd:Q34 .", { min: 3, merker: "(wdt:P17|wdt:P206)", punkt: true }) }, lag: (r) => rader(utenNavn(samlet(kjent(r.oy, 3, 9), r["oy-sverige"]), IKKE_OY), { krav: oymerker }) },
  sund: { raa: { sund: () => wikidata(type("Q37901", "Q491713"), { min: 6, merker: LAND, punkt: true }) }, lag: (r) => rader(samlet(kjent(r.sund, 2, 7), kartverket("sundISjø", "D", 1))) },
  bukt: { raa: { bukt: () => wikidata(type("Q39594", "Q1322134"), { min: 8, merker: LAND, punkt: true }) }, lag: (r) => rader(samlet(kjent(Object.fromEntries(Object.entries(r.bukt).filter(([, v]) => Object.values(v.l).some((n) => BUKT.test(n)) && ![v.l.nb, v.l.en].some((n) => IKKE_BUKT.test(n ?? "")))), 2, 10), Object.fromEntries(Object.entries(kartverket("vikISjø", "G", 1)).filter(([n]) => /bukta?$/.test(n))))) },
  fjell: { raa: { fjell: () => wikidata(`VALUES ?l { ${["Q39", "Q40", "Q38", "Q142", "Q183", "Q215", "Q347"].map((q) => `wd:${q}`).join(" ")} } ?x wdt:P17 ?l ; wdt:P31 wd:Q8502 .`, { min: 7, merker: LAND, punkt: true }) }, lag: (r) => rader(kjent(Object.fromEntries(Object.entries(r.fjell).filter(([, v]) => iAlpene(v))), 2, 8)) },
  plass: { raa: { plass: () => wikidata(type("Q174782"), { min: 7, merker: LAND }) }, lag: (r) => rader(utenNavn(norskFra(3, kjent(r.plass, 2, 8)), IKKE_PLASS)) },
  gate: { raa: { gate: () => wikidata(type("Q79007"), { min: 7, merker: LAND }) }, lag: (r) => rader(utenNavn(norskFra(3, kjent(r.gate, 2, 8)), IKKE_GATE)) },
  skyskraper: { raa: { skyskraper: () => wikidata(type("Q11303"), { min: 8, merker: LAND }) }, lag: (r) => rader(utenNavn(kjent(r.skyskraper, 2, 9), /fjernsynstårn|tv.?tårn|tv tower|television tower|oriental pearl|menara kuala|x-seed|shimizu|sky city 1000|illinois sky|vehicle assembly|arche de la défense|plasco/i)) },
  kirke: { raa: { kirke: () => wikidata(type("Q16970"), { min: 12, fra: 4, merker: LAND }) }, lag: (r) => rader(utenNavn(norskFra(7, kjent(r.kirke, 4, 14), /stavkirke|domkirke|katedral/i), IKKE_KIRKE)) },
  park: {
    raa: { park: () => wikidata(type("Q22698", "Q46169"), { min: 10, fra: 4, merker: LAND }) },
    lag: (r) => rader(utenNavn(Object.fromEntries(Object.entries(kjent(r.park, 3, 12)).filter(([, v]) => Object.values(v.l).some((n) => PARK.test(n)))), IKKE_PARK)),
  },
  universitet: { raa: { universitet: () => wikidata(type("Q3918"), { min: 16, fra: 6, merker: LAND }) }, lag: (r) => rader(kjent(r.universitet, 5, 18)) },
  grotte: { raa: { grotte: () => wikidata(type("Q35509"), { min: 7, merker: LAND }) }, lag: (r) => rader(kjent(r.grotte, 2, 8)) },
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
  "sted-island": { raa: { "sted-island": () => wikidata("?x wdt:P17 wd:Q189 ; wdt:P625 ?p .", { min: 5 }) }, lag: (r) => rader(kjent(r["sted-island"], 2, 7)) },
  "norsk-sted": { raa: Object.fromEntries(Object.values(VEGER).flat().map((nr) => [`veg-${nr}`, () => vegpunkter(nr)])), lag: norskeSteder },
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
  tennisspiller: { raa: { tennis: () => wikidata(yrke("Q10833314"), { min: 12, fra: 3, merker: BORGER }) }, lag: (r) => folk(kjent(r.tennis, 5, 14)) },
  syklist: { raa: { syklist: () => wikidata(yrke("Q2309784", "Q15117395", "Q19799599"), { min: 15, fra: 3, merker: BORGER }) }, lag: (r) => folk(kjent(r.syklist, 9, 18)) },
  golfspiller: { raa: { golf: () => wikidata(yrke("Q11303721"), { min: 8, merker: BORGER }) }, lag: (r) => folk(kjent(r.golf, 4, 10)) },
  fysiker: fagfolk("fysiker", ["Q169470"], 22, 6, 7, 25),
  kjemiker: fagfolk("kjemiker", ["Q593644"], 22, 6, 7, 25),
  matematiker: fagfolk("matematiker", ["Q170790"], 22, 6, 7, 25),
  biolog: fagfolk("biolog", ["Q864503", "Q18805", "Q2374149", "Q350979", "Q3055126", "Q1225716", "Q15839134", "Q3640160"], 22, 5, 6, 25),
  polfarer: { raa: { polfarer: () => wikidata(yrke("Q13382749"), { min: 5, merker: BORGER }), "polfarer-kategori": () => kategori(["Polfarere"], 2) }, lag: (r) => folk(utenNavn(kjent(samlet(r.polfarer, r["polfarer-kategori"]), 1, 6), IKKE_POLFARER)) },
  tegneserieskaper: { raa: { tegneserieskaper: () => wikidata(yrke("Q715301", "Q11892507", "Q191633", "Q1114448"), { min: 10, fra: 3, merker: BORGER }) }, lag: (r) => folk(kjent(r.tegneserieskaper, 3, 12)) },
  svommer: {
    raa: { svommer: () => wikidata(yrke("Q10843402"), { min: 12, fra: 3, merker: BORGER }), "ikke-svommer": async () => (await sparql(`SELECT DISTINCT ?x WHERE { ${yrke("Q10843402")} { ?x wdt:P106 wd:Q17524364 } UNION { ?x wdt:P106 wd:Q16004431 } }`)).flat() },
    // Many divers and water polo players are called swimmers too.
    lag: (r) => folk(Object.fromEntries(Object.entries(kjent(r.svommer, 4, 14)).filter(([x]) => !r["ikke-svommer"].includes(x)))),
  },
  basketballspiller: fagfolk("basketball", ["Q3665646"], 14, 3, 4, 16),
  ishockeyspiller: fagfolk("ishockey", ["Q11774891"], 12, 3, 4, 14),
  fotballtrener: fagfolk("fotballtrener", ["Q628099"], 20, 8, 10, 24),
  vokalgruppe: { raa: { vokalgruppe: () => wikidata(type("Q216337", "Q641066"), { min: 7, fra: 2, merker: "(wdt:P17|wdt:P495)" }) }, lag: (r) => rader(kjent(r.vokalgruppe, 2, 8)) },
  bokser: { raa: { bokser: () => wikidata(yrke("Q11338576"), { min: 12, merker: BORGER }) }, lag: (r) => folk(kjent(r.bokser, 8, 16)) },
  // Many have only their event: runner, javelin thrower and so on.
  friidrettsutover: { raa: { friidrett: () => wikidata(yrke("Q11513337"), { min: 18, fra: 3, merker: BORGER }), ovelser: () => wikidata(enAv("wdt:P106/wdt:P279?", ["Q12803959", "Q18510502", "Q13724897", "Q13381428", "Q13464497", "Q13382122", "Q17405793", "Q13381689", "Q18534714", "Q13856320", "Q13848274", "Q13854733", "Q21141381"]), { min: 18, fra: 3, merker: BORGER }) }, lag: (r) => folk(kjent(Object.fromEntries(Object.entries(samlet(r.friidrett, r.ovelser)).filter(([, v]) => v.s >= 2)), 14, 22)) },
  "utenlandsk-fotballspiller": {
    raa: { fotball: () => wikidata("?x wdt:P106 wd:Q937857 ; wikibase:sitelinks ?sl . FILTER(?sl >= 18)", { merker: BORGER }) },
    lag: (r) => folk(Object.fromEntries(Object.entries(r.fotball).filter(([, v]) => !v.t.includes(NORGE) && v.s >= (v.no ? 24 : 34)))),
  },
  rapper: { raa: { rapper: () => wikidata(yrke("Q2252262"), { min: 10, merker: BORGER }), hiphop: () => wikidata(sjanger("Q11401", "Q6010"), { min: 10, merker: "(wdt:P27|wdt:P495)" }), "rapper-kategori": () => kategori(["Norske rappere", "Norske hiphopgrupper"]), "hiphop-sjangrer": (raa) => sjangrene(raa.rapper, raa.hiphop) }, lag: (r) => rader(kjent(samlet(iSjanger(r.rapper, r["hiphop-sjangrer"], HIPHOP, r.rapper, 0.15), iSjanger(r.hiphop, r["hiphop-sjangrer"], HIPHOP), r["rapper-kategori"]), 4, 14)) },
  filmkomponist: { raa: { filmkomponist: () => wikidata(yrke("Q1415090"), { min: 12, merker: BORGER }) }, lag: (r) => folk(kjent(r.filmkomponist, 6, 18)) },
  jazzmusiker: { raa: { jazz: () => wikidata(yrke("Q15981151"), { min: 12, merker: BORGER }), "jazz-sjanger": () => wikidata("?x wdt:P136 wd:Q8341 ; wdt:P31 wd:Q5 .", { min: 15, merker: "(wdt:P27|wdt:P495)" }), "jazz-sjangrer": (raa) => sjangrene(raa["jazz-sjanger"]) }, lag: (r) => rader(kjent(samlet(r.jazz, iSjanger(r["jazz-sjanger"], r["jazz-sjangrer"], JAZZ)), 8, 18)) },
  countryartist: { raa: { country: () => wikidata(sjanger("Q83440"), { min: 10, merker: "(wdt:P27|wdt:P495)" }), "country-sjangrer": (raa) => sjangrene(raa.country) }, lag: (r) => rader(kjent(iSjanger(r.country, r["country-sjangrer"], COUNTRY, {}, 0.25), 4, 14)) },
  "elektronisk-artist": {
    raa: { dj: () => wikidata(yrke("Q130857"), { min: 10, merker: BORGER }), elektronisk: () => wikidata(sjanger(...ELEKTRONISK), { min: 10, merker: "(wdt:P27|wdt:P495)" }), "elektronisk-sjangrer": (raa) => sjangrene(raa.dj, raa.elektronisk) },
    lag: (r) => rader(kjent(iSjanger({ ...r.elektronisk, ...r.dj }, r["elektronisk-sjangrer"], ELEKTRO, r.dj), 5, 14)),
  },
  barnebokforfatter: {
    raa: { barnebok: () => wikidata(yrke("Q4853732"), { min: 10, merker: BORGER }), "barnebok-kategori": () => kategori(["Norske barnebokforfattere", "Svenske barnebokforfattere", "Danske barnebokforfattere"]) },
    lag: (r) => folk(kjent(samlet(r.barnebok, r["barnebok-kategori"]), 5, 18)),
  },
  "fantasy-forfatter": { raa: { sf: () => wikidata(yrke("Q18844224"), { min: 8, merker: BORGER }), "sf-sjanger": () => wikidata("VALUES ?o { wd:Q24925 wd:Q132311 } ?x wdt:P136 ?o ; wdt:P31 wd:Q5 .", { min: 10, merker: BORGER }) }, lag: (r) => folk(kjent(samlet(r.sf, r["sf-sjanger"]), 5, 14)) },
  museum: { raa: { museum: () => wikidata(type("Q33506"), { min: 15, fra: 6, merker: LAND }), "norsk-museum": () => wikidata(type("Q33506") + "?x wdt:P17 wd:Q20 .", { merker: LAND }) }, lag: (r) => rader(kjent(samlet(r.museum, r["norsk-museum"]), 6, 18)) },
  slott: { raa: { slott: () => wikidata(type("Q23413", "Q16560", "Q751876"), { min: 15, fra: 6, merker: LAND }) }, lag: (r) => rader(kjent(r.slott, 6, 18), { krav: (v) => ["slott", ...(har(v, EUROPA) || v.t.includes("Q159") ? ["europa"] : [])] }) },
  musikkfestival: { raa: { festival: () => wikidata(type("Q868557"), { min: 8, merker: LAND }), "festival-kategori": () => kategori(["Musikkfestivaler i Norge"], 1) }, lag: (r) => rader(kjent(utenNavn(samlet(r.festival, r["festival-kategori"]), AAR), 1, 10)) },
  fornoyelsespark: { raa: { fornoyelsespark: () => wikidata(type("Q194195", "Q740326", "Q2416723"), { min: 6, merker: LAND }) }, lag: (r) => rader(samlet(kjent(utenNavn(r.fornoyelsespark, /museum/i), 3, 8), kartverket("fornøyelsespark", "C", 1))) },
  kanal: { raa: { kanal: () => wikidata(type("Q12284"), { min: 7, merker: LAND }) }, lag: (r) => rader(kjent(r.kanal, 3, 9)) },
  foss: { raa: { foss: () => wikidata(type("Q34038"), { min: 6, merker: LAND }) }, lag: (r) => rader(samlet(kjent(r.foss, 3, 8), kartverket("foss", "F", 1))) },
  fjellkjede: { raa: { fjellkjede: () => wikidata(type("Q46831"), { min: 12, merker: LAND }) }, lag: (r) => rader(kjent(r.fjellkjede, 5, 18)) },
  oygruppe: { raa: { oygruppe: () => wikidata(type("Q33837", "Q1402592"), { min: 10, merker: LAND }) }, lag: (r) => rader(kjent(r.oygruppe, 4, 16)) },
  innsjo: { raa: { innsjo: () => wikidata("?x wdt:P31/wdt:P279* wd:Q23397 ; wikibase:sitelinks ?sl . FILTER(?sl >= 6)", { merker: LAND }) }, lag: (r) => rader(Object.fromEntries(Object.entries(r.innsjo).filter(([, v]) => v.t.includes(NORGE) || v.s >= (v.no ? 7 : 20))), { krav: (v) => [!v.t.includes(NORGE) && "utland", har(v, EUROPA) && "europa"].filter(Boolean) }) },
  elv: {
    raa: { elv: () => wikidata(type("Q4022"), { min: 12, merker: LAND }) },
    lag: (r) =>
      rader(samlet(Object.fromEntries(Object.entries(r.elv).filter(([, v]) => v.t.includes(NORGE) || v.s >= (v.no ? 10 : 22))), kartverket("elv", "J", 1)), {
        krav: (v) => [har(v, AMERIKA) && "amerika", v.t.length && !har(v, EUROPA) && "utenfor-europa", v.t.includes(NORGE) && "norge", har(v, ASIA) && !har(v, EUROPA) && "asia", har(v, AFRIKA) && "afrika"].filter(Boolean),
      }),
  },
  fotballklubb: {
    raa: { klubb: () => wikidata(type("Q476028"), { min: 10, merker: LAND }), "skotsk-klubb": () => wikidata(`?x wdt:P31 wd:Q476028 ; wdt:P17 wd:Q145 ; schema:description ?d . FILTER(LANG(?d) = "en" && REGEX(?d, "Scot"))`, { min: 4 }) },
    lag: (r) => {
      for (const v of Object.values(r["skotsk-klubb"])) v.t.push("Q22")
      const land = { Q29: "spania", Q38: "italia", Q183: "tyskland", Q31: "belgia", Q39: "sveits", Q347: "sveits", Q40: "osterrike", Q22: "skottland", Q55: "nederland", Q142: "frankrike", Q45: "portugal", Q43: "tyrkia", Q41: "hellas", Q159: "russland", Q155: "brasil", Q414: "argentina" }
      return rader(utenNavn(samlet(r["skotsk-klubb"], Object.fromEntries(Object.entries(r.klubb).filter(([, v]) => v.s >= (v.no ? 6 : 12)))), /landslag|national|under-\d|^Jong | (?:B|C|II|III|Castilla)$/i), { krav: (v) => [...new Set(v.t.map((q) => land[q]).filter(Boolean)), ...(har(v, ["Q145", "Q21"]) && !v.t.includes("Q22") && !IKKE_ENGELSK.test(v.l.en ?? "") ? ["england"] : [])] })
    },
  },
  flytype: { raa: { fly: () => wikidata(type("Q15056993", "Q15056995", "Q15126161"), { min: 14 }) }, lag: (r) => rader(kjent(r.fly, 5, 22)) },
  romfartoy: { raa: { romfart: () => wikidata(type("Q40218", "Q26529", "Q25956", "Q148578", "Q643962", "Q7217761", "Q26540"), { min: 9 }) }, lag: (r) => rader(kjent(r.romfart, 4, 13)) },
  filmselskap: { raa: { filmselskap: () => wikidata(type("Q1762059", "Q375336"), { min: 7, merker: LAND }) }, lag: (r) => rader(kjent(r.filmselskap, 3, 9)) },
  motorsykkelmerke: { raa: { mc: () => wikidata("{ ?x wdt:P31/wdt:P279* wd:Q15081030 } UNION { ?x wdt:P1056 wd:Q34493 }") }, lag: (r) => rader(kjent(r.mc, 1, 3)) },
  magasin: { raa: { magasin: () => wikidata(type("Q41298"), { min: 14, merker: "(wdt:P17|wdt:P495)" }), "magasin-kategori": () => kategori(["Norske ukeblader", "Norske tidsskrifter"]) }, lag: (r) => rader(kjent(samlet(r.magasin, r["magasin-kategori"]), 4, 20)) },
  sykkelritt: { raa: { ritt: () => wikidata(type("Q15091377"), { min: 7, merker: LAND }), "ritt-kategori": () => kategori(["Sykkelritt i Norge"], 1) }, lag: (r) => rader(kjent(utenNavn(samlet(r.ritt, r["ritt-kategori"]), AAR), 3, 9)) },
  eplesort: {
    raa: { eple: () => wikidata(type("Q15731356")) },
    // "Malus domestica 'Gala'" is Gala. A sort no Wikipedia has is a name in a register.
    lag: (r) => rader(Object.values(r.eple).filter((v) => v.s).map((v) => ({ ...v, l: Object.fromEntries(Object.entries(v.l).map(([g, n]) => [g, n.replace(/^Malus .*'(.+)'$/, "$1")])) }))),
  },
  severdighet: {
    raa: {
      ...Object.fromEntries(Object.entries(BYER).map(([by, q]) => [`severdighet-${by}`, () => iByen(q, by === "bergen" ? 1 : by === "oslo" ? 2 : 8)])),
      "severdighet-bergen-kategori": () => kategori(["Severdigheter i Bergen", "Byggverk i Bergen", "Museer i Bergen", "Parker i Bergen"], 1),
      "severdighet-oslo-kategori": () => kategori(["Byggverk i Oslo", "Severdigheter i Oslo", "Parker i Oslo"], 2),
      gate: () => KILDER.gate.raa.gate(),
    },
    lag: ({ gate, ...r }) => {
      for (const [k, x] of Object.entries(r)) for (const v of Object.values(x)) v.t = Object.keys(BYER).filter((by) => k.startsWith(`severdighet-${by}`))
      const alt = samlet(...Object.values(r))
      for (const [x, v] of Object.entries(alt)) {
        if (v.t.includes("oslo")) {
          const vei = x in gate || VEI.test(v.no ?? v.l.nb ?? "")
          v.t = [...v.t.filter((by) => by !== "oslo" || !vei || v.s >= 4), ...(!vei && [v.no, v.l.nb].some((n) => BYGNING.test(n ?? "")) ? ["bygning-oslo"] : [])]
        }
        if (v.t.length === 1 && ["london", "berlin", "stockholm", "roma", "kobenhavn", "oslo"].includes(v.t[0]) && (erLitenStasjon(v) || Object.values(v.l).some((n) => /physical laboratory|(?<!old |art )school$|velopark/i.test(n)))) v.t = []
      }
      return rader(alt, { krav: (v) => (v.no || v.s >= (v.t.includes("bergen") ? 3 : 12) ? v.t : []) })
    },
  },
  skip: { raa: { skip: () => wikidata(type("Q11446"), { min: 12 }) }, lag: (r) => rader(kjent(r.skip, 2, 14)) },
  dyr: {
    raa: { "norske-arter": norskeArter, arter: (raa) => arter(raa["norske-arter"]) },
    // Norwegian names only, and the English one: no Swedish or scientific names.
    lag: (r) => rader(Object.values(r.arter).filter((v) => v.t.includes("Animalia")).map((v) => ({ ...v, l: { nb: stor(v.l.nb ?? v.no), nn: v.l.nn, en: v.l.en } })), { andre: ["nb", "nn"], krav: (v) => ["dyr", ...Object.entries(DYREGRUPPER).flatMap(([id, g]) => (g.some((x) => v.t.includes(x)) ? [id] : []))] }),
  },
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
    if (!existsSync(fil)) writeFileSync(fil, JSON.stringify(await hent(raa)))
    raa[kilde] = JSON.parse(readFileSync(fil, "utf8"))
  }
  const ut = k.lag(raa)
  // One row per line, so a new fetch gives a readable diff.
  writeFileSync(path.join(rot, "features/spill/data/stegern-reserve", `${navn}.json`), `[\n${ut.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`)
  console.log(`${navn}: ${ut.length} rader`)
}
