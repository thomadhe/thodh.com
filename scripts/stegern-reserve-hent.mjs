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

async function hentTekst(url, valg = {}, forsok = 12) {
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
const PREFIKS = `PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX p: <http://www.wikidata.org/prop/> PREFIX ps: <http://www.wikidata.org/prop/statement/> PREFIX wikibase: <http://wikiba.se/ontology#> PREFIX schema: <http://schema.org/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> PREFIX skos: <http://www.w3.org/2004/02/skos/core#> PREFIX xsd: <http://www.w3.org/2001/XMLSchema#> PREFIX bd: <http://www.bigdata.com/rdf#> PREFIX mwapi: <https://www.mediawiki.org/ontology#API/> `
/** The rows of a query: ids without their address, texts without quotes and language. */
async function sparql(query) {
  await vent(1000)
  // Every other time query.wikidata.org is asked to take the parts in the order they are written: its own order can be hundreds of times slower.
  const somSkrevet = query.replace(/WHERE \{/, 'WHERE { hint:Query hint:optimizer "None" .')
  const sporr = (adresse, forsok, tekst = query) => hentTekst(adresse, { method: "POST", headers: { Accept: "text/tab-separated-values", "Content-Type": "application/sparql-query" }, body: PREFIKS + tekst }, forsok)
  let t = ""
  for (let n = 0; !t; n++) {
    try {
      t = await (n % 3 === 2 ? sporr("https://qlever.dev/api/wikidata", 1) : sporr("https://query.wikidata.org/sparql", 1, n % 3 ? somSkrevet : query))
    } catch (e) {
      if (n === 15) throw e
      if (!n) console.error(`    ${query.slice(0, 200)}`)
      await vent(n % 3 === 2 ? 5000 : e.vent || 1000)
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
async function kategori(navn, under = 0, sprak = "no") {
  const id = new Set()
  for (let sett = navn; sett.length; under--) {
    const neste = []
    for (const k of sett)
      for (const [x, tittel] of await sparql(`SELECT ?x ?t WHERE { SERVICE wikibase:mwapi { bd:serviceParam wikibase:endpoint "${sprak}.wikipedia.org" ; wikibase:api "Generator" ; mwapi:generator "categorymembers" ; mwapi:gcmtitle "${sprak === "no" ? "Kategori" : "Category"}:${k}" ; mwapi:gcmlimit "max" . ?x wikibase:apiOutputItem mwapi:item . ?t wikibase:apiOutput mwapi:title } }`))
        if (/^(?:Kategori|Category):/.test(tittel)) neste.push(tittel.slice(9))
        else if (x && !/^(?:Mal|Portal|Liste over|Template|List of|Lists of|Draft)/.test(tittel)) id.add(x)
    sett = under > 0 ? neste : []
  }
  const ut = await wikidata(`VALUES ?x { ${[...id].map((q) => `wd:${q}`).join(" ")} } `)
  // Known enough here to be left in, as what is from Norway (see `kjent`).
  if (sprak === "no") for (const v of Object.values(ut)) v.t = [NORGE]
  return ut
}

/** What is in categories, asked of Wikipedia itself: Wikidata's service finds nothing in some whose names have accents. */
async function kategoriDirekte(navn, sprak = "no") {
  const id = new Set()
  for (const k of navn)
    for (let mer = ""; ; ) {
      const j = JSON.parse(await hentTekst(`https://${sprak}.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&generator=categorymembers&gcmnamespace=0&gcmlimit=max&prop=pageprops&ppprop=wikibase_item&gcmtitle=${encodeURIComponent(`${sprak === "no" ? "Kategori" : "Category"}:${k}`)}${mer}`, {}, 8))
      for (const s of j.query?.pages ?? []) if (s.pageprops?.wikibase_item && !/^List/.test(s.title)) id.add(s.pageprops.wikibase_item)
      await vent(300)
      if (!j.continue) break
      mer = Object.entries(j.continue).map(([k, v]) => `&${k}=${encodeURIComponent(v)}`).join("")
    }
  const ut = await wikidata([...id])
  if (sprak === "no") for (const v of Object.values(ut)) v.t = [NORGE]
  return ut
}

/** The ids of what these Wikipedia pages link to ("List of former WWE personnel (A–C)"). What they are, the caller asks. */
async function lenker(sider, sprak = "en") {
  const id = new Set()
  for (const side of sider)
    for (let mer = ""; ; ) {
      const j = JSON.parse(await hentTekst(`https://${sprak}.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&generator=links&gplnamespace=0&gpllimit=max&redirects=1&prop=pageprops&ppprop=wikibase_item&titles=${encodeURIComponent(side)}${mer}`, {}, 8))
      for (const s of j.query?.pages ?? []) if (s.pageprops?.wikibase_item) id.add(s.pageprops.wikibase_item)
      await vent(300)
      if (!j.continue) break
      mer = Object.entries(j.continue).map(([k, v]) => `&${k}=${encodeURIComponent(v)}`).join("")
    }
  return [...id]
}
/** Those of these ids that `hva` holds for. */
const deSom = async (id, hva) => [...new Set((await forHver(id, "?x", hva)).flat())]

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
const medNavn = (ting, re) => Object.fromEntries(Object.entries(ting).filter(([, v]) => [v.no, v.l.nb, v.l.en, v.l.sv].some((n) => n && re.test(n))))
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
  // July to September 2027.
  setesdal: /^(?:Bykle|Valle|Bygland|Evje og Hornnes|Iveland)$/,
  romsdal: (k) => /^(?:Rauma|Molde|Aukra)$/.test(k.kommune) || (k.kommune === "Vestnes" && k.lon > 6.8) || (k.kommune === "Hustadvika" && k.lon < 7.33),
  nordfjord: (k) => /^(?:Stad|Bremanger|Gloppen|Stryn)$/.test(k.kommune) || (k.kommune === "Kinn" && k.lat > 61.75),
  sunnmore: (k) => k.knr.startsWith("15") && /^(?:Ålesund|Haram|Giske|Sula|Sykkylven|Stranda|Fjord|Ørsta|Volda|Hareid|Ulstein|Herøy|Sande|Vanylven|Vestnes)$/.test(k.kommune),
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
    if (k.type === "adressenavn" && k.knr === "4601") for (const n of k.navn) legg(n, k, "gate-bergen")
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
  "sor-korea": [20000, "KR"], "new-zealand": [1000, "NZ"], belgia: [7000, "BE"], "sentral-asia": [10000, "KZ", "UZ", "TM", "KG", "TJ"], norrland: [200, "SE.14", "SE.23", "SE.24", "SE.07", "SE.03"], "catalonia-valencia": [1500, "ES.56", "ES.60"],
  balkan: [10000, "BA", "HR", "ME", "MK", "AL", "XK", "BG", "RS", "SI", "RO", "GR"],
}
/**
 * The towns there by GeoNames (cities500.txt in the raw folder, from https://download.geonames.org/export/dump/, CC BY 4.0),
 * with their names from Wikidata. The tags are the regions; Istanbul and Edirne are on the Balkans too.
 */
async function byId(bare) {
  const omrader = Object.entries(BYOMRADER).filter(([id]) => bare(id))
  const merker = new Map()
  for (const r of readFileSync(path.join(RAA, "cities500.txt"), "utf8").trimEnd().split("\n").map((l) => l.split("\t"))) {
    if (r[7] === "PPLX") continue
    const m = omrader.filter(([, [min, ...hvor]]) => Number(r[14]) >= min && (hvor.includes(r[8]) || hvor.includes(`${r[8]}.${r[10]}`))).map(([id]) => id)
    if (bare("balkan") && r[8] === "TR" && /^(?:Istanbul|Edirne|Tekirdağ|Kırklareli|Çorlu)$/.test(r[1])) m.push("balkan")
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
async function iByen(by, min, vei = "wdt:P131*") {
  const alle = await sparql(`SELECT DISTINCT ?x WHERE { ?x ${vei} wd:${by} ; wikibase:sitelinks ?s . FILTER(?s >= ${min}) }`)
  const sett = await forHver(alle.map(([x]) => x), "?x", `?x wdt:P31 ?t . ?t wdt:P279* ?o . FILTER(?o IN (${SEVERDIGHET.map((q) => `wd:${q}`).join(", ")}))`)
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
const OYLAND = { japan: ["Q17"], frankrike: ["Q142", "Q30971", "Q33788", "Q17070", "Q17012", "Q17054", "Q17063", "Q34617", "Q35555", "Q25362", "Q126125", "Q129003"], usa: ["Q30", "Q16635", "Q1183", "Q11703", "Q16641", "Q16644"], canada: ["Q16"], thailand: ["Q869"] }
const IKKE_OY = /national park|ghetto|reefs|^sealand$|^kriegers flak$/i
/** Which narrower prompts an island answers, by country and position. */
function oymerker(v) {
  const britisk = har(v, ["Q145", "Q785", "Q25230", "Q9676"]) && innen(v, 49, 61.5, -14, 2.5) && v.no !== "Irland (øy)" && v.l.en !== "Ireland"
  const baltisk = har(v, ["Q34", "Q35", "Q33", "Q191", "Q211", "Q37", "Q36", "Q183", "Q159"]) && innen(v, 53.6, 65.95, 9.4, 30.5) && (v.p[1] > 12.4 || v.p[0] < 56.3) && !innen(v, 60.3, 65, 24.5, 31) && !I_INNSJO.some((x) => innen(v, ...x))
  const atlantisk = v.t.includes("Q97") || (har(v, ["Q189", "Q4628", "Q27", "Q1011", "Q1039", "Q223"]) && !innen(v, 70, 84, -30, 0)) || (britisk && innen(v, 49, 61.5, -14, -4.9)) || innen(v, 27, 40, -32, -13)
  return [britisk && "storbritannia", baltisk && "ostersjoen", v.t.includes("Q34") && "sverige", v.t.includes("Q224") && "kroatia", v.t.includes("Q38") && "italia", ...Object.entries(OYLAND).map(([id, q]) => har(v, q) && id), atlantisk && "atlanterhavet", (innen(v, 27.4, 29.5, -18.4, -13.2) || innen(v, 36.8, 40, -31.5, -24.8) || innen(v, 30, 33.3, -17.4, -15.7)) && "makaronesia"].filter(Boolean)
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

// July to September 2027. ---------------------------------------------------------------------------------------------
/** Several sources as one, each thing tagged with the groups it is in: the narrower prompts it answers. */
const merket = (grupper) => {
  const ut = {}
  for (const [merke, ting] of Object.entries(grupper)) for (const [x, v] of Object.entries(ting)) (ut[x] ??= { ...v, t: [] }).t.push(merke)
  return ut
}
const merkede = { krav: (v) => v.t }
const beskrevet = (ting, hva, re) => Object.fromEntries(Object.entries(ting).filter(([x]) => !hva[x] || re.test(hva[x])))
/** The people a source has by occupation, and what their descriptions say (<kilde>-hva). */
const medHva = (kilde, hvor, valg) => ({ [kilde]: () => wikidata(hvor, { merker: BORGER, ...valg }), [`${kilde}-hva`]: (raa) => beskrivelser(raa[kilde]) })
/** A question asked for one id at a time: the services give up on a long list of large groups. */
async function delt(ider, hvor, fra, valg) {
  const id = new Set()
  for (const q of ider) for (const [x] of await sparql(`SELECT DISTINCT ?x WHERE { ${hvor(q)} ?x wikibase:sitelinks ?s FILTER(?s >= ${fra}) }`)) id.add(x)
  return wikidata([...id], { merker: BORGER, ...valg })
}
const deltHva = (kilde, ider, hvor, fra, valg) => ({ [kilde]: () => delt(ider, hvor, fra, valg), [`${kilde}-hva`]: (raa) => beskrivelser(raa[kilde]) })
/**
 * People born (P569) or dead (P570) between two years, that `fra` Wikipedias have. The dates must be read first and in
 * order, which only Wikidata's own service can be told.
 */
async function levde(felt, fraAar, tilAar, fra, valg, mer = "?x wdt:P31 wd:Q5 .") {
  const naar = [fraAar && `?d >= "${fraAar}-01-01T00:00:00Z"^^xsd:dateTime`, `?d < "${tilAar}-01-01T00:00:00Z"^^xsd:dateTime`].filter(Boolean).join(" && ")
  const id = await sparql(`SELECT DISTINCT ?x WHERE { hint:Query hint:optimizer "None" . ?x wdt:${felt} ?d . hint:Prior hint:rangeSafe true . FILTER(${naar}) ?x wikibase:sitelinks ?s . FILTER(?s >= ${fra}) ${mer} }`)
  return wikidata(id.flat(), { merker: BORGER, ...valg })
}
// One country as it is: the query services plan a list of one badly.
const fraLand = (...q) => q.length === 1 ? `?x wdt:P27 wd:${q[0]} . ` : `VALUES ?land { ${q.map((x) => `wd:${x}`).join(" ")} } ?x wdt:P27 ?land . `
const ILand = (...q) => `VALUES ?land { ${q.map((x) => `wd:${x}`).join(" ")} } ?x wdt:P17 ?land . `
/** One of these occupations, for use with another condition (a UNION first would read everyone). */
const medYrke = (...q) => `VALUES ?o { ${q.map((x) => `wd:${x}`).join(" ")} } ?x wdt:P106 ?o . `
const MUSIKER = ["Q177220", "Q488205", "Q2252262", "Q639669", "Q753110", "Q855091", "Q130857", "Q386854", "Q584301", "Q36834", "Q183945"]
const GRUPPE = "{ ?x wdt:P31 wd:Q215380 } UNION { ?x wdt:P31 wd:Q5741069 } UNION { ?x wdt:P31 wd:Q2088357 } UNION { ?x wdt:P31 wd:Q9212979 } UNION { ?x wdt:P31 wd:Q216337 } UNION { ?x wdt:P31 wd:Q641066 } UNION { ?x wdt:P31 wd:Q56816954 } UNION { ?x wdt:P31 wd:Q281643 } "
const bandFra = (q) => `{ ?x wdt:P495 wd:${q} . ?x wdt:P31 ?k . FILTER(?k IN (wd:Q215380, wd:Q5741069, wd:Q2088357, wd:Q9212979, wd:Q216337, wd:Q641066, wd:Q56816954, wd:Q281643)) } UNION { ?x wdt:P31 wd:Q215380 . ?x wdt:P17 wd:${q} }`
const KUNSTNER = ["Q1028181", "Q3391743", "Q1281618", "Q11569986", "Q15296811", "Q1925963", "Q644687", "Q483501"]
const FORFATTER = ["Q36180", "Q6625963", "Q49757", "Q214917", "Q12144794", "Q15949613", "Q4853732", "Q11774202", "Q18844224"]
const SKRIVER = /writer|author|novel|poet|playwright|dramat|essay|literary|forfatter|lyriker|dikter|dramatiker|skribent|storytell|fabul|memoir|troubadour|journalist|philosoph|filosof/i
/** Who sings or plays, where "producer" and "artist" also let film people in. */
const SANG = /music|musik|sing(?:er|ing)|sanger|vokal|vocal|\bband\b|songwriter|låtskriv|visesang|composer|komponist|\bDJ\b|disc jockey|pianist|gitar|guitar|drumm|tromm|bassist|rapper|cantaut|recording|group|gruppe|duo|trio|quartet|quintet|orchestra|\bact\b|tenor|soprano|sopran|baritone|violin|saxoph|trumpet|conductor|dirigent/i
const LYD = /music|musik|singer|sanger|vokal|vocal|band|songwriter|låtskriv|visesang|composer|komponist|DJ|pianist|gitar|guitar|drumm|tromm|bass|artist|rapper|producer|produsent/i
const BRITISK = ["Q145", "Q161885", "Q174193", "Q21", "Q22", "Q25", "Q26", "Q179876", "Q230791"]
const BRITISK_HVA = /british|english|scottish|welsh|northern irish|britisk|engelsk|skotsk|walisisk|nordirsk/i
const SPANSK_HVA = /spanish|catalan|basque|valencian|spansk|katalansk|baskisk/i
const FAGLIG = {
  maler: /paint|artist|maler|kunstner|drawer|draughts|draftsman|printmak|engrav|graphic|grafik|sculpt|billedhugger|skulpt|fresco|miniatur|illumin|architect|illustrat|muralist|cartoon/i,
  skulptor: /sculpt|artist|skulpt|billedhugger|kunstner|carver|architect|goldsmith|ceramic/i,
  arkitekt: /archit|arkitekt|urban|byplan|engineer|designer|builder/i,
  illustrator: /illustr|children|barn|bildebok|picture book|cartoon|tegner|artist|fairy|drawer|author|writer|kunstner/i,
  mote: /fashion|design|mote|couturier|shoe|stylist|tailor|clothing|businesswoman/i,
  sjakk: /chess|sjakk/i,
  baseball: /baseball|pitcher|outfielder|MLB/i,
  loper: /run|løp|athlet|friidrett|marathon|maraton|steeplechase|hinder/i,
  klatrer: /climb|mountain|alpin|klatr|fjell|explorer|sherpa/i,
  bryter: /wrestl|bryt/i,
  spion: /\bsp(?:y|ies)\b|spion|agent|espionage|intelligence|mole\b|etterretning|traitor|courtesan|double cross|resistance|saboteur|cryptograph/i,
  psykolog: /psycholog|psychiatr|psychoanal|psychother|psykolog|psykiater|psykoanal|neurolog|philosoph|pedagog|educat|physician|cognitive|therap|behavio/i,
  astronom: /astro|cosmo|kosmo|physic|fysik|planetar|math|space scien|polymath|instrument|selenograph|uranograph/i,
  data: /comput|programm|software|internet|web|tech|microsoft|apple|google|hacker|cryptograph|data|informati|cyber|developer|IT\b|founder|electronic|game design|linux|unix|artificial intell/i,
  kokk: /chef|cook|kokk|culinar|restaurat|baker|pastry|food|gastronom|mat/i,
  hopper: /ski|hopp/i,
}
/** Women of science: the fields, not what Wikidata also calls scientists (queens who kept herbs). */
const VITENSKAP = ["Q169470", "Q593644", "Q864503", "Q170790", "Q11063", "Q752129", "Q82594", "Q2374149", "Q350979", "Q3055126", "Q520549", "Q1650915", "Q2919046", "Q15976092", "Q39631", "Q1234713", "Q2306091", "Q4773904", "Q3621491", "Q212980", "Q901", "Q18805", "Q15839134", "Q1662561", "Q3640160", "Q81096", "Q901402"]
const FORSKER = /scien|physic|chem|biolog|mathem|astro|medic|physician|botan|zoolog|geolog|paleont|archaeolog|anthropolog|primatolog|genetic|engineer|programm|comput|psycholog|neuro|forsk|fysik|kjemi|matemat|lege\b|virolog|bacteriol|immunol|ecolog|crystallog|entomolog|ornitholog|meteorolog|geophys|seismolog|economist|naturalist|pharmac|ethol|oceanograph|philosoph|inventor|cardiolog|pediatr|epidemiolog|nurse/i

/** Things of a kind in the world, those with Norwegian articles from `norsk` Wikipedias and the rest from `ellers`. */
const slagAv = (q, ellers, valg) => () => wikidata(type(...q), { min: ellers, merker: LAND, ...valg })
/** What there is to see in a country, of what `min` Wikipedias have. */
async function iLandet(land, min, ikke) {
  const alle = await sparql(`SELECT DISTINCT ?x WHERE { ?x wdt:P17 wd:${land} ; wdt:P625 ?p ; wikibase:sitelinks ?s . FILTER(?s >= ${min}) }`)
  const id = alle.map(([x]) => x)
  const sett = new Set(await deSom(id, `?x wdt:P31 ?t . ?t wdt:P279* ?o . FILTER(?o IN (${[...SEVERDIGHET, "Q839954", "Q46169", "Q8502", "Q8072", "Q34038", "Q35509", "Q9259", "Q1370598", "Q40080", "Q150784", "Q23413"].map((q) => `wd:${q}`).join(", ")}))`))
  for (const x of await deSom(id, "?x wdt:P1435 wd:Q9259 .")) sett.add(x)
  if (ikke) for (const x of await deSom([...sett], `?x wdt:P131/wdt:P131?/wdt:P131? wd:${ikke} .`)) sett.delete(x)
  return wikidata([...sett])
}
const IKKE_SEVERDIGHET = /station|stasjon|airport|lufthavn|flyplass|universit|power plant|kraftverk|hospital|sykehus|\bschool\b|expressway|motorway|\bline\b|circuit|racecourse|embassy|ambassade|prison|fengsel|detention|\bcamp\b|leir\b|district|province|prefecture|disaster|metro\b|subway|oil field|army|headquarters|air base|naval/i
const SEVERDIGHETER = { tyrkia: ["Q43", "Q534799"], japan: ["Q17"], hellas: ["Q41"], india: ["Q668"], kina: ["Q148"] }

/** Things people buy, by what their maker makes, is or works with, for "et sportsmerke" and the like. */
const VARER = {
  sport: ["Q768186", "Q645292", "Q172226", "Q1929383"], luksus: ["Q949715", "Q178794", "Q1941779", "Q161439", "Q467505"], sminke: ["Q131207", "Q1190910", "Q12752882", "Q131746", "Q3246832", "Q184191"], sko: ["Q22676", "Q161928", "Q1929383"], leketoy: ["Q11422", "Q131436", "Q168658"],
  hvitevare: ["Q212920", "Q37828", "Q186263", "Q124441", "Q101674", "Q36539", "Q203789", "Q211841", "Q954087"], dekk: ["Q169545"], drivstoff: ["Q862571", "Q205495", "Q39558", "Q22656"], vann: ["Q178921", "Q1049049", "Q1881858"], vin: ["Q282", "Q134862", "Q156362"], mat: ["Q540912", "Q2095", "Q40050", "Q5159627", "Q195", "Q147538", "Q185583", "Q749316", "Q768267", "Q178359", "Q13270", "Q44"],
}
const merkevare = (q) => () => wikidata(`VALUES ?v { ${q.map((x) => `wd:${x}`).join(" ")} } { ?x wdt:P1056 ?v } UNION { ?x wdt:P452 ?v } UNION { ?x wdt:P31 ?v } UNION { ?x wdt:P366 ?v } ?x wdt:P31 ?k .`, { min: 3, fra: 1, merker: LAND })
const FIRMASLAG = ["Q783794", "Q4830453", "Q6881511", "Q431289", "Q167270", "Q131734", "Q156362", "Q507619", "Q43229"]
// Universities, clubs, magazines, power stations, exchanges, agencies, trains, ships, games, perfumes, foods.
const IKKE_FIRMASLAG = ["Q3918", "Q38723", "Q847017", "Q1002697", "Q159719", "Q11691", "Q327333", "Q870", "Q11446", "Q7889", "Q131436", "Q131746", "Q2095", "Q44", "Q282", "Q10273457", "Q47461344", "Q35127", "Q484652", "Q48204", "Q163740", "Q3957", "Q486972", "Q22676", "Q178794"]
// Makers of much else, and shops: nobody would call them a make of this.
const IKKE_VARE = {
  sminke: /^(?:adidas|unilever|zara|mango|cargill|kimberly|essity|colgate|reckitt|head & shoulders|remington|sanex|superdrug|edgewell|jeunesse|neolife|beiersdorf|comme des|burton)/i,
  luksus: /^(?:casio|mango|massimo|pull&bear|banana republic|victorinox|nixon|sean john|swatch|international heritage|dkny)/i,
  hvitevare: /^(?:the home depot|lowe's|zil$|international harvester|medion|bodum)/i,
  dekk: /^(?:delticom|kwikfit|genan|innoson)/i,
  drivstoff: /^(?:rockefeller|assurance|charles pratt|seven sisters|ineos)/i,
  vann: /^(?:jinro|uni-president|cervecer|central de)/i,
  vin: /^jinro/i,
  mat: /^(?:altria|virgin|carrefour|tatagruppen|cargill|ellingsen|herbalife)/i,
  sport: /^(?:hasbro|coop|obs)/i,
  britisk: /^(?:mercedes|morgan stanley|fitch|mars$)/i,
  japansk: /^(?:experis|the pokémon center|shinkansen)/i,
  dansk: /^(?:7-eleven|bdo|euronext|tuifly)/i,
}
const IKKE_MERKE = /kraftverk|power station|power plant|\bcode\b|QR-|manufacturing$|guild|museum|festival|company of|list of|industry|\bfeed\b|brewery museum|university|ministry|institute|association|union\b|oil field|pipeline|refinery|raffineri|\bmine\b/i
const SELSKAP_FRA = { dansk: ["Q35", 2], finsk: ["Q33", 3], britisk: ["Q145", 6], japansk: ["Q17", 8] }
const FIRMATYPE = ["Q4830453", "Q431289", "Q783794", "Q6881511", "Q891723", "Q167270", "Q46970", "Q507619", "Q22687", "Q131734", "Q18127", "Q210167", "Q1137109", "Q1002697", "Q2085381", "Q41298"]

/** The wikitext of pages (their first section only with `topp`), by title, without references and comments. */
async function wikitekst(titler, sprak = "en", topp = false) {
  const ut = {}
  for (let i = 0; i < titler.length; i += topp ? 50 : 1) {
    const j = JSON.parse(await hentTekst(`https://${sprak}.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&prop=revisions&rvprop=content&rvslots=main&redirects=1${topp ? "&rvsection=0" : ""}&titles=${encodeURIComponent(titler.slice(i, i + (topp ? 50 : 1)).join("|"))}`, {}, 10))
    const fra = Object.fromEntries([...(j.query.normalized ?? []), ...(j.query.redirects ?? [])].map((x) => [x.to, x.from]))
    for (const p of j.query.pages) {
      const t = p.revisions?.[0].slots.main.content.replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>|<!--[\s\S]*?-->/g, "")
      if (t) ut[fra[p.title] ?? p.title] = t
    }
    await vent(1500)
  }
  return ut
}
const utenLenker = (t) => t.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/\{\{(?:nowrap|lang\|[a-z-]+|lang-[a-z]+|langx\|[a-z-]+|transl(?:iteration)?\|[a-z-]+|small|native name\|[a-z]+)\|([^{}]*?)\}\}/gi, "$1").replace(/'{2,}/g, "")
/** The nicknames in a club's infobox: one each line, bullet or comma, without what they mean in English. */
function kallenavnI(t) {
  const m = utenLenker(t).match(/\|\s*(?:nickname|nicknames|kallenavn|tilnavn|smeknamn)\s*=([\s\S]*?)(?=\n\s*\||\n\s*\}\})/i)
  if (!m) return []
  return m[1]
    .replace(/<br\s*\/?>|\n|\*/gi, "|")
    .replace(/\{\{[^|{}]*|\}\}|<[^>]*>/g, "|")
    .replace(/\([^)]*\)|\[[^\]]*\]/g, "")
    .split(/[|,;/]|\bor\b|\beller\b/)
    .map((x) => x.replace(/^[\s"“”«»'’.–-]+|[\s"“”«»'’.–-]+$/g, "").replace(/^(?:the|a|og|and)$/i, ""))
    .filter((x) => x.length > 2 && x.length < 40 && /^[\p{Lu}\d]|^(?:the|de|di|die|der|los|las|la|el|les|le|il|i|o|os|as)\s/iu.test(x) && !/=|\d{4}|list|citation|small/i.test(x))
    .map((x) => x.replace(/^\p{Ll}/u, (c) => c.toUpperCase()))
}
/** Names that are not things with an id: [name, how well known what it names is], the best known first, each once. */
const IDRETT = /player|footballer|spiller|athlete|coach|trener|manager|boxer|bokser|wrestl|bryter|cyclist|syklist|driver|kjører|racer|racing|rider|swimmer|svømmer|sprinter|runner|løper|skier|skiløper|golfer|fighter|martial|mixed|jumper|hopper|tennis|gymnast|skater|surfer|jockey|pitcher|catcher|baseman|outfielder|quarterback|thrower|kaster|climber|klatrer|darts|snooker|weightlift|bodybuild|strongman|sumo|judo|karate|referee|dommer|biathlete|skiskytter|sport|idrett|olympi|keeper|striker|midfielder|goalkeeper|decathl|heptathl|cricketer|rower|sailor|canoe|chess/i
const IKKE_IDRETT = /politic|politik|president|prime minister|statsminister|singer|sanger|rapper|musician|musik|novelist|writer|forfatter|revolution|actor and director|serial killer|criminal|pornographic|physicist|astronaut/i
const LANDNAVN = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").flatMap((a, _, alle) => alle.flatMap((b) => ["nb", "en"].map((sprak) => new Intl.DisplayNames(sprak, { type: "region", fallback: "none" }).of(a + b)))).filter(Boolean)
const barenavn = (par, merke) => {
  const ut = {}
  for (const [n, s] of par) {
    const k = bare(n)
    if (k.length > 1 && !(ut[`${merke} ${k}`]?.s >= s)) ut[`${merke} ${k}`] = { s, no: "", l: { mul: n }, a: [], e: [], t: [] }
  }
  return ut
}
/** The thing's name says it is one: the classes in Wikidata also hold winners, films and players. */
const PRISNAVN = /pris|prize|award|prix|premi|nobel|booker|pulitzer|medal|stipend|legat|preis|cena|nagrada|palkinto|prijs|ordre|dropinn|goncourt|renaudot|femina|médicis|brage|dagger|hugo|nebula|edgar/i
const GOLFTURNERING = /open|masters|championship|classic|\bcup|tournament|invitational|pga|skins|trophy|pro-am|match ?play|mesterskap|mästerskap|series|liv golf|challenge|\btour\b|sommer-OL|grand slam/i
/** A cup for clubs: no leagues, no national teams. */
const CUP = /cup|pokal|copa|coupe|coppa|ta[çc]a|kupa|beker|trophy|troph[ée]e|shield|champions league|mesterliga|europaliga|europa league|conference league|libertadores|sudamericana|superc|cupen/i
const IKKE_CUP = /nations|nasjon|asian cup|africa cup|copa am[ée]rica|gold cup|under-?\d|\bu-?\d\d|olympic|national team|qualif|landslag|europamesterskap|verdensmesterskap|afrikamesterskap|confederations|na[çc]ões|futsal|beach|island games|nordisk mesterskap/i
const NYE_BYER = ["sor-korea", "new-zealand", "belgia", "sentral-asia", "norrland", "catalonia-valencia"]
/** The Baltic and its bays, for the towns on it. */
const OSTERSJOEN = ["Q545", "Q122574", "Q14686", "Q13234218", "Q1649939", "Q174731"]

/** Only what is in Africa: the countries are too many to ask for with a common type. */
const iAfrika = (ting) => Object.fromEntries(Object.entries(ting).filter(([, v]) => har(v, AFRIKA)))

const KILDER = {
  by: {
    raa: {
      "by-id": () => byId((id) => !NYE_BYER.includes(id)),
      by: (raa) => byer(raa["by-id"]),
      "by-id-2": () => byId((id) => NYE_BYER.includes(id)),
      "by-2": (raa) => byer(raa["by-id-2"]),
      "by-ostersjoen": async () => {
        const id = [...new Set([...Object.keys(await kategori(["Port cities and towns of the Baltic Sea"], 1, "en")), ...(await sparql(`SELECT DISTINCT ?x WHERE { VALUES ?h { ${OSTERSJOEN.map((q) => `wd:${q}`).join(" ")} } ?x wdt:P206 ?h ; wdt:P31/wdt:P279* wd:Q486972 . }`)).flat()])]
        return wikidata(await deSom(id, "?x wdt:P31/wdt:P279* wd:Q486972 ."), { min: 4 })
      },
    },
    lag: (r) => {
      for (const v of Object.values(r["by-ostersjoen"])) v.t = ["ostersjoen"]
      return rader(utenNavn(samlet(medFolketall({ ...r.by, ...r["by-2"] }), r["by-ostersjoen"]), IKKE_BY), { krav: (v) => v.t })
    },
  },
  oy: { raa: { oy: () => wikidata(type("Q23442"), { min: 9, fra: 3, merker: "(wdt:P17|wdt:P206)", punkt: true }), "oy-sverige": () => wikidata("?x wdt:P31 wd:Q23442 ; wdt:P17 wd:Q34 .", { min: 3, merker: "(wdt:P17|wdt:P206)", punkt: true }), "oy-land": () => wikidata(`${ILand(...Object.values(OYLAND).flat())} ?x wdt:P31/wdt:P279* wd:Q23442 .`, { min: 5, merker: "(wdt:P17|wdt:P206)", punkt: true }) }, lag: (r) => rader(utenNavn(samlet(kjent(r.oy, 3, 9), r["oy-sverige"], r["oy-land"]), IKKE_OY), { krav: oymerker }) },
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
    raa: { stadion: () => wikidata("?x wdt:P31/wdt:P279* wd:Q483110 ; wikibase:sitelinks ?sl . FILTER(?sl>=2)"), "stadion-norge": () => wikidata("?x wdt:P17 wd:Q20 ; wdt:P31/wdt:P279* wd:Q483110 .") },
    lag: (r) => {
      for (const v of Object.values(r["stadion-norge"])) v.t = ["norge"]
      for (const [x, v] of Object.entries(r.stadion)) v.t = ["alle", ...(r["stadion-norge"][x] ? ["norge"] : [])]
      for (const v of Object.values(r["stadion-norge"])) if (Object.values(v.l).some((n) => /hopp|vikingskipet|ski|freestyle|biathlon|kunstis|velodrom|birkebeiner|bislett/i.test(n) && !/ski stadion|bislett/i.test(n))) v.t = v.t.filter((t) => t !== "norge")
      return rader(samlet(r.stadion, r["stadion-norge"]), { krav: (v) => v.t })
    },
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
  musikkfestival: { raa: { festival: () => wikidata(type("Q868557"), { min: 8, merker: LAND }), "festival-kategori": () => kategori(["Musikkfestivaler i Norge"], 1) }, lag: (r) => rader(kjent(utenNavn(samlet(r.festival, r["festival-kategori"]), AAR), 1, 10), { krav: (v) => ["alle", ...(v.t.includes(NORGE) ? ["norge"] : [])] }) },
  fornoyelsespark: { raa: { fornoyelsespark: () => wikidata(type("Q194195", "Q740326", "Q2416723"), { min: 6, merker: LAND }) }, lag: (r) => rader(samlet(kjent(utenNavn(r.fornoyelsespark, /museum/i), 3, 8), kartverket("fornøyelsespark", "C", 1))) },
  kanal: { raa: { kanal: () => wikidata(type("Q12284"), { min: 7, merker: LAND }) }, lag: (r) => rader(kjent(r.kanal, 3, 9)) },
  foss: { raa: { foss: () => wikidata(type("Q34038"), { min: 6, merker: LAND }) }, lag: (r) => rader(samlet(kjent(r.foss, 3, 8), kartverket("foss", "F", 1))) },
  fjellkjede: { raa: { fjellkjede: () => wikidata(type("Q46831"), { min: 12, merker: LAND }) }, lag: (r) => rader(kjent(r.fjellkjede, 5, 18)) },
  oygruppe: { raa: { oygruppe: () => wikidata(type("Q33837", "Q1402592"), { min: 10, merker: LAND }) }, lag: (r) => rader(kjent(r.oygruppe, 4, 16)) },
  innsjo: { raa: { innsjo: () => wikidata("?x wdt:P31/wdt:P279* wd:Q23397 ; wikibase:sitelinks ?sl . FILTER(?sl >= 6)", { merker: LAND }) }, lag: (r) => rader(Object.fromEntries(Object.entries(r.innsjo).filter(([, v]) => v.t.includes(NORGE) || v.s >= (v.no ? 7 : 20))), { krav: (v) => [!v.t.includes(NORGE) && "utland", har(v, EUROPA) && "europa"].filter(Boolean) }) },
  elv: {
    raa: { elv: () => wikidata(type("Q4022"), { min: 12, merker: LAND }), "elv-sverige": () => wikidata("?x wdt:P17 wd:Q34 ; wdt:P31/wdt:P279* wd:Q4022 .", { min: 2, merker: LAND }) },
    lag: (r) =>
      rader(samlet(Object.fromEntries(Object.entries(r.elv).filter(([, v]) => v.t.includes(NORGE) || v.s >= (v.no ? 10 : 22))), r["elv-sverige"], kartverket("elv", "J", 1)), {
        krav: (v) => [har(v, AMERIKA) && "amerika", v.t.length && !har(v, EUROPA) && "utenfor-europa", v.t.includes(NORGE) && "norge", v.t.includes("Q34") && "sverige", har(v, ASIA) && !har(v, EUROPA) && "asia", har(v, AFRIKA) && "afrika"].filter(Boolean),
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
  // July to September 2027.
  artist: {
    raa: {
      "norsk-artist": () => wikidata(fraLand("Q20") + medYrke("Q177220", "Q488205", "Q2252262", "Q639669", "Q753110", "Q855091", "Q130857", "Q2865819")),
      "norsk-band": () => wikidata(bandFra("Q20")),
      ...medHva("kanadisk-artist", fraLand("Q16") + medYrke(...MUSIKER), { min: 9, fra: 2 }),
      "kanadisk-band": () => wikidata(bandFra("Q16"), { min: 7 }),
      ...medHva("italiensk-artist", fraLand("Q38") + medYrke(...MUSIKER, "Q2865819"), { min: 9, fra: 2 }),
      "italiensk-band": () => wikidata(bandFra("Q38"), { min: 6 }),
      ...medHva("britisk-artist", fraLand("Q145") + medYrke("Q177220", "Q488205", "Q2252262", "Q639669", "Q855091"), { min: 12, fra: 3 }),
      disko: () => wikidata("?x wdt:P136 wd:Q58339 .", { min: 6, merker: "(wdt:P27|wdt:P495)" }),
      "disko-sjangrer": (raa) => sjangrene(raa.disko),
      "disko-verk": (raa) => deSom(Object.keys(raa.disko), "?x wdt:P31 ?t . FILTER(?t IN (wd:Q482994, wd:Q134556, wd:Q7366, wd:Q105543609, wd:Q208569, wd:Q188451, wd:Q222910, wd:Q209939, wd:Q10590726, wd:Q11424, wd:Q169930, wd:Q55850593, wd:Q108346082, wd:Q55850643))"),
      metal: () => wikidata(`VALUES ?g { wd:Q83270 wd:Q38848 wd:Q132438 wd:Q483251 wd:Q483352 wd:Q186170 wd:Q57143 wd:Q484344 wd:Q178145 wd:Q484179 wd:Q486415 wd:Q263734 wd:Q208494 wd:Q20378 wd:Q188539 wd:Q183862 wd:Q211723 wd:Q241662 wd:Q370515 wd:Q617240 wd:Q720959 wd:Q641357 wd:Q856872 wd:Q465978 wd:Q253918 } ?x wdt:P136 ?g . ${GRUPPE}`, { min: 8, fra: 2, merker: "(wdt:P17|wdt:P495)" }),
      "norsk-metal": () => kategori(["Norske metal-band", "Norske black metal-band", "Norske death metal-band", "Norske progressiv metal-band", "Norske gothic metal-band", "Norske thrash metal-band", "Norske folk metal-band", "Norske power metal-band", "Norske doom metal-band", "Norske heavy metal-band"], 2),
      "norsk-metal-en": () => kategori(["Norwegian heavy metal musical groups"], 1, "en"),
      hit60: async () => {
        const sider = [1960, 1961, 1962, 1963, 1964, 1965, 1966, 1967, 1968, 1969].flatMap((aar) => [`List of Billboard Hot 100 top-ten singles in ${aar}`, `List of UK top-ten singles in ${aar}`])
        return wikidata(await deSom(await lenker(sider), "?x wdt:P31 ?t . FILTER(?t IN (wd:Q5, wd:Q215380, wd:Q5741069, wd:Q9212979, wd:Q281643, wd:Q2088357, wd:Q216337, wd:Q641066, wd:Q56816954, wd:Q109940))"))
      },
      "hit60-hva": (raa) => beskrivelser(raa.hit60),
      ...medHva("vokalist", "?x wdt:P106 wd:Q177220 ; wdt:P463 ?b . ?b wdt:P31/wdt:P279* wd:Q215380 .", { min: 10, fra: 3 }),
      "vokalist-stemme": () => wikidata("VALUES ?i { wd:Q17172850 wd:Q7390 } ?x wdt:P1303 ?i ; wdt:P463 ?b ; wdt:P106 ?o . VALUES ?o { wd:Q639669 wd:Q177220 wd:Q488205 }", { min: 10, fra: 3 }),
      bandmedlem: () => wikidata(`{ ?x wdt:P463 ?b } UNION { ?b wdt:P527 ?x } { ?b wdt:P495 wd:Q20 } UNION { ?b wdt:P17 wd:Q20 } ?b wdt:P31/wdt:P279* wd:Q215380 . ?x wdt:P31 wd:Q5 .`),
    },
    lag: (r) => {
      const artist = (kilde, norsk, ellers) => beskrevet(kjent(r[kilde], norsk, ellers), r[`${kilde}-hva`], SANG)
      const metal = kjent(r.metal, 1, 9)
      return rader(
        merket({
          norsk: { ...r["norsk-artist"], ...r["norsk-band"] },
          kanadisk: { ...artist("kanadisk-artist", 2, 12), ...kjent(r["kanadisk-band"], 1, 9) },
          italiensk: { ...artist("italiensk-artist", 2, 12), ...kjent(r["italiensk-band"], 1, 8) },
          britisk: artist("britisk-artist", 3, 16),
          disko: kjent(iSjanger(Object.fromEntries(Object.entries(r.disko).filter(([x]) => !r["disko-verk"].includes(x))), r["disko-sjangrer"], /disco|boogie|hi-nrg|funk|dance/i, {}, 0.3), 1, 8),
          metal: metal,
          "norsk-metal": samlet(r["norsk-metal"], r["norsk-metal-en"], Object.fromEntries(Object.entries(metal).filter(([, v]) => v.t.includes(NORGE)))),
          hit60: beskrevet(Object.fromEntries(Object.entries(r.hit60).filter(([, v]) => v.s >= 3)), r["hit60-hva"], SANG),
          vokalist: { ...beskrevet(kjent(r.vokalist, 3, 12), r["vokalist-hva"], /singer|vocal|sanger|vokal|front|låtskriv|songwriter/i), ...kjent(r["vokalist-stemme"], 3, 12) },
          bandmedlem: r.bandmedlem,
        }),
        { ...merkede, andre: ["nb", "nn", "mul", "en"] },
      )
    },
  },
  musiker: {
    raa: {
      ...medHva("trommeslager", yrke("Q386854"), { min: 6, fra: 2 }),
      ...medHva("pianist", yrke("Q486748", "Q61996187", "Q61947380"), { min: 14, fra: 4 }),
      cellist: () => wikidata(yrke("Q13219637"), { min: 5, merker: BORGER }),
      ...medHva("produsent", yrke("Q183945"), { min: 10, fra: 3 }),
      "norsk-komponist": () => wikidata(fraLand("Q20") + medYrke("Q36834")),
      ...medHva("norsk-klassisk", fraLand("Q20") + medYrke("Q2865819", "Q158852", "Q486748", "Q1259917", "Q13219637", "Q765778", "Q61996187", "Q30903", "Q27914", "Q639669")),
      "norsk-klassisk-kategori": () => kategori(["Norske operasangere", "Norske dirigenter", "Norske klassiske pianister", "Norske fiolinister", "Norske cellister", "Norske organister", "Norske bratsjister", "Norske fløytister"], 1),
      visesanger: () => kategori(["Norske visesangere"], 1),
    },
    lag: (r) =>
      folk(
        merket({
          trommeslager: beskrevet(kjent(r.trommeslager, 2, 8), r["trommeslager-hva"], /drum|percuss|tromm|musici|musik/i),
          pianist: beskrevet(kjent(r.pianist, 4, 18), r["pianist-hva"], /pian|compos|komponi|keyboard|musici|musik|jazz|organ/i),
          cellist: kjent(r.cellist, 1, 5),
          produsent: beskrevet(kjent(r.produsent, 4, 14), r["produsent-hva"], LYD),
          "norsk-komponist": r["norsk-komponist"],
          "norsk-klassisk": { ...beskrevet(r["norsk-klassisk"], r["norsk-klassisk-hva"], /classical|klassisk|opera|conductor|dirigent|violin|fiolin|cell|organ|sopran|soprano|tenor|baryton|baritone|mezzo|konsertpianist|concert pianist|kammermus|flaut|fløyt|bratsj|viola|klarinett|obo|trompet/i), ...r["norsk-klassisk-kategori"] },
          visesanger: r.visesanger,
        }),
        merkede,
      ),
  },
  kunstner: {
    raa: {
      ...medHva("maler", yrke("Q1028181", "Q3391743"), { min: 20, fra: 6 }),
      "norsk-kunstner": () => wikidata(fraLand("Q20") + medYrke(...KUNSTNER, "Q33231")),
      ...medHva("spansk-maler", fraLand("Q29", "Q12544", "Q80702", "Q217196", "Q179293", "Q204920") + medYrke("Q1028181", "Q3391743"), { min: 7, fra: 2 }),
      ...medHva("britisk-kunstner", fraLand(...BRITISK) + medYrke(...KUNSTNER), { min: 9, fra: 2 }),
      ...medHva("skulptor", yrke("Q1281618"), { min: 14, fra: 3 }),
      ...medHva("arkitekt", yrke("Q42973"), { min: 14, fra: 4 }),
      ...medHva("motedesigner", yrke("Q3501317"), { min: 5, fra: 2 }),
      motehus: () => wikidata(type("Q1941779", "Q1618899"), { min: 5, merker: LAND }),
      ...medHva("illustrator", yrke("Q644687"), { min: 8, fra: 2 }),
      "illustrator-barn": (raa) => deSom(Object.keys(raa.illustrator), "?x wdt:P106 wd:Q4853732 ."),
      bokillustrator: () => wikidata("VALUES ?g { wd:Q131539 wd:Q8275050 wd:Q254554 wd:Q699 } { ?b wdt:P136 ?g } UNION { ?b wdt:P31 ?g } ?b wdt:P110 ?x . ?x wdt:P31 wd:Q5 .", { min: 5, fra: 2, merker: BORGER }),
    },
    lag: (r) => {
      const av = (kilde, norsk, ellers, re) => beskrevet(kjent(r[kilde], norsk, ellers), r[`${kilde}-hva`], re)
      return folk(
        merket({
          maler: av("maler", 6, 25, FAGLIG.maler),
          norsk: r["norsk-kunstner"],
          spansk: beskrevet(av("spansk-maler", 2, 9, FAGLIG.maler), r["spansk-maler-hva"], SPANSK_HVA),
          britisk: beskrevet(av("britisk-kunstner", 2, 12, FAGLIG.maler), r["britisk-kunstner-hva"], BRITISK_HVA),
          skulptor: av("skulptor", 3, 16, FAGLIG.skulptor),
          arkitekt: av("arkitekt", 4, 16, FAGLIG.arkitekt),
          mote: { ...av("motedesigner", 1, 6, FAGLIG.mote), ...kjent(r.motehus, 1, 6) },
          illustrator: { ...Object.fromEntries(Object.entries(av("illustrator", 1, 9, FAGLIG.illustrator)).filter(([x]) => r["illustrator-barn"].includes(x) || /child|barn|bildebok|picture book|fairy|eventyr/i.test(r["illustrator-hva"][x] ?? ""))), ...kjent(r.bokillustrator, 1, 6) },
        }),
        merkede,
      )
    },
  },
  forfatter: {
    raa: {
      ...medHva("russisk-forfatter", fraLand("Q159", "Q34266", "Q15180", "Q2184", "Q186096") + medYrke(...FORFATTER), { min: 10, fra: 3 }),
      ...medHva("amerikansk-forfatter", fraLand("Q30") + medYrke(...FORFATTER), { min: 16, fra: 4 }),
      ...medHva("italiensk-forfatter", fraLand("Q38", "Q172579", "Q148540", "Q4948", "Q170174", "Q173065", "Q153529", "Q174306", "Q154849") + medYrke(...FORFATTER), { min: 12, fra: 3 }),
      ...medHva("fransk-forfatter", fraLand("Q142", "Q70972", "Q71084", "Q58326", "Q207162", "Q69808") + medYrke(...FORFATTER), { min: 14, fra: 4 }),
    },
    lag: (r) => {
      const av = (kilde, norsk, ellers, fra) => beskrevet(beskrevet(kjent(r[kilde], norsk, ellers), r[`${kilde}-hva`], SKRIVER), r[`${kilde}-hva`], fra)
      return folk(
        merket({
          russisk: av("russisk-forfatter", 2, 13, /russi|sovjet|soviet/i),
          amerikansk: av("amerikansk-forfatter", 4, 20, /americ|amerik|\bU\.?S\.?\b/i),
          italiensk: av("italiensk-forfatter", 3, 16, /ital|florent|venetian|sicil|sardinian|roman\b|latin|neapolitan|tuscan/i),
          fransk: av("fransk-forfatter", 4, 18, /fren|frans|occitan|breton/i),
        }),
        merkede,
      )
    },
  },
  idrettsutover: {
    raa: {
      brasil: () => wikidata(fraLand("Q155") + medYrke("Q937857"), { min: 13, fra: 3, merker: BORGER }),
      arsenal: () => wikidata("?x p:P54/ps:P54 wd:Q9617 .", { min: 5, merker: BORGER }),
      "barcelona-spiller": () => wikidata("?x p:P54/ps:P54 wd:Q7156 .", { min: 5, merker: BORGER }),
      rosenborg: () => wikidata("?x p:P54/ps:P54 wd:Q186785 .", { merker: BORGER }),
      "rosenborg-kategori": () => kategori(["Fotballspillere for Rosenborg BK"]),
      "arsenal-kvinner": () => kategori(["Arsenal W.F.C. players", "Arsenal Women F.C. players"], 0, "en"),
      "barcelona-kvinner": () => kategoriDirekte(["FC Barcelona Femení players"], "en"),
      "dansk-idrett": () => wikidata(`${fraLand("Q35", "Q756617")} ?x wdt:P641 ?i .`, { min: 6, fra: 1 }),
      "dansk-yrke": () => wikidata(`${fraLand("Q35", "Q756617")} ?x wdt:P106/wdt:P279* wd:Q2066131 .`, { min: 6, fra: 1 }),
      vinter: () => wikidata(yrke("Q13382608", "Q16029547", "Q4144610", "Q10866633", "Q13219587", "Q13382605", "Q13382603"), { min: 9, fra: 3, merker: BORGER }),
      ...medHva("baseball", yrke("Q10871364"), { min: 7 }),
      ...medHva("sjakkspiller", yrke("Q10873124"), { min: 11, fra: 2 }),
      ...medHva("loper", fraLand("Q114", "Q115") + medYrke("Q11513337", "Q4439155", "Q13382460", "Q13381753", "Q12803959"), { min: 3 }),
      skihopper: () => wikidata(fraLand("Q20") + medYrke("Q13382603") + " MINUS { ?x wdt:P106 wd:Q4144610 }"),
      "skihopper-kategori": () => kategori(["Norske skihoppere"], 1),
      handball: () => wikidata(yrke("Q12840545"), { min: 6, merker: BORGER }),
      "klatrer-kategori": () => kategori(["Norske fjellklatrere"], 1),
      "klatrer-kategori-en": () => kategori(["Swedish mountain climbers", "Danish mountain climbers", "English mountain climbers", "British mountain climbers", "Scottish mountain climbers", "American mountain climbers", "American rock climbers", "British rock climbers", "English rock climbers", "Italian mountain climbers", "French mountain climbers", "Spanish mountain climbers", "Polish mountain climbers", "German mountain climbers", "Austrian mountain climbers"], 0, "en"),
      ...medHva("klatrer", yrke("Q9149093", "Q3951423", "Q86135347"), { min: 6 }),
      rally: () => wikidata(yrke("Q10842936", "Q55594106"), { min: 4, merker: BORGER }),
      rallycross: () => wikidata("?x wdt:P641 wd:Q599204 ; wdt:P31 wd:Q5 .", { min: 2, merker: BORGER }),
      "rally-kategori": () => kategori(["Norwegian rally drivers", "Norwegian rallycross drivers", "World Rally Championship drivers", "World Rallycross Championship drivers", "European Rallycross Championship drivers", "Swedish rally drivers", "Finnish rally drivers"], 0, "en"),
      wwe: async () => {
        const deler = ["List of WWE personnel", ...["A–C", "D–H", "I–M", "N–R", "S–Z"].map((x) => `List of former WWE personnel (${x})`), "WWE Hall of Fame", "List of WWE Champions", "List of WWE Women's Champions (1956–2010)", "List of WWE Intercontinental Champions"]
        return wikidata(await deSom(await lenker(deler), "VALUES ?o { wd:Q13474373 } ?x wdt:P106 ?o ."), { merker: BORGER })
      },
      "brett-kategori": () => kategoriDirekte(["Norske snøbrettkjørere", "Norske freestylekjørere"]),
      brett: () => wikidata(yrke("Q15709642", "Q17502714", "Q13561328", "Q18617021"), { min: 4, merker: BORGER }),
    },
    lag: (r) => {
      const uten = (ting, land) => Object.fromEntries(Object.entries(ting).filter(([, v]) => !v.t.includes(land)))
      const mann = (ting) => utenNavn(ting, /U\.?\d\d\b/)
      return folk(
        merket({
          brasil: kjent(r.brasil, 3, 16),
          arsenal: { ...kjent(r.arsenal, 1, 7), ...r["arsenal-kvinner"] },
          barcelona: { ...kjent(r["barcelona-spiller"], 1, 7), ...r["barcelona-kvinner"] },
          rosenborg: { ...mann(r.rosenborg), ...r["rosenborg-kategori"] },
          dansk: { ...kjent(r["dansk-idrett"], 1, 6), ...kjent(r["dansk-yrke"], 1, 6) },
          vinter: uten(kjent(r.vinter, 4, 12), NORGE),
          baseball: beskrevet(kjent(r.baseball, 1, 9), r["baseball-hva"], FAGLIG.baseball),
          sjakk: beskrevet(kjent(r.sjakkspiller, 1, 14), r["sjakkspiller-hva"], FAGLIG.sjakk),
          loper: beskrevet(kjent(r.loper, 1, 4), r["loper-hva"], FAGLIG.loper),
          skihopper: { ...r.skihopper, ...r["skihopper-kategori"] },
          handball: uten(kjent(r.handball, 1, 7), NORGE),
          klatrer: { ...beskrevet(kjent(r.klatrer, 1, 7), r["klatrer-hva"], FAGLIG.klatrer), ...r["klatrer-kategori"], ...kjent(r["klatrer-kategori-en"], 1, 3) },
          rally: { ...kjent(r.rally, 1, 5), ...kjent(r.rallycross, 1, 3), ...r["rally-kategori"] },
          wwe: Object.fromEntries(Object.entries(r.wwe).filter(([, v]) => v.s >= 3)),
          brett: { ...kjent(r.brett, 1, 6), ...r["brett-kategori"] },
        }),
        { ...merkede, andre: ["nb", "nn", "mul", "en"] },
      )
    },
  },
  person: {
    raa: {
      ...medHva("spion", yrke("Q9352089", "Q5121444"), { min: 8, fra: 2 }),
      ...medHva("psykolog", yrke("Q212980", "Q211346", "Q3410028", "Q1900167"), { min: 11, fra: 2 }),
      "opplysning-bevegelse": () => wikidata("?x wdt:P135 wd:Q12539 ; wdt:P31 wd:Q5 .", { min: 8, fra: 3, merker: BORGER }),
      "opplysning-tid": () => levde("P569", "1665", "1765", 20, { min: 45 }),
      middelalder: () => levde("P570", "0500", "1510", 12, { min: 35 }),
      "middelalder-norge": () => wikidata('?x wdt:P27 wd:Q20 ; wdt:P570 ?d ; wdt:P31 wd:Q5 . FILTER(?d >= "0800-01-01T00:00:00Z"^^xsd:dateTime && ?d < "1510-01-01T00:00:00Z"^^xsd:dateTime)', { min: 8, merker: BORGER }),
      ...medHva("kina", 'VALUES ?land { wd:Q8733 wd:Q9903 wd:Q7313 wd:Q9683 wd:Q7462 wd:Q7209 wd:Q7183 wd:Q13426199 wd:Q148 wd:Q29520 wd:Q7405 wd:Q35216 wd:Q912052 wd:Q185047 wd:Q4958 wd:Q169705 wd:Q319460 } ?x wdt:P27 ?land ; wdt:P569 ?f ; wdt:P31 wd:Q5 . FILTER(?f < "1925-01-01T00:00:00Z"^^xsd:dateTime)', { min: 14, fra: 3 }),
      keiser: () => wikidata("VALUES ?e { wd:Q268218 wd:Q208233 } ?x wdt:P39 ?e .", { min: 3, merker: BORGER }),
      ...medHva("prins", "VALUES ?e { wd:Q2747456 wd:Q863048 wd:Q3403391 wd:Q17326984 wd:Q22943382 } { ?x wdt:P97 ?e } UNION { ?x wdt:P97/wdt:P279 ?e }", { min: 14, fra: 3 }),
      ...medHva("astronom", yrke("Q11063", "Q752129", "Q2998308"), { min: 18, fra: 4 }),
      ...medHva("data", yrke("Q82594", "Q5482740", "Q15976092"), { min: 8, fra: 2 }),
      "data-gründer": () => delt(["Q7397", "Q880371", "Q11661", "Q75", "Q35127", "Q3966", "Q3220391", "Q269415", "Q1331793", "Q19967801", "Q18388277", "Q210167"], (q) => `{ ?b wdt:P31 wd:${q} } UNION { ?b wdt:P452 wd:${q} } ?b wdt:P112 ?x . ?x wdt:P31 wd:Q5 .`, 3, { min: 9 }),
      "data-gründer-hva": (raa) => beskrivelser(raa["data-gründer"]),
      ...deltHva("kvinneforsker", VITENSKAP, (q) => `?x wdt:P106 wd:${q} ; wdt:P21 wd:Q6581072 .`, 3, { min: 10 }),
      feminist: () => wikidata(yrke("Q28692502", "Q34074720", "Q27532437", "Q322170"), { min: 8, fra: 2, merker: BORGER }),
      "feminist-kategori": () => kategori(["Norske kvinnesaksforkjempere"], 1),
      ...deltHva("rettigheter", ["Q1476215", "Q1021386", "Q28692502", "Q27532437", "Q322170", "Q15253558"], (q) => `?x wdt:P106 wd:${q} .`, 3, { min: 9 }),
      ...deltHva("general", ["Q189290", "Q1402561", "Q12090790", "Q83460", "Q2608441", "Q132851", "Q47064"], (q) => `?x wdt:P106 wd:${q} .`, 8, { min: 22 }),
      oldtidskvinne: () => levde("P570", "", "0500", 2, { min: 7 }, "?x wdt:P21 wd:Q6581072 ."),
      ...medHva("kokk", yrke("Q3499072", "Q21154825", "Q156839"), { min: 5 }),
      "kokk-kategori": () => kategori(["Norske kokker", "Kokker"], 1),
      talkshow: () => wikidata("{ ?x wdt:P106 wd:Q18668527 } UNION { ?p wdt:P31 wd:Q622812 ; wdt:P371 ?x } UNION { ?p wdt:P136 wd:Q622812 ; wdt:P371 ?x } UNION { ?p wdt:P136 wd:Q1407245 ; wdt:P371 ?x } ?x wdt:P31 wd:Q5 .", { min: 5, merker: BORGER }),
      "talkshow-hva": (raa) => beskrivelser(raa.talkshow),
    },
    lag: (r) => {
      const av = (kilde, norsk, ellers, re) => (re ? beskrevet(kjent(r[kilde], norsk, ellers), r[`${kilde}-hva`], re) : kjent(r[kilde], norsk, ellers))
      const uten = (kilde, ting, re) => Object.fromEntries(Object.entries(ting).filter(([x]) => !re.test(r[`${kilde}-hva`][x] ?? "")))
      return folk(
        merket({
          spion: uten("spion", av("spion", 2, 10, FAGLIG.spion), /fiction|fiktiv|character|figur/i),
          psykolog: uten("psykolog", av("psykolog", 2, 14, FAGLIG.psykolog), /religio|buddh/i),
          opplysning: { ...av("opplysning-bevegelse", 3, 10), ...av("opplysning-tid", 25, 60) },
          middelalder: { ...av("middelalder", 18, 45), ...r["middelalder-norge"] },
          kina: av("kina", 3, 18, /chin|kines|\bqing|\bming\b|\btang\b|\bhan\b|\bsong\b|\bzhou\b|manchu|yuan|mongol/i),
          keiser: r.keiser,
          prins: Object.fromEntries(Object.entries(av("prins", 3, 18, /prin[cs]|duke|duchess|hertug|crown|heir|royal|dauphin|infant|king|queen|empress|emperor|tsar|archdu/i)).filter(([x]) => !/brit|english|scottish|wales|united kingdom|york|sussex|cambridge|norweg|norsk|norge|norway/i.test(r["prins-hva"][x] ?? ""))),
          astronom: av("astronom", 5, 22, FAGLIG.astronom),
          data: { ...av("data", 2, 10, FAGLIG.data), ...uten("data-gründer", av("data-gründer", 2, 10, /programm|comput|software|develop|engineer|entrepreneur|gründer|founder|internet|web|technolog|informat|informasjonstek|investor|chief exec|\bCEO\b/i), /president|politi|singer|actor|actress|film|leader|rapper|chess|statesman|socialite|model|clergy|economist/i) },
          kvinneforsker: av("kvinneforsker", 3, 13, FORSKER),
          feminist: { ...av("feminist", 2, 10), ...r["feminist-kategori"] },
          rettigheter: uten("rettigheter", av("rettigheter", 3, 12, /right|rettighet|suffra|abolition|slaver|apartheid|freedom|activist|aktivist|borgerrett|dissident|feminis|dalit|lgbt|gay/i), /^(?!.*(?:human|civil|women|feminis|social)).*animal/i),
          general: av("general", 8, 28, /general|admiral|marshal|command|military|officer|soldier|warlord|conquer|offiser|feltmarskalk|hærfører|leader|warrior|captain|colonel/i),
          oldtidskvinne: av("oldtidskvinne", 2, 9),
          kokk: { ...av("kokk", 1, 6, FAGLIG.kokk), ...utenNavn(r["kokk-kategori"], /kokk|cook|chef/i) },
          talkshow: av("talkshow", 1, 6, /host|present|talk|televis|\bTV\b|journal|comedi|komiker|programled|broadcast|personality|anchor|radio|konferans/i),
        }),
        { ...merkede, andre: ["nb", "nn", "mul", "en"] },
      )
    },
  },
  verdenssted: {
    raa: {
      tarn: slagAv(["Q12518"], 8, { fra: 2 }),
      regjering: () => wikidata(`{ ${type("Q481289", "Q7138926", "Q30124446")} } UNION { ?x wdt:P31 wd:Q16831714 . }`, { min: 4, merker: LAND }),
      demning: slagAv(["Q12323"], 5),
      strand: slagAv(["Q40080"], 3),
      dal: slagAv(["Q39816", "Q150784", "Q1668451"], 8, { fra: 2 }),
      "park-afrika": async () => iAfrika(await wikidata("VALUES ?k { wd:Q46169 wd:Q1714375 wd:Q179049 wd:Q473972 wd:Q1377575 wd:Q20268591 } ?x wdt:P31 ?k .", { min: 2, merker: LAND })),
      "fjell-afrika": async () => iAfrika(await wikidata("VALUES ?k { wd:Q8502 wd:Q8072 wd:Q46831 wd:Q1061151 wd:Q169358 wd:Q1197120 } ?x wdt:P31 ?k .", { min: 3, fra: 3, merker: LAND })),
      skog: slagAv(["Q4421"], 5),
      skisted: () => wikidata("VALUES ?k { wd:Q130003 wd:Q3034650 } ?x wdt:P31 ?k .", { min: 2, merker: LAND, punkt: true }),
      golfbane: slagAv(["Q1048525"], 3),
      hoppbakke: slagAv(["Q1109069"], 2),
      planetsted: () => wikidata("?x wdt:P376 ?h . FILTER(?h != wd:Q2) ?h wdt:P31 ?t .", { min: 9, fra: 2 }),
      ...Object.fromEntries(Object.entries(SEVERDIGHETER).map(([id, [land, ikke]]) => [`severdighet-${id}`, () => iLandet(land, 10, ikke)])),
      "severdighet-amsterdam": () => iByen("Q9899", 5, "wdt:P131/wdt:P131?/wdt:P131?"),
      // Rovers and landers are "located on" where they stand.
      "planetsted-romfart": (raa) => deSom(Object.keys(raa.planetsted), "?x wdt:P31 ?t . ?t wdt:P279* ?o . FILTER(?o IN (wd:Q40218, wd:Q2133344, wd:Q26529, wd:Q8074, wd:Q2574811, wd:Q1254933))"),
      "by-severdighet": (raa) => deSom(Object.keys(SEVERDIGHETER).filter((id) => id !== "tyrkia").flatMap((id) => Object.keys(raa[`severdighet-${id}`])), "?x wdt:P31 ?t . ?t wdt:P279* ?o . FILTER(?o IN (wd:Q515, wd:Q15284, wd:Q123705, wd:Q50337, wd:Q1059478))"),
      "sted-tyrkia": () => wikidata("?x wdt:P17 wd:Q43 ; wdt:P625 ?p ; wikibase:sitelinks ?sl . FILTER(?sl >= 25)", { min: 25 }),
      "amsterdam-stasjon": (raa) => deSom(Object.keys(raa["severdighet-amsterdam"]), "?x wdt:P31 ?t . FILTER(?t IN (wd:Q928830, wd:Q55488, wd:Q22808403, wd:Q14562709, wd:Q2175765))"),
      // Languages, battles, treaties, teams, roads and works are "in" Turkey too.
      "tyrkia-annet": (raa) => deSom(Object.keys(raa["sted-tyrkia"]), "?x wdt:P31 ?t . ?t wdt:P279* ?o . FILTER(?o IN (wd:Q34770, wd:Q198, wd:Q180684, wd:Q131569, wd:Q3839081, wd:Q34442, wd:Q11446, wd:Q15275719, wd:Q5398426, wd:Q8502408, wd:Q4438121, wd:Q5503, wd:Q695850, wd:Q134447, wd:Q19832486, wd:Q17334923, wd:Q61883, wd:Q2061186))"),
      "tyrkia-istanbul": (raa) => deSom(Object.keys({ ...raa["sted-tyrkia"], ...raa["severdighet-tyrkia"] }), "?x wdt:P131/wdt:P131?/wdt:P131? ?i . FILTER(?i IN (wd:Q534799, wd:Q406))"),
    },
    lag: (r) => {
      const av = (kilde, norsk, ellers, ikke) => (ikke ? utenNavn(kjent(r[kilde], norsk, ellers), ikke) : kjent(r[kilde], norsk, ellers))
      const minus = (ting, bort) => Object.fromEntries(Object.entries(ting).filter(([x, v]) => !bort.includes(x) && !/^\p{Ll}/u.test(v.no || v.l.nb || v.l.en || "")))
      return rader(
        merket({
          tarn: av("tarn", 2, 9, /office|bank\b|church$|lighthouse|\bfyr\b/i),
          regjering: av("regjering", 1, 5),
          demning: av("demning", 1, 6),
          strand: av("strand", 1, 4),
          dal: Object.fromEntries(Object.entries(av("dal", 2, 10)).filter(([, v]) => !v.t.includes(NORGE))),
          "park-afrika": av("park-afrika", 1, 2, /^fort /i),
          "fjell-afrika": av("fjell-afrika", 1, 4),
          skog: av("skog", 1, 6),
          skisted: Object.fromEntries(Object.entries(r.skisted).filter(([, v]) => (v.p ? innen(v, 43.6, 48.2, 5, 16.3) : har(v, ["Q142", "Q39", "Q40", "Q38", "Q347", "Q215"])))),
          golfbane: av("golfbane", 1, 3),
          hoppbakke: av("hoppbakke", 1, 2),
          planetsted: minus(av("planetsted", 2, 12, /^(?:måne(?:n|hav|kuppel)|the moon|lunar mare)$|atmosf|atmosph|starkiller/i), r["planetsted-romfart"]),
          ...Object.fromEntries(Object.keys(SEVERDIGHETER).map((id) => [`severdighet-${id}`, minus(av(`severdighet-${id}`, 3, 16, IKKE_SEVERDIGHET), id === "tyrkia" ? r["tyrkia-istanbul"] : r["by-severdighet"])])),
          "severdighet-amsterdam": minus(av("severdighet-amsterdam", 1, 6, IKKE_SEVERDIGHET), r["amsterdam-stasjon"]),
          "sted-tyrkia": minus(utenNavn(r["sted-tyrkia"], /^slaget|battle|siege|beleiring|sjøslag|^Europavei|air base|nova roma|alpidene|middelhavslandene|sibir|siberian|ordo |shipwreck|republic of|emirate|council|armistice|istanbul|airport|province|universit|turkey|tyrkia|anatolia$|middelhavet|svartehavet|midtøsten|kurdistan|konstantinopel|shooting|\d{4}|language|kurds/i), [...r["tyrkia-istanbul"], ...r["tyrkia-annet"]]),
        }),
        merkede,
      )
    },
  },
  selskap: {
    raa: {
      ...Object.fromEntries(Object.entries(SELSKAP_FRA).map(([id, [land, min]]) => [`selskap-${id}`, () => delt(FIRMATYPE, (q) => `{ ?x wdt:P31 wd:${q} . ?x wdt:P17 wd:${land} } UNION { ?x wdt:P31 wd:${q} . ?x wdt:P495 wd:${land} }`, 1, { min, merker: LAND })])),
      ...Object.fromEntries(Object.entries(VARER).map(([id, q]) => [`vare-${id}`, merkevare(q)])),
      spillselskap: slagAv(["Q210167", "Q1137109"], 4),
      plateselskap: () => wikidata("{ ?x wdt:P31 wd:Q18127 } UNION { ?x wdt:P31 wd:Q1542343 } UNION { ?x wdt:P31 wd:Q2442401 }", { min: 3, merker: LAND }),
      // Beer, onions and chess are "made of" and "used for" too: only what is a company or a brand.
      "vare-firma": (raa) => deSom([...new Set(Object.keys(VARER).flatMap((id) => Object.keys(raa[`vare-${id}`])))], `?x wdt:P31 ?t . ?t wdt:P279* ?o . FILTER(?o IN (${FIRMASLAG.map((q) => `wd:${q}`).join(", ")}))`),
      "firma-annet": (raa) => deSom([...new Set(Object.values(raa).flatMap((ting) => (Array.isArray(ting) ? [] : Object.keys(ting))))], `?x wdt:P31 ?t . ?t wdt:P279* ?o . FILTER(?o IN (${IKKE_FIRMASLAG.map((q) => `wd:${q}`).join(", ")}))`),
      "firma-plate": (raa) => deSom(Object.keys(raa.spillselskap), "?x wdt:P31 wd:Q18127 ."),
      tvkanal: () => wikidata("{ ?x wdt:P31 wd:Q2001305 } UNION { ?x wdt:P31 wd:Q1616075 } UNION { ?x wdt:P31 wd:Q1254874 } UNION { ?x wdt:P31 wd:Q1126006 }", { min: 7, merker: "(wdt:P17|wdt:P495)" }),
    },
    lag: (r) => {
      const firma = new Set(r["vare-firma"])
      const annet = new Set(r["firma-annet"])
      const plate = new Set(r["firma-plate"])
      const ren = (ting) => Object.fromEntries(Object.entries(utenNavn(ting, IKKE_MERKE)).filter(([x, v]) => !annet.has(x) && !/^\p{Ll}/u.test(v.no || v.l.nb || v.l.en || v.l.mul || "")))
      const uten = (id, ting) => Object.fromEntries(Object.entries(ting).filter(([, v]) => !IKKE_VARE[id]?.test(v.no || v.l.nb || v.l.en || v.l.mul || "")))
      const vare = (id) => Object.fromEntries(Object.entries(ren(kjent(r[`vare-${id}`], 1, id === "mat" ? 8 : 3))).filter(([x, v]) => firma.has(x) && !(id === "mat" && v.t.includes(NORGE))))
      return rader(
        merket({
          ...Object.fromEntries(Object.entries(SELSKAP_FRA).map(([id, [, min]]) => [id, uten(id, ren(kjent(r[`selskap-${id}`], 1, min)))])),
          ...Object.fromEntries(Object.keys(VARER).map((id) => [id, uten(id, vare(id))])),
          spill: Object.fromEntries(Object.entries(ren(kjent(r.spillselskap, 1, 5))).filter(([x]) => !plate.has(x))),
          plate: utenNavn(kjent(r.plateselskap, 1, 3), /^JTBC/),
          tvkanal: Object.fromEntries(Object.entries(kjent(r.tvkanal, 1, 8)).filter(([, v]) => !v.t.includes(NORGE))),
        }),
        merkede,
      )
    },
  },
  begivenhet: {
    raa: {
      storm: slagAv(["Q8092", "Q1063457", "Q148942", "Q81054"], 4),
      operasjon: slagAv(["Q645883", "Q178561", "Q831663", "Q1361229"], 4, { fra: 1 }),
      litteraturpris: slagAv(["Q378427"], 4),
      "litteraturpris-kategori": () => kategori(["Norske litteraturpriser", "Litteraturpriser"], 1),
      filmfestival: slagAv(["Q220505"], 4),
      "filmfestival-kategori": () => kategori(["Filmfestivaler i Norge"], 1),
      komet: slagAv(["Q3559"], 6),
      hest: () => wikidata("{ ?x wdt:P31 wd:Q2442470 } UNION { ?x wdt:P31 wd:Q726 ; wdt:P641 ?i } UNION { ?x wdt:P31 wd:Q726 ; wdt:P2416 ?i } UNION { ?x wdt:P31 wd:Q467024 }", { min: 1 }),
      "hest-kategori": () => kategori(["Travhester"], 2),
      // Who won the large trotting races, by the Swedish articles' tables ("| 1980 || Idéal du Gazeau || driver").
      travvinnere: async () => {
        const lop = ["Elitloppet", "Prix d'Amérique", "Olympiatravet", "Oslo Grand Prix", "Åby Stora Pris", "Svenskt Travderby", "Elitkampen", "Svenskt Travkriterium", "Jubileumspokalen", "Hugo Åbergs Memorial", "UET Grand Prix", "Årjängs Stora Sprinterlopp", "Sundsvall Open Trot", "Norrbottens Stora Pris", "Harper Hanovers lopp", "Finlandialoppet", "Copenhagen Cup", "Jämtlands Stora Pris", "Fyraåringseliten", "Konung Gustaf V:s Pokal", "Drottning Silvias Pokal", "Breeders' Crown (Sverige)", "Gösta Nordins Stora Lopp", "Prix d'Été", "Prix de France", "Prix de Paris"]
        return Object.values(await wikitekst(lop, "sv")).flatMap((t) => [...utenLenker(t).matchAll(/^\|\s*(?:align=\S+\s*\|\s*)?(?:19|20)\d\d\s*(?:\|\||\n\|)\s*([^|\n]+)/gm)].map((m) => m[1].replace(/\{\{[^}]*\}\}|<[^>]*>|\(.*?\)/g, "").trim()).filter((n) => /^\p{Lu}/u.test(n) && n.length < 30))
      },
      golfturnering: () => wikidata("?x wdt:P641 wd:Q5377 ; wdt:P31 ?k . FILTER NOT EXISTS { ?x wdt:P31 wd:Q5 } FILTER NOT EXISTS { ?x wdt:P31 wd:Q1048525 } FILTER NOT EXISTS { ?x wdt:P585 ?d } FILTER NOT EXISTS { ?x wdt:P580 ?d }", { min: 2 }),
      sjakkturnering: () => wikidata("?x wdt:P641 wd:Q718 ; wdt:P31/wdt:P279* wd:Q500834 .", { min: 2 }),
      cup: () => wikidata("?x wdt:P641 wd:Q2736 ; wdt:P31 ?k . VALUES ?k { wd:Q1478437 wd:Q1137092 wd:Q8031011 wd:Q18608583 wd:Q500834 wd:Q15707583 wd:Q1366722 wd:Q13406554 wd:Q22231106 wd:Q23889443 }", { min: 6, fra: 2 }),
      miljo: slagAv(["Q1785733"], 3),
      "miljo-kategori": () => kategori(["Norske miljøorganisasjoner"], 1),
    },
    lag: (r) => {
      const av = (kilde, norsk, ellers, ikke) => (ikke ? utenNavn(kjent(r[kilde], norsk, ellers), ikke) : kjent(r[kilde], norsk, ellers))
      return rader(
        merket({
          storm: Object.fromEntries(Object.entries(av("storm", 1, 5, /season|sesong/i)).filter(([, v]) => /storm|orkan|hurricane|typhoon|tyfon|cyclone|syklon|winter|flood|blizzard|gale/i.test(Object.values(v.l).join(" ")))),
          operasjon: Object.fromEntries(Object.entries(av("operasjon", 1, 5)).filter(([, v]) => /^(?:operation|operasjon|unternehmen|opération|operación|case |fall (?!of)|plan )|\b(?:raid|offensive)$/i.test(v.l.en ?? v.l.nb ?? v.no) )),
          litteraturpris: medNavn({ ...av("litteraturpris", 1, 5), ...r["litteraturpris-kategori"] }, PRISNAVN),
          filmfestival: { ...av("filmfestival", 1, 5, AAR), ...r["filmfestival-kategori"] },
          komet: av("komet", 1, 8),
          hest: samlet({ ...av("hest", 1, 2, /pony|ponni|horse breed/i), ...r["hest-kategori"] }, Object.fromEntries([...new Set(r.travvinnere)].map((n) => [`K${n}`, { s: 1, no: "", l: { nb: n }, a: [], e: [], t: [] }]))),
          golf: medNavn(av("golfturnering", 1, 3, AAR), GOLFTURNERING),
          sjakkturnering: av("sjakkturnering", 1, 3, AAR),
          cup: utenNavn(medNavn(av("cup", 2, 8, AAR), CUP), IKKE_CUP),
          miljo: { ...av("miljo", 1, 4, /^(?:National Park Service|Live Earth|Team (?:Trees|Seas))$/), ...r["miljo-kategori"] },
        }),
        merkede,
      )
    },
  },
  // Nicknames and former names: the names are the answers, not what they name.
  navn: {
    raa: {
      klubb: () => KILDER.fotballklubb.raa.klubb(),
      "klubb-kallenavn": async (raa) => {
        const id = Object.entries(raa.klubb).filter(([, v]) => v.s >= 14 || v.t.includes(NORGE)).map(([x]) => x)
        const ut = []
        for (const sprak of ["en", "no"]) {
          const norske = sprak === "no" ? id.filter((x) => raa.klubb[x].t.includes(NORGE) || raa.klubb[x].t.includes("Q34") || raa.klubb[x].t.includes("Q35")) : id
          const tittel = new Map((await forHver(norske, "?x ?n", `?ar schema:about ?x ; schema:isPartOf <https://${sprak}.wikipedia.org/> ; schema:name ?n`)).map(([x, n]) => [n, x]))
          for (const [n, t] of Object.entries(await wikitekst([...tittel.keys()], sprak, true))) for (const k of kallenavnI(t)) ut.push([k, raa.klubb[tittel.get(n)]?.s ?? 1])
        }
        return ut
      },
      "klubb-p1449": () => sparql("SELECT ?n ?s WHERE { ?x wdt:P1449 ?n ; wdt:P31 wd:Q476028 ; wikibase:sitelinks ?s . }"),
      "idrett-kallenavn": async () => {
        const felles = 'wdt:P31 wd:Q5 ; wikibase:sitelinks ?s . FILTER(?s >= 15)'
        const idrett = ["Q937857", "Q3665646", "Q11338576", "Q10833314", "Q628099", "Q19204627", "Q10871364", "Q11774891", "Q2309784", "Q10842936", "Q10349745", "Q11303721", "Q17165321", "Q11513337", "Q10843402", "Q13474373", "Q4144610", "Q13382608", "Q11607585"]
        return [...(await sparql(`SELECT ?n ?s ?x WHERE { ?x wdt:P1449 ?n ; wdt:P641 ?i ; ${felles} }`)), ...(await sparql(`SELECT ?n ?s ?x WHERE { VALUES ?o { ${idrett.map((q) => `wd:${q}`).join(" ")} } ?x wdt:P1449 ?n ; wdt:P106 ?o ; ${felles} }`))]
      },
      "idrett-hva": async (raa) => beskrivelser(Object.fromEntries(raa["idrett-kallenavn"].map(([, , x]) => [x, 1]))),
      "derby-kategori": () => kategori(["Association football rivalries", "Association football rivalries by country"], 2, "en"),
      derby: () => wikidata("?x wdt:P31/wdt:P279* wd:Q3246109 .", { min: 2 }),
      bynavn: async () => {
        const [side] = Object.values(await wikitekst(["List of city name changes"]))
        const flere = [...side.matchAll(/\{\{(?:main|see also)\|([^}|]*renamed[^}|]*)/gi)].map((m) => m[1])
        return [side, ...Object.values(await wikitekst([...new Set(flere)]))].flatMap((t) => utenLenker(t).split("\n").filter((l) => /^\*/.test(l) && /→/.test(l)))
      },
    },
    lag: (r) => {
      // "Bergen" and "Norge" are what the club's page calls it, not a nickname.
      const stedsnavn = new Set(["by", "norsk-sted"].flatMap((f) => JSON.parse(readFileSync(path.join(rot, `features/spill/data/stegern-reserve/${f}.json`), "utf8")).filter((x) => x[2] >= 5).flatMap((x) => [x[0], x[1]])).concat(LANDNAVN).map(bare))
      const gamle = r.bynavn.flatMap((l) => {
        const navn = l.replace(/\([^)]*\)|\{\{[^}]*\}\}/g, "").replace(/^\*+/, "").split("→").map((x) => x.trim())
        return navn.slice(0, -1).filter((n) => bare(n) !== bare(navn.at(-1))).flatMap((n) => n.split(/\s*(?:\/|,| or )\s*/)).filter((n) => /^\p{Lu}/u.test(n) && n.length < 32 && !/airport|avenue|street|road|station|\bpark\b|province|district|["\u201c]/i.test(n))
      })
      return rader(
        {
          ...merket({ klubb: barenavn([...r["klubb-kallenavn"], ...r["klubb-p1449"]].map(([n, s]) => [n, Number(s)]).filter(([n]) => !stedsnavn.has(bare(n)) && !/\bF\.?C\b|^\p{Lu}{2,5}$|["\u201c]|\b(?:is|are|was|used|commonly|meaning|since|until|also)\b/u.test(n)), "klubb") }),
          ...merket({ idrett: barenavn(r["idrett-kallenavn"].filter(([, , x]) => IDRETT.test(r["idrett-hva"][x] ?? "") && !IKKE_IDRETT.test(r["idrett-hva"][x])).map(([n, s]) => [n, Number(s)]).filter(([n, s]) => /\s/.test(n) || s >= 30), "idrett") }),
          ...merket({ derby: utenNavn(samlet(kjent(r.derby, 1, 3), kjent(r["derby-kategori"], 1, 2)), /\d{3}|final|supercopa|super ?cup|shield|messi|big (?:four|five|six)|list of/i) }),
          ...merket({ bynavn: barenavn(gamle.map((n) => [n, 5]), "bynavn") }),
        },
        merkede,
      )
    },
  },
}

/**
 * What the open sources have wrong, by file: "name" takes the row away, "name|tag" only from that group, and "name=other"
 * only that other name. Ivana Trump is not a known skier, and Gabriel Jesus never played for Barcelona.
 */
const FEIL = {
  idrettsutover: ["Ivana Trump", "Venio Losert|barcelona", "Gabriel Jesus|barcelona", "Justin Bieber", "Perry Farrell", "Michelangelo", "Antony Garrett Lisi"],
  person: ["Gerhard Henrik Armauer Hansen", "Svampebob Firkant", "Mobutu Sese Seko=The Guide", "Aleksandr Litvinenko|general", "Keiser Ruizong av Tang=Li Si"],
  begivenhet: ["PGA Catalunya Resort", "Superclasico de las Americas", "litteraturpris"],
  oy: ["Japan"],
  navn: ["Nedrykk", "Fart", "Turn", "Bandy", "Grus", "Gevir", "Sprint", "Kogge", "Lepra", "Country", "Jazz"],
  selskap: ["Bogotá Beer Company=BBC", "John Wiley & Sons=New York", "John Wiley & Sons|japansk"],
  verdenssted: ["tyrkisk", "bosnisk", "Lazisk", "Ubykhisk", "Karakalpak", "Kurmanji", "Hermanos de las Escuelas Cristianas", "Konstantinopel"],
  artist: ["Prince=The Symbol", "Foo Fighters|metal", "Screaming Trees|metal", "The Beatles|metal", "Duran Duran|metal"],
}
const rettet = (navn, rader) => {
  const feil = FEIL[navn] ?? []
  const bort = new Set(feil.filter((f) => !/[|=]/.test(f)))
  const merker = new Set(feil.filter((f) => f.includes("|")))
  const andre = new Set(feil.filter((f) => f.includes("=")))
  return rader.flatMap(([vis, en, s, navneliste = "", steder = "", merke = "", ...mer]) => {
    if (bort.has(vis)) return []
    const igjen = merke.split("|").filter((m) => !merker.has(`${vis}|${m}`))
    if (merke && !igjen.length) return []
    return [[vis, andre.has(`${vis}=${en}`) ? "" : en, s, navneliste.split("|").filter((n) => !andre.has(`${vis}=${n}`)).join("|"), steder, igjen.join("|"), ...mer]]
  })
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
  const ut = rettet(navn, k.lag(raa))
  // One row per line, so a new fetch gives a readable diff.
  writeFileSync(path.join(rot, "features/spill/data/stegern-reserve", `${navn}.json`), `[\n${ut.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`)
  console.log(`${navn}: ${ut.length} rader`)
}
