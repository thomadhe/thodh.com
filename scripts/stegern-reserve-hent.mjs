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
const PREFIKS = `PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX p: <http://www.wikidata.org/prop/> PREFIX ps: <http://www.wikidata.org/prop/statement/> PREFIX wikibase: <http://wikiba.se/ontology#> PREFIX schema: <http://schema.org/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> PREFIX skos: <http://www.w3.org/2004/02/skos/core#> PREFIX xsd: <http://www.w3.org/2001/XMLSchema#> PREFIX bd: <http://www.bigdata.com/rdf#> PREFIX geo: <http://www.opengis.net/ont/geosparql#> PREFIX mwapi: <https://www.mediawiki.org/ontology#API/> `
/** The rows of a query: ids without their address, texts without quotes and language. */
async function sparql(query) {
  await vent(1000)
  // Every other time query.wikidata.org is asked to take the parts in the order they are written: its own order can be hundreds of times slower.
  const somSkrevet = query.replace(/WHERE \{/, 'WHERE { hint:Query hint:optimizer "None" .')
  const sporr = (adresse, forsok, tekst = query) => hentTekst(adresse, { method: "POST", headers: { Accept: "text/tab-separated-values", "Content-Type": "application/sparql-query" }, body: PREFIKS + tekst }, forsok)
  let t = ""
  for (let n = 0; !t; n++) {
    try {
      const tatt = await (n % 3 === 2 ? sporr("https://qlever.dev/api/wikidata", 1) : sporr("https://query.wikidata.org/sparql", 1, n % 3 ? somSkrevet : query))
      // A query that runs out of time midway sends what it has with an exception after it.
      if (!tatt.endsWith("\n") || /^\s*at (?:java|org|com)\.|(?:Timeout|Query\w*|Execution)Exception/m.test(tatt.slice(-3000))) throw new Error("cut short")
      t = tatt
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
  const sette = new Set(navn)
  for (let sett = navn; sett.length; under--) {
    const neste = []
    // Many categories in each question, and each category only once.
    for (let i = 0; i < sett.length; i += 20)
      for (const [x, tittel] of await sparql(`SELECT ?x ?t WHERE { VALUES ?k { ${sett.slice(i, i + 20).map((k) => `"${sprak === "no" ? "Kategori" : "Category"}:${k.replace(/["\\]/g, "\\$&")}"`).join(" ")} } SERVICE wikibase:mwapi { bd:serviceParam wikibase:endpoint "${sprak}.wikipedia.org" ; wikibase:api "Generator" ; mwapi:generator "categorymembers" ; mwapi:gcmtitle ?k ; mwapi:gcmlimit "max" . ?x wikibase:apiOutputItem mwapi:item . ?t wikibase:apiOutput mwapi:title } }`))
        if (/^(?:Kategori|Category):/.test(tittel)) {
          const k = tittel.slice(9)
          if (!sette.has(k)) neste.push(k)
          sette.add(k)
        }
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
  // Fifty pages at a time: Wikipedia lets a few questions through each minute.
  for (let i = 0; i < sider.length; i += 50)
    for (let mer = ""; ; ) {
      const j = JSON.parse(await hentTekst(`https://${sprak}.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&generator=links&gplnamespace=0&gpllimit=max&redirects=1&prop=pageprops&ppprop=wikibase_item&titles=${encodeURIComponent(sider.slice(i, i + 50).join("|"))}${mer}`, {}, 8))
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
/**
 * What the English and Norwegian descriptions of the well-known must say for a tag to hold: by occupation alone, Fridtjof
 * Nansen is a skater and Jason Statham a footballer. A tag with a number is held to it from that many Wikipedias up.
 */
const UTOVER = (d) => /player|footballer|spiller|athlet|coach|trener|manager|boxer|bokser|wrestl|bryter|cycl|sykl|driver|kjører|fører|racer|racing|rider|rytter|swimmer|svømmer|sprinter|runner|løper|skier|\bski|golfer|fighter|martial|jumper|hopper|tennis|gymnast|turner|skater|surfer|jockey|thrower|kaster|climber|klatrer|darts|snooker|weightlift|bodybuild|strongman|judo|karate|biathlete|skiskytter|sport|idrett|olymp|keeper|striker|midfielder|decathl|heptathl|rower|roer|sailor|seiler|canoe|kayak|padler|chess|sjakk|curl|bandy|hockey|fencer|shooter|skytter|diver|stuper|orient|walker|equestr|e-?sport|snowboard|skateboard|shot put|\bguard\b|biathlon|taekwondo|tug of war|handball|steeplechas|luger|coxswain|yachts|bowler|poker|triathl|pentathl|archer|bueskyt|vault|hurdl|hekk|discus|javelin|referee|dommer/i.test(d) && !/politic|president|prime minister|princess|prinsesse|\bprince|\bprins |\bking of|\bqueen of|konge|dronning|singer|sanger|\bactor|\bactress|skuespiller|fashion model|glamour model/i.test(d.replace(/(?:footballer|skater|walker|skier|runner|athlet|cyclist|swimmer|løper|utøver|idrett).*politi[ck]\w*|politi[ck]\w*.*(?:footballer|skater|walker|skier|runner|athlet|cyclist|swimmer|løper|utøver|idrett)/i, ""))
/** Of what a singer is called, "recording artist" is no artist. */
const KUNSTNER_AV_FAG = (d) => PENSEL.test(d.replace(/\b(?:recording|reggae|hip[- ]hop|music(?:al)?|pop|r&b|rap|performing|martial|make-?up|dance|hall|vocal|folk|soul|rock|sami|yoik|joik)\s+artist/gi, ""))
const PENSEL = /paint|\bartist|sculpt|maler|kunstner|hugger|skulptør|illustrat|photograph|fotograf|printmak|engrav|draw|graphic|grafik|tegner|architect|arkitekt|cartoon|muralist|designer/i
// "Indigenous", but of Mexico or further south, or peoples from elsewhere who live in the USA.
const URFOLK = (d) => /native american|indigenous|first nations?\b|\btribe|algonqu|iroquo|sioux|inuit|athabas|salish|indianer|urfolk|pueblo|m[ée]tis|apache|\bband\b/i.test(d) && !/mexic|meksik|guatemal|hondur|nicarag|panama|costa ric|colombia|venezuel|caribbean|karib|brazil|bolivia|ecuador|peru|reservation\b(?!.*tribe)|treaty|\bwar\b|person|politic|chief of|leader|\bart\b|museum|battle|book|film|law\b|policy|demograph|history of|language\b|språk|\bbead|ceremon|site\b/i.test(d)
const DEMON = (d) => /angel|demon|devil|\bjinn|djinn|engel|djevel|satan|\bevil|asura|rakshas|seraph|cherub|kjerub|serafer|succub|incub|fallen|spirit|\bånd|mythological creature|supernatural creature|abrahamic|sea monster|canaanite|sepharvaim|king of lank|offspring of the|wealth or an entity/i.test(d) && !/film|novel|\bseries|\bgame|album|\bband\b|painting|maleri|^\s*(?:\S+ ){0,3}book\b|\bbok\b|church|kirke|castle|festning|island|\bøy\b|battle|slaget|feast|festival|holiday|chapter|surah|sura\b|statue|sculpture|manuscript|text|thought experiment|monastery|kloster|mosque|basilica|human|\bplant|species|episode|opera\b|\bsong|concept|city|\bby i\b/i.test(d)
const JAPANSK_MYTE = (d) => (/japan|shinto|y[ōo]kai|\bkami\b/i.test(d) || !/chin|kines|korea|hindu|vietnam|thai|tibet|india|philippin/i.test(d)) && !/whirlwind|climate|christmas|meteorolog|subspecies|taboo|\bstar\b|dharani|\bname\b|castle|borg\b|forest|skog|\bwolf|island|\bøy\b|temple|shrine\b|film|manga|anime|novel|video game|series|mountain|\bfjell|sutra|mantra|book|chronicle|period|emperor of japan \(|politic|weather|festival|sect\b|text/i.test(d)
const NORDOST_MYTE = (d) => !/river|coat of arms|riksvåpen|opera\b|ballet|film|novel|tarot|playing card|cossack|explorer|kosakk|city|village|saint\b|painter|band\b|cryptid|north america|greek|gresk|basque|baskisk|crown|festival|holiday|\bbook/i.test(d)
const VANNGUD = (d) => !/^\s*(?:river|elv) i|major river|religious significance|former river|\bgenus|\bspecies|\bmoon of|asteroid|\bship\b/i.test(d)
const PENN = /writ|author|novel|poet|play ?wright|essay|dramat|forfatter|dikter|lyrik|skribent|krim|journalist|philosoph|filosof|manga|cartoon|litera|skald|historian|historiker|memoir|screenw/i
const fotball = (land) => (d) => /football|fotball|soccer|goalkeeper|målvakt/i.test(d) && land.test(d)
const KINESISK_MYTE = /^(?!.*(?:film|aircraft|novel|\bbook|\btext\b|sutra|festival|\bdance|philosoph|filosof|series|game|politician|soldier|mountain|compilation|rocket|class(?:ic)? of|ship|\bHindu|fighter|temple|tempel|crater|asteroid|zodiac|dyrekrets|country|korea)).*(?:\bgod|goddess|deit|myth|legend|immortal|creature|spirit|dragon|drage|bodhisattva|folklore|beast|demon|monster|ghost|gud|sagn|guardian|\bimp\b|phoenix|vampire|being|figure|emperor|ruler|keiser)/i
const ROLLER = {
  musiker: {
    operasanger: /opera|sopran|tenor|mezzo|bar[iy]ton|\bbass\b|contralto|\balt\b|countertenor|lyric|klassisk|classical/i,
    dirigent: /conduct|dirigent|kapellmeister|bandleader/i,
    gitarist: (d) => /guitar|gitar/i.test(d) || (/musician|musiker/i.test(d) && !/singer|sanger|compos|komponist|drumm|tromm|bass|pian|actor|rapper|produc/i.test(d)),
    saksofonist: (d) => /sax|saks/i.test(d) || (/musician|musiker/i.test(d) && !/singer|sanger|flut|clarinet|vibra|pian|trumpet|compos/i.test(d)),
    fiolinist: /violin|fiolin|fiddl|felespiller|spelemann|viola/i,
    barokk: /compos|komponist|organist|musician|musiker|kapellmeister|lut|violin|cembal|harpsi/i,
  },
  kunstner: { nordisk: [0, KUNSTNER_AV_FAG], impresjonist: [0, KUNSTNER_AV_FAG], nederlandsk: [0, KUNSTNER_AV_FAG], amerikansk: PENSEL, tysk: PENSEL, latin: PENSEL, renessanse: PENSEL, fotograf: /photograph|fotograf/i },
  mytologi: { urfolk: [0, URFOLK], engel: [0, DEMON], japan: [0, JAPANSK_MYTE], nordost: [0, NORDOST_MYTE], vann: [0, VANNGUD] },
  forfatter: { dansk: PENN, iberisk: PENN, antikk: PENN, dramatiker: /play|dramat|theat|teater|scene|\bwriter|author|forfatter/i, nordost: PENN, britisk: PENN, svensk: PENN, japansk: PENN, tysk: PENN, "norsk-lyriker": (d) => /norw|norsk|norge/i.test(d) && PENN.test(d) },
  idrettsutover: {
    tysk: fotball(/german|tysk/i),
    argentina: fotball(/argentin/i),
    england: fotball(/engl|brit/i),
    italia: fotball(/ital/i),
    fotballkvinne: /football|fotball|soccer|goalkeeper/i,
    manutd: [0, /football|fotball|soccer|goalkeeper|manager|coach/i],
    "norsk-skiskytter": [0, (d) => /biathl|skiskyt/i.test(d) || /ski|langrenn/i.test(d)],
    "norsk-syklist": [0, /cycl|sykl|sykkel|bik|\brider/i],
    dart: [0, /dart/i],
    snooker: [0, /snooker|billiard|biljard|\bcue\b|pool/i],
    svensk: [0, UTOVER],
    finsk: [0, UTOVER],
    liverpool: /football|fotball|soccer|goalkeeper|manager/i,
    realmadrid: /football|fotball|soccer|goalkeeper|manager/i,
    nfl: /football|quarterback|running back|receiver|linebacker|player/i,
    turner: /gymnast|turner/i,
    motorsykkel: /motorcyc|speedway|motocross|moto ?gp|motorsykkel|rider|road rac|enduro|superbike|trial|supermoto|rally raid/i,
    klatrer: /climb|mountain|alpinis|klatrer|fjell|sherpa|everest|explorer|bestiger|adventurer|oppdag/i,
    dommer: /referee|dommer|umpire/i,
    "norsk-friidrett": (d) => /athlet|friidrett|runner|(?<!ski)løper|jumper|(?<!ski|bakke)hopper|throw|kaster|støter|sprint|hurdl|hekk|decathl|kamper|marathon|walker|kappg|shot put|javelin|discus/i.test(d) && !/ski|biathl|skyting|skøyte|skater/i.test(d),
    "norsk-alpint": /alpin/i,
    "norsk-skoyte": /skat|skøyte/i,
    "norsk-ishockey": /hockey/i,
  },
  person: {
    gangster: /gangster|mob|mafi|outlaw|robber|crim|bandit|drug|gunf|gunsl|kriminell|raner|lovløs|forbryt|boss|cartel|kartell|thief|tyv|smuggl|pirate|bushrang|highway|narko|killer|yakuza|godfather|fugitive|trafficker|assassin/i,
    hovding: /chief|leader|høvding|leder|\bwar|sachem|sagamore|medicine|prophet|nation|tribal|kriger/i,
    lege: /physician|doctor|surgeon|\blege|kirurg|medic|medis|anatom|ophthalm|psychiat|psykiat|neuro|nevro|bacteri|nurse|sykepleier|pathol|patolog|immunol|physiol|fysiolog|virolog|pediat|epidemi|cardio|gyn[aeø]|dentist|pharma|vaccin|biolog|nobel|obstet/i,
    sultan: /sultan|cali[pf]|kalif|shah|sjah|mogul|mughal|emperor|ruler|king|hersker|keiser|konge|emir|khan|padishah|imam/i,
    okonom: /econom|økonom|nobel/i,
    teolog: /theolog|teolog|church|kirke|bishop|biskop|\bpope|pave|saint|helgen|monk|priest|prest|christ|krist|reform|apost|friar|abb|jesu|puritan|luther|patriarch|preacher|evangel|quaker|mystic|mystik/i,
    "norsk-forsker": [0, (d) => /norw|norsk|norge/i.test(d) && /scien|research|forsk|vitenskap|viter|professor|physic|fysik|chem|kjemi|engineer|ingeniør|oppfinn|invent|mathem|matema|olog|historian|historiker|lingu|språk|astron|botan|meteor|econom|økonom|statisti|explor|oppdag|academic|akadem|philos|filos|physician|lege|scholar|arkeo|geogra|gründer/i.test(d)],
  },
  begivenhet: {
    traktat: [0, /treat|agree|convention|pact|traktat|avtale|konvensjon|accord|protocol|protokoll|peace|fred|charter|pakt|declaration|erklæring|alliance|allianse|armistice|våpen|truce|settlement|concordat|entente|compromise|union/i],
    hestelop: [0, (d) => /race|løp|stakes|derby|cup|prix|handicap|chase|hurdle/i.test(d) && !/breed|rase|racehorse|racecourse|race ?track|travhest|travbane|bane\b|stallion|jockey/i.test(d)],
    idrettspris: [0, (d) => /troph|award|\bcup|prize|medal|pokal|\bpris|trof|shield|belt|hono[u]?r|title|hall of fame/i.test(d) && !/world championship|verdensmesterskap|youth|under-/i.test(d)],
    lop: [0, (d) => /marathon|maraton|\brac|\brun|løp|renn|ritt|ski|triath/i.test(d) && !/championship|mesterskap|multi-sport|games\b|lekene|athletics at/i.test(d) && !(/cycl|sykkel/i.test(d) && !/norw|norsk|norge/i.test(d))],
    kjentdyr: [0, (d) => !/breed|\brase|\bspecies|\bart\b|genus|fictional|fiktiv|film\b.*\bdirected|TV series|\bapp\b|mumm|hominin|australopith|homin|spacecraft|satellite|mission|subspecies|human|skeleton of a (?:girl|woman|man)|prank/i.test(d)],
    robot: [0, (d) => /robot|rover|android|drone|droid|humanoid|lander|vehicle|arm\b|automat|exoskelet|vacuum|støvsuger/i.test(d) && !(/probe|spacecraft|orbiter|sonde|satellit|aerial|aircraft|UAV/i.test(d) && !/rover|lander/i.test(d))],
  },
  artist: {
    motown: [0, /^(?!.*(?:\balbum|\bsong\b|\bsingle\b|compilation|soundtrack)).*/i],
    synth: [0, /^(?!.*(?:south korean|sørkoreansk|k-?pop|girl group|jentegruppe|boy ?band|pub rock)).*/i],
    "norsk-rap": [0, /rapp|hip|music|musi|artist|band|duo|group|gruppe|sing|sang|produc|\bDJ/i],
  },
}
let rolle = null
/** Drops the tags the descriptions do not bear out, or, while `rolle.samler` is set, notes which descriptions are needed. */
function utenFeilRolle(ting) {
  const krav = ROLLER[rolle?.navn]
  if (!krav) return ting
  return Object.fromEntries(
    Object.entries(ting).map(([x, v]) => [
      x,
      {
        ...v,
        t: v.t.filter((m) => {
          const [min, passer] = Array.isArray(krav[m]) ? krav[m] : [15, krav[m]]
          if (!passer || v.s < min || !/^Q\d+$/.test(x)) return true
          if (rolle.samler) return rolle.samler.add(x)
          const d = rolle.hva[x]
          return !d || (typeof passer === "function" ? passer(d) : passer.test(d))
        }),
      },
    ])
  )
}
function rader(ting, { navnOk = () => true, sted = false, andre = SPRAK, krav } = {}) {
  return Object.values(krav ? utenFeilRolle(ting) : ting)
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
  // October to December 2027.
  baerum: /^Bærum$/,
  asker: /^Asker$/,
  sandnes: /^Sandnes$/,
  alesund: /^Ålesund$/,
  drammen: /^Drammen$/,
  vesteralen: /^(?:Andøy|Bø|Hadsel|Sortland|Øksnes)$/,
  "moss-rade": /^(?:Moss|Råde)$/,
  "dalane-sirdal": /^(?:Eigersund|Sokndal|Lund|Bjerkreim|Sirdal)$/,
  "nord-troms": /^(?:Lyngen|Storfjord|Skjervøy|Nordreisa|Karlsøy)$|Kåfjord|Kvænangen/,
  "larvik-sandefjord": /^(?:Larvik|Sandefjord)$/,
  sunnhordland: /^(?:Bømlo|Stord|Fitjar|Tysnes|Kvinnherad|Austevoll|Sveio|Etne)$/,
  "tonsberg-faerder": /^(?:Tønsberg|Færder)$/,
  "midt-troms": /^(?:Senja|Sørreisa|Dyrøy|Målselv|Bardu|Salangen|Lavangen|Balsfjord)$|Lavangen/,
  sotra: /^(?:Øygarden|Askøy)$/,
  vaernes: /^(?:Stjørdal|Malvik|Meråker|Selbu|Tydal)$/,
  salten: /^(?:Bodø|Beiarn|Fauske|Gildeskål|Hamarøy|Meløy|Saltdal|Steigen|Sørfold)$|Fauske|Hamarøy|Sørfold/,
  // January and February 2028.
  nordhordland: /^(?:Alver|Austrheim|Fedje|Gulen|Masfjorden|Modalen|Osterøy|Vaksdal)$/,
  "fredrikstad-sarpsborg": /^(?:Fredrikstad|Sarpsborg)$/,
  helgeland: (k) => k.knr.startsWith("18") && /^(?:Bindal|Sømna|Brønnøy|Vega|Vevelstad|Herøy|Alstahaug|Leirfjord|Vefsn|Grane|Dønna|Nesna|Hemnes|Rana|Lurøy|Træna|Rødøy|Meløy)$|Hattfjelldal/.test(k.kommune),
  ofoten: (k) => /^(?:Evenes|Lødingen)$|Narvik|Evenes|Tjeldsund/.test(k.kommune) || (/Hamarøy/.test(k.kommune) && k.lon > 15.75),
  "ringerike-hole": /^(?:Ringerike|Hole)$/,
  voss: /^Voss$/,
}
/** Mountain districts by latitude and longitude: there people know peaks, lakes, cabins and valleys, villages or not. */
const FJELLTRAKTER = {
  jotunheimen: [61.17, 61.78, 7.68, 9.12],
  "rondane-dovrefjell": [61.62, 62.62, 8.75, 10.45],
  hardangervidda: [59.82, 60.68, 6.95, 8.55],
}
const FJELLTYPE = /^(?:fjell|fjellIDagen|topp|fjellområde|vidde|vann|innsjø|dal|dalføre|botn|isbre|juv|foss|elv|turisthytte|hotell|severdighet|verneområde|grend|bygdelagBygd|tettsted|tettbebyggelse|stasjon|museumGalleriBibliotek|hei|rygg|egg|skar|os|alpinanlegg|landskapsområde|setervoll)$/
/** How far it is to the nearest place in the sea, in kilometres, for "langs Sørlandskysten". */
function vedSjoen(alle, km) {
  const ruter = new Map()
  for (const k of alle) if (/ISjø$/.test(k.type)) {
    const r = `${Math.floor(k.lat * 20)} ${Math.floor(k.lon * 10)}`
    ruter.set(r, [...(ruter.get(r) ?? []), k])
  }
  return (k) => [-1, 0, 1].some((i) => [-1, 0, 1].some((j) => (ruter.get(`${Math.floor(k.lat * 20) + i} ${Math.floor(k.lon * 10) + j}`) ?? []).some((x) => Math.hypot((x.lat - k.lat) * 111, (x.lon - k.lon) * 57) <= km)))
}
const SORLANDSKYST = /^(?:Kragerø|Risør|Tvedestrand|Arendal|Grimstad|Lillesand|Kristiansand|Lindesnes|Lyngdal|Farsund|Kvinesdal|Flekkefjord)$/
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
/** The shore of a lake as [latitude, longitude] (OpenStreetMap, ODbL). */
const strandlinje = (navn) => async () => {
  const j = JSON.parse(await hentTekst("https://overpass-api.de/api/interpreter", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `data=${encodeURIComponent(`[out:json][timeout:60];relation["natural"="water"]["name"="${navn}"];out geom;`)}` }))
  const sett = new Set(j.elements.flatMap((e) => [e, ...(e.members ?? [])]).flatMap((m) => m.geometry ?? []).map((g) => `${g.lat.toFixed(3)},${g.lon.toFixed(3)}`))
  return [...sett].map((x) => x.split(",").map(Number))
}
// What people call a place: where they live first, then islands, fjords and what else is large enough to be known.
const BOSTED = /^(?:by|bydel|tettsted|tettsteddel|tettbebyggelse|bygdelagBygd|grend|boligfelt|landskapsområde|kommune|administrativBydel)$/
const NATUR = /^(?:øyISjø|øygruppeISjø|fjord|sundISjø|vågISjø|vikISjø|halvøy|halvøyISjø|nesISjø|dal|dalføre|innsjø|vann|vidde|fjellområde|fjell|foss|isbre|strandISjø|verneområde)$/
const ANLEGG = /^(?:alpinanlegg|fornøyelsespark|turisthytte|flyplass|severdighet|stasjon|fyrstasjon|museumGalleriBibliotek|idrettsanlegg|industriområde|militærtByggAnlegg|sykehus|kraftstasjon|hotell)$/
// The larger lakes, rivers, waterfalls, gorges and hills, by type and importance.
const VANN = /^(?:innsjø[E-M]|vann[F-M]|elv[I-M]|foss[F-M]|botn[E-M]|juv[F-M]|ås[F-M])$/
const GARD = /^(?:gard|navnegard)$/
// One or two towns are asked for: what is named there is what people have, down to the small farms, the hills and the schools.
const TETT = new Set(["baerum", "asker", "sandnes", "alesund", "drammen", "moss-rade", "larvik-sandefjord", "tonsberg-faerder", "fredrikstad-sarpsborg"])
const I_TETT = /^(?:bruk|gammelBosettingsplass|kirke|skole|barnehage|helseinstitusjon|sykehus|holdeplass|busstopp|stasjon|hyttefelt|park|kai|brygge|torg|vegkryss|havn|nesISjø|nes|vikISjø|vik|vågISjø|øyISjø|øy|holmeISjø|holme|halvøyISjø|sundISjø|ås|haug|høyde|fjell|topp|berg|skog|li|tjern|vann|elv|foss|dam|kanal|strandISjø|strand|badeplass|idrettsanlegg|idrettshall|fengsel|industriområde|severdighet|museumGalleriBibliotek|forsamlingshusKulturhus|annenKulturdetalj|tunnel|utsiktspunkt|hotell|serveringssted|gravplass|fabrikk|forretningsbygg|rygg|myr|bru|slette|eneboligMindreBoligbygg|eiendom|fyrstasjon|verneområde|militærtByggAnlegg|turisthytte)$/
/** "Jar" for Jar skole, "Gand" for Gand kirke: a school is named after where it is. */
const utenBygg = (n) => n.replace(/ (?:(?:ungdoms|barne|videregående |vgs )?skole|skule|kirke|kyrkje|kapell|barnehage|holdeplass|stasjon|sykehjem|bo- og (?:service|omsorgs)(?:center|senter)|bruk|båthavn|hotell|gravlund|kirkegård|naturreservat|stadion|idrettspark|fengsel|park)$/i, "")
// In a city also its quays, parks, islets and crossings are places people know.
const I_BY = /^(?:Fredrikstad|Sarpsborg|Stavanger|Kristiansand|Tromsø|Sandnes|Ålesund|Drammen)$/
const I_BYEN = /^(?:kai|park|holmeISjø|øyISjø|vegkryss|torg|nesISjø)$/
const DELT = /^(?:Nordre|Nørdre|Nedre|Øvre|Øvste|Søndre|Søre|Nedste|Nigard|Oppigard|Østre|Austre|Vestre|Mellom|Midtre|Store|Vesle|Lille|Ytre|Indre|Heimre|Gamle|Ny|Nye|Utigard|Innigard|Sygard|Norigard) /
const viktighet = (v) => v.charCodeAt(0) - 64
/** Is a place in a district? "Sortland - Suortá" is Sortland. */
const iDistrikt = (d, k) => (d instanceof RegExp ? d.test(k.kommune) || k.kommune.split(" - ").some((x) => d.test(x)) : d(k))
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
  // Near a lake: a village or a town within two kilometres, a farm, a headland or a jetty within one.
  const vedVann = (strand, k, km) => k.lat > 60.35 && k.lat < 61.2 && k.lon > 10.3 && k.lon < 11.4 && strand.some(([lat, lon]) => Math.hypot((lat - k.lat) * 111, (lon - k.lon) * 54.5) <= km)
  const VED_VANN = /^(?:nes|vik|øy|holme|strand|halvøy|sund|brygge|kai|havn|småbåthavn|badeplass|park|campingplass|kirke|severdighet|museumGalleriBibliotek|idrettsanlegg|stasjon|verneområde|friluftsområde|bru)$/
  const naerSjoen = vedSjoen(alle.filter((k) => SORLANDSKYST.test(k.kommune)), 1.2)
  for (const k of alle) {
    const by = k.type === "by" || k.type === "tettsted"
    if (by) for (const [id, re] of Object.entries(FYLKE)) if (re.test(k.knr)) for (const n of k.navn) legg(n, k, id)
    if (MARKA.test(k.type) && iMarka(k)) for (const n of k.navn) legg(n, k, "oslomarka")
    if (OY.test(k.type) && iOslofjorden(k)) for (const n of k.navn) legg(n, k, "oy-oslofjorden")
    if (k.type === "øygruppeISjø") for (const n of k.navn) legg(n, k, "oygruppe")
    if (OY.test(k.type) && k.knr.startsWith("50")) for (const n of k.navn) legg(n, k, "oy-trondelag")
    if (OY.test(k.type) && /^5[56]/.test(k.knr)) for (const n of k.navn) legg(n, k, "oy-nord")
    if (OY.test(k.type) && k.knr.startsWith("18")) for (const n of k.navn) legg(n, k, "oy-nordland")
    if (OY.test(k.type) && /^(?:11|15|46)/.test(k.knr)) for (const n of k.navn) legg(n, k, "oy-vestland")
    if (/^(?:18|55|56)/.test(k.knr) && (k.type === "fjord" || (/^(?:vågISjø|sundISjø|vikISjø)$/.test(k.type) && /fjord(?:en)?$/.test(k.navn[0])))) for (const n of k.navn) legg(n, k, "fjord-nord")
    if (/^(?:18|55|56)/.test(k.knr) && k.type === "elv") for (const n of k.navn) legg(n, k, "elv-nord")
    if ((BOSTED.test(k.type) && vedVann(raa.mjosa, k, 2)) || ((GARD.test(k.type) || VED_VANN.test(k.type)) && (GARD.test(k.type) ? garder.get(k.navn[0]).size <= 30 : true) && vedVann(raa.mjosa, k, k.type === "bru" ? 0.4 : 1))) for (const n of k.navn) legg(n.replace(/ kommune$/, ""), k, "mjosa")
    if (/^(?:fjellområde|vidde)$/.test(k.type)) for (const n of k.navn) legg(n, k, "fjellomrade")
    if (/^(?:strandISjø|badeplass|strand)$/.test(k.type) || (/^vik(?:ISjø)?$/.test(k.type) && /sand(?:en|a|ane|vika)?$|strand(?:a|en)?$/i.test(k.navn[0]))) for (const n of k.navn) legg(n, k, "strand")
    if (/^(?:park|havnehage|friluftsområde)$/.test(k.type) && k.knr === "0301") for (const n of k.navn) legg(n, k, "park-oslo")
    if (k.type === "adressenavn" && k.knr === "5001") for (const n of k.navn) legg(n, k, "gate-trondheim")
    if (SORLANDSKYST.test(k.kommune) && (BOSTED.test(k.type) || OY.test(k.type) || /^(?:havn|fyrstasjon|halvøyISjø|nesISjø|strandISjø|badeplass)$/.test(k.type)) && (/ISjø$|^(?:havn|fyrstasjon|badeplass|kommune|by)$/.test(k.type) || naerSjoen(k))) for (const n of k.navn) legg(n.replace(/ kommune$/, ""), k, "sorlandskysten")
    if (FJELLTYPE.test(k.type)) for (const [id, [a, b, c, d]] of Object.entries(FJELLTRAKTER)) if (k.lat > a && k.lat < b && k.lon > c && k.lon < d) for (const n of k.navn) legg(n, k, id)
    if (k.type === "adressenavn" && k.knr === "0301") for (const n of k.navn) if (!/(?:øya|kalven|parken|holmen|marka)$/.test(n)) legg(n, k, "gate-oslo")
    if (k.type === "adressenavn" && k.knr === "4601") for (const n of k.navn) legg(n, k, "gate-bergen")
    for (const [id, langs] of veger) if (langs(k)) for (const n of k.navn) legg(n, k, id)
    const v = viktighet(k.viktig)
    const bosted = BOSTED.test(k.type)
    const gard = GARD.test(k.type)
    if (I_TETT.test(k.type)) for (const [id, d] of distrikter) if (TETT.has(id) && d.test(k.kommune))
      for (const n of new Set(k.navn.flatMap((n) => [n, utenBygg(n)]))) if (!byer.has(n) || byer.get(n).every((x) => x.type === "tettsted") || byer.get(n).some((x) => d.test(x.kommune))) legg(n, k, id)
    // Nature from G (fjords, larger bays) and H (hills, valleys, lakes), in all of Finnmark only the largest.
    if (!(bosted || gard || (ANLEGG.test(k.type) && v >= 3) || (I_BY.test(k.kommune) && I_BYEN.test(k.type)) || (NATUR.test(k.type) && v >= (/ISjø$|^fjord$/.test(k.type) ? 7 : 8)) || VANN.test(k.type + k.viktig) || (I_BY.test(k.kommune) && k.type === "vann"))) continue
    for (const [id, d] of distrikter) {
      if (!iDistrikt(d, k) || (id === "finnmark" && v < 9 && !BOSTED.test(k.type) && !GARD.test(k.type))) continue
      const her = (x) => iDistrikt(d, x)
      for (const n of k.navn) if ((bosted && v >= 8) || !byer.has(n) || byer.get(n).some(her)) if (!gard || garder.get(n).size <= 30) legg(k.type === "kommune" ? n.replace(/ kommune$/, "") : n, k, id)
    }
  }
  return [...ut].sort(([a, x], [b, y]) => y.v - x.v || (a < b ? -1 : 1)).map(([n, r]) => [n, "", r.v, kortOy(n, r.merker, ut), "", [...r.merker].sort().join("|")])
}
/** An island is known with and without its article: Hisarøyna is Hisarøy and Hisarøya too, when no other place has that name. */
const kortOy = (n, merker, andre) => (/.øyn?a$/.test(n) && [...merker].some((m) => m.startsWith("oy-")) ? [n.replace(/øyn?a$/, "øy"), n.replace(/øyna$/, "øya")].filter((x) => x !== n && !andre.has(x)).join("|") : "")
/** Kartverket's names of one type from an importance on, as things the way `wikidata` gives them (`s`: known as `s` Wikipedias). */
function kartverket(type, fra, s) {
  const ut = {}
  for (const k of stedsnavn()) if (k.type === type && k.viktig >= fra) for (const n of k.navn) ut[`K${n}`] = { s, no: "", l: { nb: n }, a: [], e: [], t: [NORGE] }
  return ut
}
/** Norway's islands north of the Arctic Circle. */
function nordligeOyer() {
  const ut = {}
  for (const k of stedsnavn()) if (/^øy(?:ISjø|gruppeISjø)$/.test(k.type) && k.viktig >= "E" && k.lat >= 66.56) for (const n of k.navn) ut[`K${n}`] = { s: 1, no: "", l: { nb: n }, a: [], e: [], t: [NORGE], p: [k.lat, k.lon] }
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
  "mellom-amerika": [2000, "BZ", "CR", "SV", "GT", "HN", "NI", "PA", "CU", "DO", "HT", "JM", "PR", "TT", "BS", "BB", "GD", "LC", "VC", "AG", "DM", "KN", "AW", "CW", "SX", "BQ", "MQ", "GP", "KY", "VG", "VI", "AI", "MS", "TC", "MF", "BL"],
  "wales-nirland": [1000, "GB.WLS", "GB.NIR"], "normandie-bretagne": [1000, "FR.28", "FR.53"], ddr: [2000, "DE.11", "DE.12", "DE.13", "DE.14", "DE.15"], "sor-italia": [4000, "IT.01", "IT.02", "IT.03", "IT.04", "IT.11", "IT.13", "IT.15"],
  "romania-bulgaria": [4000, "RO", "BG"], skaane: [200, "SE.27"],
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
const INDISKE = ["Q826", "Q1042", "Q1027", "Q970", "Q1019", "Q17070", "Q17063", "Q43448", "Q31063", "Q36004", "Q854", "Q129003"]
const OYLAND = { japan: ["Q17"], frankrike: ["Q142", "Q30971", "Q33788", "Q17070", "Q17012", "Q17054", "Q17063", "Q34617", "Q35555", "Q25362", "Q126125", "Q129003"], usa: ["Q30", "Q16635", "Q1183", "Q11703", "Q16641", "Q16644"], canada: ["Q16"], thailand: ["Q869"] }
const IKKE_OY = /national park|ghetto|reefs|^sealand$|^kriegers flak$/i
/** Which narrower prompts an island answers, by country and position. */
function oymerker(v) {
  const britisk = har(v, ["Q145", "Q785", "Q25230", "Q9676"]) && innen(v, 49, 61.5, -14, 2.5) && v.no !== "Irland (øy)" && v.l.en !== "Ireland"
  const baltisk = har(v, ["Q34", "Q35", "Q33", "Q191", "Q211", "Q37", "Q36", "Q183", "Q159"]) && innen(v, 53.6, 65.95, 9.4, 30.5) && (v.p[1] > 12.4 || v.p[0] < 56.3) && !innen(v, 60.3, 65, 24.5, 31) && !I_INNSJO.some((x) => innen(v, ...x))
  const atlantisk = v.t.includes("Q97") || (har(v, ["Q189", "Q4628", "Q27", "Q1011", "Q1039", "Q223"]) && !innen(v, 70, 84, -30, 0)) || (britisk && innen(v, 49, 61.5, -14, -4.9)) || innen(v, 27, 40, -32, -13)
  const indisk = Boolean(v.p) && (har(v, INDISKE) || innen(v, -60, 23.5, 39, 97.6) || innen(v, -36, -9, 97, 115.95) || innen(v, -9, 5.8, 94, 102)) && !(v.p[0] > 12.4 && v.p[1] < 43.4) && !innen(v, 23.4, 31, 47, 57) && !har(v, ["Q869", "Q833"])
  return [indisk && "indiske", Boolean(v.p) && v.p[0] >= 66.56 && "polar", britisk && "storbritannia", baltisk && "ostersjoen", v.t.includes("Q34") && "sverige", har(v, ["Q183", "Q55"]) && "tysk-nederlandsk", v.t.includes("Q224") && "kroatia", v.t.includes("Q38") && "italia", ...Object.entries(OYLAND).map(([id, q]) => har(v, q) && id), atlantisk && "atlanterhavet", (innen(v, 27.4, 29.5, -18.4, -13.2) || innen(v, 36.8, 40, -31.5, -24.8) || innen(v, 30, 33.3, -17.4, -15.7)) && "makaronesia"].filter(Boolean)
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
/** Of one class (or a class under it), in Norway. One class at a time: together they time out. */
const NORSK_TYPE = (q) => `?x wdt:P31/wdt:P279* wd:${q} ; wdt:P17 wd:Q20 .`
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
const KLASSISK = /compos|komponist|conductor|dirigent|lutenist|organist|kantor|cantor/i
const POP = /sing(?:er|ing)|sanger|vokal|vocal|\bpop\b|rock|jazz|electr|elektr|\bDJ\b|rapp|låtskriv|songwriter|\bband\b|film|musiker|musician/i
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
const IKKE_SEVERDIGHET = /station|stasjon|airport|lufthavn|flyplass|universit|power plant|kraftverk|hospital|sykehus|\bschool\b|expressway|motorway|\bline\b|circuit|racecourse|embassy|ambassade|prison|fengsel|detention|\bcamp\b|leir\b|district|province|prefecture|disaster|metro\b|subway|oil field|army|headquarters|air base|naval|earthquake|distiller|whisk|shipbuild|\broute\b|\bA\d+\b|archaeological culture|\bban\b/i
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
const SELSKAP_FRA_NYE = { fransk: [["Q142"], 4], "kina-korea": [["Q148", "Q884", "Q8646"], 4] }
const SELSKAP_FRA_HOST = { italiensk: ["Q38", 5], svensk: ["Q34", 2], tysk: ["Q183", 6] }
/** Makes by what they make, from the categories of the English Wikipedia, from how many Wikipedias. */
const MERKEKATEGORI = {
  lastebil: [2, 2, ["Truck manufacturers", "Bus manufacturers", "Truck manufacturers by country", "Bus manufacturers by country", "Trolleybus manufacturers"]],
  sykkel: [2, 2, ["Cycle manufacturers", "Cycle manufacturers by country", "Mountain bike manufacturers", "Cycle parts manufacturers"]],
  verktoy: [1, 2, ["Tool manufacturing companies", "Tool manufacturing companies of the United States", "Power tool manufacturers", "Garden tool manufacturers", "Knife manufacturing companies", "Tool manufacturing companies of Germany", "Tool manufacturing companies of Sweden", "Tool manufacturing companies of Japan"]],
  lyd: [1, 2, ["Headphones manufacturers", "Loudspeaker manufacturers", "Audio equipment manufacturers of the United States", "Audio equipment manufacturers", "Audio equipment manufacturers of the United Kingdom", "Audio equipment manufacturers of Japan", "Audio equipment manufacturers of Germany", "Audio equipment manufacturers of Denmark", "Audio amplifier manufacturers", "Phonograph manufacturers"]],
  whisky: [1, 2, ["Scotch whisky", "Distilleries in Scotland", "Whisky distilleries in Scotland", "Irish whiskey", "Distilleries in Ireland", "Bourbon whiskey", "Japanese whisky", "Canadian whisky", "American whiskey", "Blended Scotch whisky", "Tennessee whiskey", "Whisky brands", "Rye whiskey", "Whisky distilleries in Japan", "Whiskies of the United States"]],
  brennevin: [1, 2, ["Vodka brands", "Vodkas", "Gins", "Gin brands", "Rums", "Rum brands", "Cognac", "Cognac brands", "Tequila", "Tequila brands", "Tequilas", "Liqueurs", "Herbal liqueurs", "Brandies", "Brandy brands", "Bitters", "Akvavit", "Norwegian distilled drinks", "Swedish distilled drinks", "Swedish vodkas", "Polish vodkas", "Russian vodkas", "Coffee liqueurs", "Cream liqueurs", "Anise liqueurs and spirits", "German liqueurs", "Italian liqueurs", "French liqueurs", "Alcoholic drink brands", "Pernod Ricard brands", "Diageo brands"]],
  instrument: [2, 2, ["Musical instrument manufacturing companies", "Guitar manufacturing companies", "Piano manufacturing companies", "Musical instrument manufacturing companies of the United States", "Musical instrument manufacturing companies of Germany", "Musical instrument manufacturing companies of Japan", "Percussion instrument manufacturing companies", "Synthesizer manufacturing companies", "Brass instrument manufacturing companies", "Bass guitar manufacturing companies", "Guitar amplifier manufacturers", "Organ builders", "Accordion makers", "Cymbal manufacturing companies"]],
  traktor: [2, 1, ["Tractor manufacturers", "Tractor manufacturers by country", "Tractor manufacturers of the United States", "Defunct tractor manufacturers"]],
  fly: [2, 2, ["Aircraft manufacturers", "Aircraft manufacturers by country", "Defunct aircraft manufacturers", "Helicopter manufacturers", "Glider manufacturers"]],
  gammelbil: [2, 2, ["Defunct motor vehicle manufacturers", "Defunct motor vehicle manufacturers by country", "Defunct brands of cars", "Defunct motor vehicle manufacturers of the United Kingdom", "Defunct motor vehicle manufacturers of the United States", "Defunct motor vehicle manufacturers of Germany", "Defunct motor vehicle manufacturers of France", "Defunct motor vehicle manufacturers of Italy"]],
  hotell: [1, 2, ["Hotel chains", "Hotel chains by country", "Hotel chains in the United States", "Hotel chains in the United Kingdom", "Hotel chains in Norway", "Hotel chains in Sweden", "Hotel chains in Spain", "Hotel chains in Germany", "Hotel chains in France", "Hotel chains in India", "Resort chains"]],
  post: [1, 2, ["Postal organizations", "Logistics companies", "Courier services", "Postal organizations by country", "Express mail", "Private mail carriers", "Package delivery companies", "Transport companies"]],
  rom: [1, 2, ["Space agencies", "Private spaceflight companies", "Commercial launch service providers", "Space organizations", "Spacecraft manufacturers", "Aerospace companies of the United States", "Space agencies by country", "Rocket engine manufacturers of the United States"]],
  forskning: [0, 5, ["Research institutes", "International research institutes", "Physics research institutes", "Particle physics facilities", "Medical research institutes", "Max Planck Institutes", "Biological research institutes"]],
  parti: [0, 40, ["Political parties"]],
}
// A category of makers holds their models, stadiums, crashes and teams too. What a thing is said to be decides: [what it makes, that it is a maker, not].
const MAKER = /manufactur|compan|\bbrand|maker|producer|produs|firm\b|firma|builder|merke|corporation|marque|konsern|selskap|fabrik|group|enterprise|business|bedrift|division|subsidiary|workshop|luthier|foundry|factory|house|label|start-?up/i
const IKKE_MAKER = /stadium|\barena\b|football|building|skyscraper|\bclub\b|museum|\bmodel|battle|award|\bcrash|accident|\battack|bombing|\bflight\b|format|racing team|cycling team|formula one|formel 1|\bville\b|municipality|kommune|\bcity\b|\btown\b|series|person|born|\(\d{4}|\bsong|album|film|\bwar\b|designed by|manufactured by|made by|produced by|built by|developed by|type of|\bclass of\b/i
const MERKEROLLE = {
  lastebil: [/truck|lorr|\bbus(?:es)?\b|coach|vehicle|automo|\bcar\b|motor|lastebil|buss|\bbil/i, MAKER, /motorcycle|\btires?\b|bearing/i],
  sykkel: [/bicycl|\bcycles?\b|\bbikes?\b|sykkel|cycling/i, MAKER, /\bparts\b|component|clothing|tires?\b|tyres?\b/i],
  verktoy: [/tool|kni(?:fe|ves)|blade|\bsaws?\b|garden|power|outdoor|machin|hardware|verktøy|kniv|conglomerate|engineering|electr/i, MAKER, /firearm|\bguns?\b|machine tools?\b/i],
  lyd: [/audio|headphone|loudspeaker|speaker|sound|hi-?fi|electronic|elektronikk|microphone|amplif|lyd|høyttaler|conglomerate/i, MAKER, /guitar|semiconductor|memory|musical instrument|\bgames?\b/i],
  whisky: [/whisk|bourbon|distill|scotch|destilleri/i, /./, /cocktail|\btype of|\bstyle|geographical|region|category|beer|drink made|generic|\bcup\b/i],
  brennevin: [/spirit|liqueur|vodka|\bgin\b|\brum\b|tequila|cognac|brandy|akvavit|aquavit|distill|bitter|absinth|liquor|alcoholic|aperitif|apéritif|digestif|mezcal|pisco|sprit|likør|brennevin|konjakk/i, new RegExp(`${MAKER.source}|distiller|liqueur (?:from|of|made)|\\b(?:Italian|German|French|Polish|Swedish|Norwegian|Danish|Finnish|Mexican|Irish|Dutch|Spanish|Czech|Hungarian|Croatian|Russian)\\b.*(?:liqueur|bitters?|vodka|gin|rum|aperitif|digestif)`, "i"), /cocktail|\bbeers?\b|\bwines?\b|champagne|whisk|\bfood|plant|dessert|cake|pastry|mixed drink|type of|style of|category|appellation|museum/i],
  instrument: [/instrument|guitar|piano|drum|synth|organ\b|organs\b|amplif|cymbal|keyboard|accordion|\bharps?\b|violin|flute|brass|music|percussion|pickup|pedal|instrument|gitar|orgel/i, MAKER, /record label|\bband\b|composer|concert/i],
  traktor: [/tractor|agricult|farm|machin|traktor|landbruk|vehicle|automo|engine/i, MAKER, /\btank\b|half-track|military|weapon/i],
  fly: [/aircraft|aerospace|aviation|airplane|aeroplane|helicopter|glider|sailplane|airship|\bfly|luftfart|seaplane|\bplanes?\b|space/i, MAKER, /\bairline|airport|flyselskap|air force|\bengines?\b|missile|spacecraft manufact/i],
  gammelbil: [/\bcars?\b|automo|motor|vehicle|\bbil/i, MAKER, /motorcycle(?!s? and)|racing|tank|aircraft|locomotive|\btrucks?\b|\bbus(?:es)?\b|guitar|weapon|parts|holding|scooter|engine manufact|cyclecar rac/i],
  hotell: [/hotel|resort|hospitality|motel|hostel|\binns?\b|hotell|lodging/i, /chain|\bbrand|compan|group|kjede|operator|corporation|franchise|cooperative|merke|konsern|selskap/i, /restaurant|hotel in\b|attack|building|skyscraper|hotell i\b/i],
  post: [/postal|\bpost|courier|parcel|package|delivery|express|\bmail|logist|\bbud|pakke/i, /compan|operator|service|organi|administration|selskap|corporation|provider|agency|verk\b|enterprise|subsidiary|business/i, /airline|accident|stamp|museum|\bport\b|container|shipping|railway|transit|crash|food|supply chain|newspaper|treaty|union|conference/i],
  rom: [/space|rocket|launch|satellit|romfart|astronaut|lunar|rakett/i, /agency|compan|organi|manufactur|corporation|start-?up|administration|institut|contractor|selskap|byrå|provider|cent(?:er|re)\b|enterprise|society/i, /mission|telescope|probe|program(?:me)?\b|\bbase\b|\bsite\b|missile|spaceport|museum|cosmodrome|launch vehicle (?:family|by)|person|film/i],
  forskning: [/research|institut|laborator|observator|forskning|think tank|scien/i, /institut|laborator|cent(?:er|re)|organi[sz]ation|council|agency|academy|society|facility|observatory|think tank|senter|stiftelse|association|foundation|unit|organisasjon/i, /museum|librar|garden|space station|prize|novel|\buniversity in|private university|public university|telescope|statistic|space ?port|spaceflight cent/i],
  parti: [/part(?:y|i)\b|partiet|movement|front\b|alliance|coalition|bevegelse|league|union|politic|politisk/i, /./, /\bcountry|sovereign|island (?:nation|state)|politician|election|stat i\b/i],
  "norsk-tele": [/tele|mobil|internet|broadband|bredbånd|cable|fib(?:er|re)|nett/i, MAKER, /satellit|radio station|kystradio|institut|videoconf/i],
  "norsk-klaer": [/norw|norsk/i, /./, /adidas/i],
}
// A company Wikidata gives two countries belongs to the one its description names.
const FRA_LANDET = { tysk: /german|tysk/i, svensk: /swed|sven|svensk/i, italiensk: /ital/i, fransk: /fren|fran[cs]/i, "kina-korea": /chin|kines|kore|hong kong/i }
const ANDRE_LAND = /\b(?:American|British|English|Scottish|Irish|French|German|Germany|Italian|Italy|Swedish|Sweden|Norwegian|Norway|Danish|Denmark|Finnish|Dutch|Belgian|Swiss|Austrian|Spanish|Portuguese|Japanese|South Korean|Korean|Chinese|Hong Kong|Taiwanese|Indian|Australian|Canadian|Russian|Polish|Czech|Hungarian|Greek|Turkish|Israeli|Brazilian|Luxembourg\w*|United States|United Kingdom|France|Austria|Switzerland|Netherlands|amerikansk|britisk|fransk|norsk|dansk|finsk|nederlandsk|sveitsisk|østerriksk|japansk|svensk|tysk|italiensk)\b/i
const IKKE_FIRMAHVA = /\blibrar|castle|palace\b|\bslott|opera house|\bevent\b|festival|museum|musical group|collective|transmission|\bport\b|\bschool\b|train service|high-speed/i
/** Those of a category that are said to be what it is about; what nobody has described is taken on its category. */
const iRollen = (id, ting, hva) => {
  const [hvilke, slag, ikke] = MERKEROLLE[id] ?? [/./, /./, /^$/]
  return Object.fromEntries(Object.entries(ting).filter(([x]) => !hva[x] || (hvilke.test(hva[x]) && slag.test(hva[x]) && !ikke.test(hva[x]) && (id === "parti" || id === "forskning" || id === "post" || id === "rom" || id === "hotell" || !IKKE_MAKER.test(hva[x])))))
}
const NORSKMERKE = {
  "norsk-klaer": ["Norske klesmerker", "Norske motemerker", "Norske tekstilbedrifter", "Norske klesprodusenter", "Norske sportsutstyrsprodusenter", "Norske tekstilprodusenter", "Norske skoprodusenter", "Norske merkevarer"],
  "norsk-tele": ["Norske teleselskaper", "Norske telekommunikasjonsselskaper", "Norske mobiloperatører", "Norske telekomselskaper", "Norske internettleverandører", "Telekommunikasjonsselskaper i Norge", "Telekommunikasjon i Norge", "Mobiloperatører"],
  "norsk-kollektiv": ["Norske busselskaper", "Norske jernbaneselskaper", "Tidligere norske busselskaper", "Norske kollektivtransportselskaper", "Norske trafikkselskaper", "Norske ferjerederier", "Norske ferjeselskaper", "Tidligere norske jernbaneselskaper", "Norske transportselskaper", "Kollektivtransport i Norge", "Kollektivtransportselskaper i Norge", "Busselskaper i Norge", "Norske rutebilselskaper", "Norske sporveisselskaper", "Norske dampskipsselskaper", "Jernbaneselskaper i Norge", "Norske passasjerrederier", "Fergeselskaper i Norge"],
  "norsk-forskning": ["Norske forskningsinstitutter", "Forskningsinstitutter i Norge", "Norske forskningsorganisasjoner", "Forskningssentre i Norge", "Sentre for fremragende forskning"],
}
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
  // With the bar at the end of the line ("nickname = X |"), the next fields are in here too.
  return m[1]
    .split(/\|\s*\n?\s*[\p{L}\d _-]+=/u)[0]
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
const BYER_HOST = ["mellom-amerika", "wales-nirland", "normandie-bretagne", "ddr", "sor-italia", "romania-bulgaria", "skaane"]
/** Coaches, regions and stray words in the infobox line for nicknames. */
const IKKE_LANDSLAG = new Set(["Other nicknames", "Dragan Stojković", "Luis Fernando Suárez", "Edward Iordănescu", "Matjaž Kek", "Koldo Álvarez", "Eyðun Klakstein", "Konrad Fünfstück", "Sonia Bermúdez Tribano", "Ingen", "Fudbalski Savez Bosne i Hercegovine", "La ES", "La H", "Border", "Pron", "Thumb", "The Sea", "Galactic", "Best of All Times", "Det beste", "The giants", "Tall of Iran", "Formerly: Les Ecureuils", "Tidl.: «Gresshoppene", "Røde", "Hvite", "Blå", "Maynas", "Slimani Alaoui", "Leonardo Cuellar", "Mulan", "Maria Delicoiu", "Takashi Norimatsu", "Enala Simbeye Phiri", "Darko Zizek", "Dravograd", "Clémentine Touré", "Daniel Zirbes", "Serbia Perica Krstić", "Vatche Sarkissian", "Oleg Lapsjin", "Sovjetunionen", "Abd Alghani Tatish", "Paras Choudhary", "Kamalapur", "Janeman Farouk", "Sør-Koreas flagg Sang Hoon Kim", "Volker Hofferbert", "Khaled al-Harban", "Lucy", "Thom Mkolongo", "Corsica", "Sardinia", "Snake", "Eretz Israel", "Gulbara Umatalieva", "Timothy Inifiri", "Edelweiss", "Dean Jules", "Kilifi Ulele", "Beans", "Donkeys", "The Track", "Footes Lane", "Corbet Field", "Kent Gray", "Saint Vincent og Grenadinene", "Vandyke Bethel", "Cesar Efrain Guitierrez Alvarez", "Job Alwin", "Christian Thwala", "Christopher Vaugn", "Thiago Brandão da Cunha", "Hypolite Robertson", "Saint Lucia", "Sean Kirton", "Maria Taju", "Likhetho Mokhati", "Provence", "Catalonia", "Tibet", "Iraqi Kurdistan", "Prouvenco-football.org", "Republic of China", "Eyal Zayed", "Western Armenia", "Chagos Islands", "Cascadia", "The cricket map", "The Red Sea Cucumber", "Cricket Bible", "Aragon", "Andalusia", "FFP Cayman Rugby", "Maroc", "Jer lions", "Druk Yul", "Redirected", "The Grisons", "Black and blue", "Milli", "Milli komanda", "Natio", "Naziunali Siciliana"].map((n) => bare(n)))
/** Pen names that are plain words or famous for something else. A writer who signed "Ida" is no reason to take every first name. */
const IKKE_PSEUDONYM = new Set(["Jack the Ripper", "Various", "OAS", "Ave", "Bottom", "Polygon", "Junior", "Baby", "Ten", "Bob", "Etna", "Hamlet", "Sirius", "Ego", "TEM", "Thyra", "Sandy", "Bang", "Job", "Fish", "Trim", "Just", "Forest", "Rubicon", "Nihon", "Pseudo", "Pan", "Adams", "Taylor", "Burke", "Cage", "Collins", "Alfa", "Zeta", "Kaput", "Blondi", "Demos", "Vicar", "Sto", "Tablo", "Carita", "Cava", "Dro", "Meer", "Queen of Pop", "Richardson", "Fitzgerald", "Fleury"].map((n) => bare(n)))
const NYE_BYER = ["sor-korea", "new-zealand", "belgia", "sentral-asia", "norrland", "catalonia-valencia"]
/** The Baltic and its bays, for the towns on it. */
const OSTERSJOEN = ["Q545", "Q122574", "Q14686", "Q13234218", "Q1649939", "Q174731"]

/** Only what is in Africa: the countries are too many to ask for with a common type. */
const iAfrika = (ting) => Object.fromEntries(Object.entries(ting).filter(([, v]) => har(v, AFRIKA)))

// October to December 2027. ------------------------------------------------------------------------------------------
const TYSKSPRAAKLIG = ["Q183", "Q40", "Q39", "Q43287", "Q41304", "Q7318", "Q16957", "Q713750", "Q28513", "Q131964", "Q27306", "Q12548"]
const TYSKLAND = ["Q183", "Q43287", "Q41304", "Q7318", "Q16957", "Q713750", "Q27306", "Q12548"]
const LATIN = ["Q96", "Q414", "Q155", "Q298", "Q739", "Q717", "Q419", "Q736", "Q750", "Q733", "Q77", "Q774", "Q783", "Q792", "Q811", "Q800", "Q804", "Q241", "Q786", "Q1183"]
const LATIN_HVA = /mexic|argentin|brazil|chile|colombia|venezuel|peru|ecuador|bolivia|paragua|urugua|guatemal|hondur|salvador|nicaragua|costa ric|panama|cuba|dominican|puerto|latin|meksikan|argentinsk|brasil|chilensk|kuban/i
const fraTysk = /german|austrian|swiss|tysk|østerr|sveits|prussian|bohemian|jewish|liechtenst|luxemb/i
const NORSK_FORSKER = /forsk|professor|oppfinn|invent|scien|physic|fysik|chem|kjemi|mathem|matemat|geolog|biolog|botan|zoolog|meteorolog|astronom|engineer|ingeniør|lege\b|physician|medic|historian|historiker|archaeolog|arkeolog|econom|økonom|psycholog|psykolog|linguist|språk|filolog|anthropolog|antropolog|sosiolog|sociolog|philosoph|filosof|oceanograph|hav|explorer|polar|programm|comput|etnolog|academic|akademi|pharmac|farmasø|neuro|geophys|statistic|statistik/i
/** As `medHva` for people of some countries, one occupation at a time and the well known first: all at once is too much to ask. */
const landOgYrke = (kilde, land, yrker, { min, fra }) => deltHva(kilde, yrker, (q) => `?x wdt:P106 wd:${q} . ?x wikibase:sitelinks ?s0 . FILTER(?s0 >= ${fra}) ?x wdt:P27 ?l . FILTER(?l IN (${land.map((x) => `wd:${x}`).join(", ")}))`, fra, { min })
/** The top-ten lists of a decade. */
const hitliste = (fra) => async () => {
  const sider = Array.from({ length: 10 }, (_, i) => fra + i).flatMap((aar) => [`List of Billboard Hot 100 top-ten singles in ${aar}`, `List of UK top-ten singles in ${aar}`])
  return wikidata(await deSom(await lenker(sider), "?x wdt:P31 ?t . FILTER(?t IN (wd:Q5, wd:Q215380, wd:Q5741069, wd:Q9212979, wd:Q281643, wd:Q2088357, wd:Q216337, wd:Q641066, wd:Q56816954, wd:Q109940))"))
}
/** Bands and artists tagged with a genre, with all their genres for `iSjanger`. */
const medSjanger = (kilde, g, min) => ({ [kilde]: () => wikidata(sjanger(...g), { min, fra: 2, merker: "(wdt:P17|wdt:P495|wdt:P27)" }), [`${kilde}-sjangrer`]: (raa) => sjangrene(raa[kilde]) })
const enKat = (kategorier, under = 0) => () => kategori(kategorier, under, "en")
const noKat = (kategorier, under = 0) => () => kategori(kategorier, under)
/** What Wikidata says is a thing of another kind than a place, a make or a band in a category: people, lists, films, albums. */
const annet = (ting) => deSom(Object.keys(ting), "?x wdt:P31 ?t . FILTER(?t IN (wd:Q5, wd:Q13406463, wd:Q4167836, wd:Q11424, wd:Q482994, wd:Q571, wd:Q7725634, wd:Q134556, wd:Q7366, wd:Q15632617, wd:Q95074, wd:Q35120, wd:Q4167410, wd:Q5398426, wd:Q1656682, wd:Q27020041))")
const landselver = (ting) => Object.fromEntries(Object.entries(ting).filter(([, v]) => v.s >= (v.no ? 3 : har(v, ["Q159"]) ? 6 : 5)))
function medLaks(ssb, ting) {
  const { index, label } = ssb.dimension.Elver.category
  const [bruk, , , aar] = [ssb.size[0], ssb.size[1], ssb.size[2], ssb.size[3]]
  const n = ssb.size[1]
  const elver = Object.entries(index).filter(([k, i]) => k.length > 3 && !/i alt|[Aa]ndre|øvrige/.test(label[k]) && Array.from({ length: bruk * aar }, (_, j) => ssb.value[(Math.floor(j / aar) * n + i) * aar + (j % aar)] ?? 0).some((x) => x > 0)).flatMap(([k]) => label[k].split(/[(),/]| og /).map((x) => x.replace(/^\s*(?:i|med|m)\s+/, "").trim()).filter((x) => x.length > 2 && /^\p{Lu}/u.test(x)))
  const laks = new Set(elver.map(bare))
  const ut = { ...ting }
  for (const v of Object.values(ut)) if (v.t.includes(NORGE)) {
    const navn = [v.no, ...Object.values(v.l)].filter(Boolean).map(bare)
    if (navn.some((x) => laks.has(x))) { v.t = [...v.t, "LAKS"]; for (const x of navn) laks.delete(x) }
  }
  for (const n of elver) if (laks.has(bare(n))) ut[`L${n}`] = { s: 1, no: "", l: { nb: n }, a: [], e: [], t: [NORGE, "LAKS"] }
  return ut
}
const SER_I_LAND = { "sor-afrika": ["Q258"], egypt: ["Q79"], "australia-nz": ["Q408", "Q664"], "sor-amerika": ["Q155", "Q414", "Q298", "Q739", "Q717", "Q419", "Q736", "Q750", "Q733", "Q77", "Q734", "Q730"], "mellom-amerika": ["Q96", "Q774", "Q783", "Q792", "Q811", "Q800", "Q804", "Q242"] }
const SER_I_BY = { praha: ["Q1085", 6], madrid: ["Q2807", 6], washington: ["Q61", 7] }
/** The places a wiki's pages for each season link to: where the races were. */
const alpinsteder = async () => {
  const aar = Array.from({ length: 60 }, (_, i) => 1967 + i)
  // The page of a season has its calendar, with a link to each place.
  const sider = aar.flatMap((a) => [`${a} FIS Alpine Ski World Cup`, `${a} Alpine Skiing World Cup`, `${a - 1}–${String(a).slice(2)} FIS Alpine Ski World Cup`])
  return wikidata(await deSom(await lenker(sider), "?x wdt:P625 ?p ; wdt:P31 ?t . ?t wdt:P279* ?o . FILTER(?o IN (wd:Q486972, wd:Q130003, wd:Q15284, wd:Q8502, wd:Q123705, wd:Q3034650, wd:Q1109069)) FILTER NOT EXISTS { ?x wdt:P31 wd:Q6256 }"), { min: 2 })
}
const uteAv = (ting, bort) => Object.fromEntries(Object.entries(ting).filter(([x, v]) => !bort.includes(x) && !/^\p{Ll}/u.test(v.no || v.l.nb || v.l.en || v.l.mul || "")))

// January and February 2028. ----------------------------------------------------------------------------------------
/** Everything with a place in these countries, that `min` Wikipedias have. */
const stedI = (land, min) => () => delt(land, (q) => `?x wdt:P17 wd:${q} ; wdt:P625 ?p .`, min, { min, merker: LAND })
/** The same between two corners ([south, west], [north, east]), of one country: islands and coasts Wikidata has no border for. */
const stedMellom = (land, ...bokser) => async () => {
  const id = new Set()
  for (const [s, v, n, o] of bokser) for (const [x] of await sparql(`SELECT DISTINCT ?x WHERE { SERVICE wikibase:box { ?x wdt:P625 ?p . bd:serviceParam wikibase:cornerSouthWest "Point(${v} ${s})"^^geo:wktLiteral ; wikibase:cornerNorthEast "Point(${o} ${n})"^^geo:wktLiteral . } ?x wdt:P17 wd:${land} ; wikibase:sitelinks ?s . FILTER(?s >= 1) }`)) id.add(x)
  return wikidata([...id], { min: 1 })
}
// A pitch called only "Neset" is no known arena, and a gallery called "Hagen" no known museum.
const ANLEGGNAVN = /stadion|hallen?$|hall |arena|banen?$|park|anlegg|plass|skisenter|alpin|bakken?$|løype|lekter|svømme|travbane|skøyte|bad$|badet$/i
const MUSEUMNAVN = /muse|tunet?$|samling|slott|vitensenter|akvari|senter|gruve|verft|fyr$|fort|festning|kunst|hytta$|borg$|heimen?$|mølle|bruk$|gården$/i
const HYTTENAVN = /(?:fjell|turist|høgfjell|høyfjell).*(?:stue|stova|stove|hytte|hytta|stua|heim|hotell?|seter|gård|gard)$|fjellstu|turisthyt|seter$|skistu[ae]$/i
const NYE_STEDER = { "kypros-malta": stedI(["Q229", "Q233", "Q23681"], 2), emiratene: stedI(["Q878"], 3), marokko: stedI(["Q1028"], 4), algarve: stedMellom("Q45", [36.95, -9.01, 37.45, -7.39]), mallorca: stedMellom("Q29", [39.1, 2.3, 39.97, 3.5]), kanari: stedMellom("Q29", [27.72, -15.85, 28.19, -15.34], [27.99, -16.93, 28.6, -16.1]) }
const NYE_BYSYN = { "san-francisco": ["Q62", 3, "wdt:P131"], istanbul: ["Q406", 4, "wdt:P131/wdt:P131?/wdt:P131?"], venezia: ["Q641", 3, "wdt:P131/wdt:P131?"], wien: ["Q1741", 4, "wdt:P131/wdt:P131?"] }
/** Languages, battles, treaties, teams, roads, works, wars, ships, series, events, companies: in a country with a place, but no place. */
const IKKE_STED = ["Q34770", "Q198", "Q180684", "Q131569", "Q3839081", "Q34442", "Q11446", "Q15275719", "Q5398426", "Q4438121", "Q5503", "Q695850", "Q134447", "Q61883", "Q2061186", "Q744913", "Q1656682", "Q476028", "Q783794", "Q3918", "Q13406463", "Q327333", "Q12973014", "Q41298", "Q1194951"]
const NEDERLANDSK = ["Q55", "Q31", "Q29999", "Q170072", "Q6581823", "Q157109", "Q15864"]
/** Seas, regions, border lines, events and offices: they have a place in the country, but nobody goes there. */
const INTET_STED = /^slaget|battle|siege|beleiring|air base|shipwreck|\d{4}|language|airlines? flight|university$|universitetet|covid|pandemi|^middelhav|mediterranean|midtøsten|middle east|^sør-europa|^nord-afrika|southern europe|north africa|^den arabiske|arab world|arabian peninsula|fertile crescent|vendekrets|parallel north|parallell|lengdegrad|breddegrad|meridian|bispedøm|diocese|patriark|patriarchate|vicariate|taifa|disappearance|saken$|geografi|^geography|persian gulf|hormuz|gulf of oman|great green wall|alpid|caliphate|kalifat|protectorate|beheading|border fence|flight \d/i
/** What each of these is, in English: a mosque and a church are both temples to Wikidata. */
const slagNavn = (...kilder) => async (raa) => {
  const ut = {}
  for (const [x, n] of await forHver(kilder.flatMap((k) => Object.keys(raa[k])), "?x ?n", '?x wdt:P31 ?t . ?t rdfs:label ?n FILTER(LANG(?n) = "en")')) (ut[x] ??= []).push(n)
  return ut
}
const RUINSLAG = /archaeolog|ancient|ruin|polis|city-state|abandoned|ghost|necropolis|lost city|castrum|roman|\btell\b|pyramid|hillfort|temple|destroyed|maya|former settlement|former city|human settlement/i
const IKKE_RUIN = /independent city|palace|castle|cathedral|university|museum|county seat|big city|million|metropol|capital city|painting|sculpture|bridge|region of chile|hanseatic|legislative|district of turkey|province|municipality of turkey|prefecture|lake|show cave/i
const BIBLIOTEKNAVN = /bibliot|librar|kütüphan|kirjasto|bunko|reading room|visdommens|house of (?:wisdom|knowledge)|clementinum|radcliffe camera|n[āa]land[āa]|matenadaran|nationalbibl|studiehall|tianyi|landsbókasavn|oodi$/i
/** New sources for the files that hold several groups: what each file fetches, and its new groups. */
const NYE = {
  verdenssted: {
    raa: {
      ...Object.fromEntries(Object.entries(NYE_STEDER).map(([id, f]) => [`sted-${id}`, f])),
      ...Object.fromEntries(Object.entries(NYE_BYSYN).map(([id, [q, min, vei]]) => [`severdighet-${id}`, () => iByen(q, min, vei)])),
      "severdighet-russland": () => iLandet("Q159", 7),
      "by-severdighet-6": (raa) => deSom([...Object.keys(NYE_BYSYN), "russland"].flatMap((id) => Object.keys(raa[`severdighet-${id}`])), "?x wdt:P31 ?t . ?t wdt:P279* ?o . FILTER(?o IN (wd:Q515, wd:Q15284, wd:Q928830, wd:Q55488, wd:Q22808403, wd:Q14562709, wd:Q2175765))"),
      "sted-ikke-6": (raa) => deSom([...new Set(Object.keys(NYE_STEDER).flatMap((id) => Object.keys(raa[`sted-${id}`])))], `?x wdt:P31 ?t . ?t wdt:P279* ?o . FILTER(?o IN (${IKKE_STED.map((q) => `wd:${q}`).join(", ")}))`),
      bibliotek: slagAv(["Q7075"], 4, { fra: 1 }),
      "bibliotek-kategori": enKat(["National libraries", "Defunct libraries"], 1),
      observatorium: slagAv(["Q1254933", "Q62832", "Q184356", "Q35273"], 3, { fra: 1 }),
      dyrepark: slagAv(["Q43501", "Q2281788", "Q642682"], 2, { fra: 1 }),
      nasjonalpark: slagAv(["Q46169"], 4, { fra: 1 }),
      // One question for each kind of building: they are too many for one.
      tempel: async () => {
        const ut = {}
        const slag = new Set()
        for (const k of ["Q44539", "Q32815", "Q842402", "Q5393308", "Q845945", "Q855747", "Q867143", "Q1370598", "Q199451", "Q1509716", "Q1068842"]) for (const [q] of [[k], ...(await sparql(`SELECT DISTINCT ?k WHERE { ?k wdt:P279 wd:${k} }`))])
            slag.add(q)
        for (let i = 0, alle = [...slag]; i < alle.length; i += 4) Object.assign(ut, await wikidata(`VALUES ?k { ${alle.slice(i, i + 4).map((q) => `wd:${q}`).join(" ")} } ?x wdt:P31 ?k .`, { min: 5, fra: 5, merker: LAND }))
        return ut
      },
      ruinby: () => delt(["Q839954", "Q15661340", "Q109607", "Q2065736", "Q148837", "Q350895", "Q1266818", "Q57733494"], (q) => `?x wdt:P31 wd:${q} .`, 3, { min: 8, merker: LAND }),
      "ruinby-kategori": enKat(["Ruined cities", "Ancient cities", "Former populated places in Turkey", "Roman towns and cities in Turkey", "Ancient Greek archaeological sites in Turkey", "Maya sites in Mexico", "Maya sites in Guatemala", "Ruined castles in Scotland", "Roman sites in Tunisia", "Roman sites in Algeria"], 0),
      "fjell-britisk": () => delt(["Q145", "Q27"], (q) => `VALUES ?k { wd:Q8502 wd:Q54050 wd:Q46831 wd:Q1061151 } ?x wdt:P31 ?k ; wdt:P17 wd:${q} .`, 2, { min: 3, merker: LAND }),
      "fjell-britisk-kategori": enKat(["Munros", "Hewitts of Wales", "Hewitts of England", "Mountains and hills of Snowdonia", "Fells in the Lake District", "Hewitts of Ireland", "Mountains and hills of Eryri", "Corbetts"], 0),
      rakett: () => wikidata("{ ?x wdt:P31/wdt:P279* wd:Q194188 } UNION { ?x wdt:P31 wd:Q1353183 }", { min: 2, fra: 1, merker: LAND }),
      "rakett-kategori": enKat(["Spaceports", "Rocket launch sites", "Rocket launch sites in Russia", "Rocket launch sites in the United States"], 0),
      "norsk-museum": () => KILDER.museum.raa["norsk-museum"](),
      "fengsel-kategori": noKat(["Fengsler i Norge"], 0),
      "fengsel-type": () => wikidata("?x wdt:P17 wd:Q20 ; wdt:P31/wdt:P279* wd:Q40357 ."),
      "leir-kategori": noKat(["Norske militærleirer"], 1),
      "leir-type": () => delt(["Q245016", "Q695850", "Q2772772", "Q18691599", "Q1324633"], NORSK_TYPE, 0, { merker: undefined }),
      "hytte-kategori": noKat(["Turisthytter i Norge", "Turisthytter"], 2),
      "hytte-type": () => delt(["Q182676", "Q5455566"], NORSK_TYPE, 0, { merker: undefined }),
      "anlegg-kategori": noKat(["Idrettshaller i Norge", "Fotballstadioner i Norge", "Skianlegg i Norge", "Idrettsanlegg i Norge"], 2),
      "anlegg-type": () => delt(["Q483110", "Q1076486", "Q1282870", "Q7551384", "Q1109069", "Q130003", "Q12019965", "Q1829628"], NORSK_TYPE, 0, { merker: undefined }),
      "slag-6": slagNavn("tempel", "ruinby", "ruinby-kategori", "observatorium"),
      "nye-annet": (raa) => annet(Object.assign({}, ...["ruinby-kategori", "fjell-britisk-kategori", "rakett-kategori", "fengsel-kategori", "leir-kategori", "hytte-kategori", "anlegg-kategori", "bibliotek-kategori"].map((k) => raa[k]))),
    },
    lag: (r) => {
      const av = (kilde, norsk, ellers, ikke) => (ikke ? utenNavn(kjent(r[kilde], norsk, ellers), ikke) : kjent(r[kilde], norsk, ellers))
      const kat = (kilde, norsk, ellers) => uteAv(kjent(r[kilde], norsk, ellers), r["nye-annet"])
      const sted = (id, norsk, ellers) => utenNavn(uteAv(kjent(r[`sted-${id}`], norsk, ellers), r["sted-ikke-6"]), INTET_STED)
      const syn = (id, norsk, ellers) => uteAv(av(`severdighet-${id}`, norsk, ellers, IKKE_SEVERDIGHET), r["by-severdighet-6"])
      const utland = (ting) => Object.fromEntries(Object.entries(ting).filter(([, v]) => !v.t.includes(NORGE)))
      const erSlag = (ting, ja, nei) => Object.fromEntries(Object.entries(ting).filter(([x]) => r["slag-6"][x]?.some((n) => ja.test(n)) && !r["slag-6"][x].some((n) => nei?.test(n))))
      return {
        "kypros-malta": sted("kypros-malta", 1, 2),
        emiratene: sted("emiratene", 1, 3),
        marokko: sted("marokko", 1, 5),
        algarve: sted("algarve", 1, 1),
        mallorca: sted("mallorca", 1, 1),
        kanari: sted("kanari", 1, 1),
        "severdighet-russland": syn("russland", 2, 10),
        "severdighet-san-francisco": syn("san-francisco", 1, 3),
        "severdighet-istanbul": syn("istanbul", 1, 5),
        "severdighet-venezia": syn("venezia", 1, 3),
        "severdighet-wien": syn("wien", 1, 5),
        bibliotek: utenNavn(uteAv(medNavn({ ...av("bibliotek", 1, 5), ...kat("bibliotek-kategori", 1, 2) }, BIBLIOTEKNAVN), []), /librar(?:y of|ies) (?:science|classif)|codex|codices|collection of|digital|wiki|github|pirate|burning|z-library|clip art|biodiversity|virtual|latin library|open library|online/i),
        observatorium: erSlag(av("observatorium", 1, 3, /space telescope|romteleskop|satellit/i), /observator|telescope|interferomet|planetari|array/i, /space|satellite|orbit|probe|mission|\bacademy|skyscraper|tower/i),
        dyrepark: av("dyrepark", 1, 2),
        nasjonalpark: utland(av("nasjonalpark", 1, 4)),
        tempel: erSlag(av("tempel", 1, 6, /\bchurch\b|kirke|basili[ck]a|sacr[eé]-c|batalha|our lady|meryemana/i), /mosque|temple|shrine|pagoda|\bwat\b|vihara|gurdwara|stupa|ziggurat|jinja|mandir|jingu|taisha|masjid/i),
        ruinby: { ...erSlag(utland(av("ruinby", 2, 10)), RUINSLAG, IKKE_RUIN), ...erSlag(utland(kat("ruinby-kategori", 1, 5)), /./, IKKE_RUIN) },
        "fjell-britisk": { ...av("fjell-britisk", 1, 3), ...kat("fjell-britisk-kategori", 1, 1) },
        rakett: uteAv({ ...av("rakett", 1, 2, /coupole|perlecques|mimoyecques|gorodomlya/i), ...kat("rakett-kategori", 1, 1) }, []),
        "norsk-museum": samlet(r["norsk-museum"], medNavn(kartverket("museumGalleriBibliotek", "A", 1), MUSEUMNAVN)),
        "norsk-fengsel": samlet(utenNavn({ ...kat("fengsel-kategori", 1, 1), ...r["fengsel-type"] }, /rådhus|stalag|skolehjem/i), kartverket("fengsel", "A", 1)),
        "norsk-leir": samlet(utenNavn({ ...kat("leir-kategori", 1, 1), ...r["leir-type"] }, /muse|operasjon|operation|krigsfange|prison|festung|festningsverk|tårnet|skole|høgskole|academy|flysamling|warfare cent/i), utenNavn(kartverket("militærtByggAnlegg", "A", 1), /^(?:barakker|mestersvig|orlogshavna)$/i)),
        "norsk-hytte": samlet(utenNavn({ ...kat("hytte-kategori", 1, 1), ...r["hytte-type"] }, /fyr$|lighthouse|stasjon$|fj[äe]lls?tation|vandrerhjem|haukenesfjellet|fjellstuer$/i), kartverket("turisthytte", "A", 1), ...["hotell", "pensjonat", "serveringssted", "fritidsbolig"].map((t) => medNavn(kartverket(t, "A", 1), HYTTENAVN))),
        "norsk-anlegg": samlet(utenNavn({ ...kat("anlegg-kategori", 1, 1), ...r["anlegg-type"] }, /skole|convention|moen$|^ustaoset|højskole|academy/i), medNavn(samlet(kartverket("idrettsanlegg", "A", 1), kartverket("idrettshall", "A", 1), kartverket("alpinanlegg", "A", 1)), ANLEGGNAVN)),
      }
    },
  },
  idrettsutover: {
    raa: {
      manutd: () => wikidata("?x p:P54/ps:P54 wd:Q18656 .", { min: 2, merker: BORGER }),
      "manutd-kvinner": enKat(["Manchester United W.F.C. players"]),
      "norsk-skiskytter": () => wikidata(fraLand("Q20") + medYrke("Q16029547")),
      "norsk-skiskytter-kategori": noKat(["Norske skiskyttere"], 1),
      "norsk-syklist": () => wikidata(fraLand("Q20") + medYrke("Q2309784", "Q15117395", "Q15117415", "Q19799599", "Q15306067")),
      "norsk-syklist-kategori": noKat(["Norske syklister"], 1),
      dart: () => wikidata("{ ?x wdt:P106 wd:Q18574233 } UNION { ?x wdt:P641 wd:Q105507 ; wdt:P31 wd:Q5 }", { min: 1, merker: BORGER }),
      snooker: () => wikidata("{ ?x wdt:P106 wd:Q17165321 } UNION { ?x wdt:P641 wd:Q45403 ; wdt:P31 wd:Q5 }", { min: 1, merker: BORGER }),
      "svensk-idrett": () => wikidata(`${fraLand("Q34")} ?x wdt:P641 ?i .`, { min: 6, fra: 1 }),
      "svensk-yrke": () => wikidata(`${fraLand("Q34")} ?x wdt:P106/wdt:P279* wd:Q2066131 .`, { min: 6, fra: 1 }),
      "finsk-idrett": () => wikidata(`${fraLand("Q33")} ?x wdt:P641 ?i .`, { min: 5, fra: 1 }),
      "finsk-yrke": () => wikidata(`${fraLand("Q33")} ?x wdt:P106/wdt:P279* wd:Q2066131 .`, { min: 5, fra: 1 }),
    },
    lag: (r) => ({
      manutd: { ...kjent(r.manutd, 1, 3), ...r["manutd-kvinner"] },
      "norsk-skiskytter": { ...r["norsk-skiskytter"], ...r["norsk-skiskytter-kategori"] },
      "norsk-syklist": { ...r["norsk-syklist"], ...r["norsk-syklist-kategori"] },
      dart: r.dart,
      snooker: r.snooker,
      svensk: { ...kjent(r["svensk-idrett"], 1, 9), ...kjent(r["svensk-yrke"], 1, 9) },
      finsk: { ...kjent(r["finsk-idrett"], 1, 5), ...kjent(r["finsk-yrke"], 1, 5) },
    }),
  },
  artist: {
    raa: {
      ...landOgYrke("fransk-artist", ["Q142"], MUSIKER, { min: 7, fra: 1 }),
      "fransk-band": () => wikidata(bandFra("Q142"), { min: 3 }),
      ...landOgYrke("finsk-artist", ["Q33"], MUSIKER, { min: 3, fra: 1 }),
      "finsk-band": () => wikidata(bandFra("Q33"), { min: 2 }),
      ...landOgYrke("islandsk-artist", ["Q189"], MUSIKER, { min: 1, fra: 1 }),
      "islandsk-band": () => wikidata(bandFra("Q189"), { min: 1 }),
      ...landOgYrke("australsk-artist", ["Q408"], MUSIKER, { min: 5, fra: 1 }),
      "australsk-band": () => wikidata(bandFra("Q408"), { min: 3 }),
      ...landOgYrke("spansk-artist", ["Q29"], MUSIKER, { min: 6, fra: 1 }),
      "spansk-band": () => wikidata(bandFra("Q29"), { min: 3 }),
      ...landOgYrke("afrikansk-artist", AFRIKA, MUSIKER, { min: 4, fra: 1 }),
      "afrikansk-band": () => delt(AFRIKA, (q) => `{ ?x wdt:P495 wd:${q} } UNION { ?x wdt:P17 wd:${q} } ?x wdt:P31 ?t . FILTER(?t IN (wd:Q215380, wd:Q5741069, wd:Q2088357, wd:Q9212979, wd:Q216337, wd:Q641066, wd:Q56816954, wd:Q281643))`, 1, { min: 2 }),
      ...medSjanger("blues", ["Q9759", "Q640097", "Q1071873", "Q1127539", "Q193355", "Q649823"], 4),
      "blues-kategori": enKat(["Blues musicians", "American blues singers", "American blues guitarists", "Chicago blues musicians", "Delta blues musicians", "Country blues musicians", "Electric blues musicians", "British blues musicians", "British blues rock musicians", "American blues pianists", "American blues harmonica players", "Blues musical groups", "British blues musical groups", "American blues musical groups", "Blues rock groups", "Blues rock musicians", "American blues rock musicians"]),
      "blues-norsk": noKat(["Norske bluesmusikere", "Bluesmusikere"], 1),
      kpop: () => wikidata("{ ?x wdt:P136 wd:Q213665 } UNION { ?x wdt:P106 wd:Q521987 }", { min: 3, fra: 1 }),
      "kpop-band": () => wikidata(bandFra("Q884"), { min: 2 }),
      "kpop-kategori": enKat(["K-pop music groups", "K-pop singers", "South Korean boy bands", "South Korean girl groups"]),
      duo: () => wikidata("?x wdt:P31 wd:Q9212979 .", { min: 4, fra: 1, merker: "(wdt:P17|wdt:P495)" }),
      "duo-kategori": enKat(["Electronic music duos", "Musical duos", "Rock music duos", "Country music duos", "Sibling musical duos", "American musical duos", "English musical duos", "Swedish musical duos", "French musical duos", "German musical duos", "Norwegian musical duos", "Folk music duos", "Female musical duos", "Pop music duos", "Male musical duos", "Male–female musical duos"]),
      // How many Wikipedias first, then the name: the other way takes too long.
      ettnavn: async () => {
        const id = new Set()
        for (const q of ["Q177220", "Q488205", "Q2252262", "Q130857", "Q183945", "Q639669", "Q753110", "Q55960555"])
          for (const [x] of await sparql(`SELECT DISTINCT ?x WHERE { hint:Query hint:optimizer "None" . ?x wdt:P106 wd:${q} . ?x wikibase:sitelinks ?s . FILTER(?s >= 6) ?x rdfs:label ?n . FILTER(LANG(?n) = "en" && !CONTAINS(?n, " ")) }`)) id.add(x)
        return wikidata([...id], { min: 6, merker: BORGER })
      },
      "ettnavn-hva": (raa) => beskrivelser(raa.ettnavn),
      "norsk-rock": () => wikidata(`${bandFra("Q20")} ?x wdt:P136/wdt:P279* wd:Q11399 .`),
      "norsk-rock-kategori": noKat(["Norske rockegrupper"], 2),
      "nye-annet-artist": (raa) => annet(Object.assign({}, ...["blues-kategori", "blues-norsk", "kpop-kategori", "duo-kategori", "norsk-rock-kategori"].map((k) => raa[k]))).then((id) => deSom(id, "?x wdt:P31 ?t . FILTER(?t != wd:Q5)")),
      "nye-menneske": (raa) => deSom([...new Set(["norsk-rock", "norsk-rock-kategori", "duo", "duo-kategori"].flatMap((k) => Object.keys(raa[k])))], "?x wdt:P31 wd:Q5 ."),
    },
    lag: (r) => {
      const pop = (kilde, norsk, ellers) => Object.fromEntries(Object.entries(beskrevet(kjent(r[kilde], norsk, ellers), r[`${kilde}-hva`], SANG)).filter(([x]) => { const h = r[`${kilde}-hva`][x] ?? ""; return !KLASSISK.test(h) || POP.test(h) }))
      const kat = (kilde, norsk, ellers) => uteAv(kjent(r[kilde], norsk, ellers), r["nye-annet-artist"])
      return {
        fransk: { ...pop("fransk-artist", 2, 10), ...kjent(r["fransk-band"], 1, 4) },
        finsk: { ...pop("finsk-artist", 1, 4), ...kjent(r["finsk-band"], 1, 2) },
        islandsk: { ...pop("islandsk-artist", 1, 1), ...kjent(r["islandsk-band"], 1, 1) },
        australsk: { ...pop("australsk-artist", 1, 7), ...kjent(r["australsk-band"], 1, 4) },
        spansk: { ...pop("spansk-artist", 1, 8), ...kjent(r["spansk-band"], 1, 4) },
        afrikansk: { ...pop("afrikansk-artist", 1, 5), ...kjent(r["afrikansk-band"], 1, 2) },
        blues: { ...kjent(iSjanger(r.blues, r["blues-sjangrer"], /blues(?![- ]?rock)/i, {}, 0.34), 1, 7), ...Object.fromEntries(Object.entries(kat("blues-kategori", 1, 2)).filter(([x, v]) => !r["blues-sjangrer"][x]?.length || v.s < 30)), ...kat("blues-norsk", 1, 1) },
        kpop: { ...kjent(r.kpop, 1, 3), ...kat("kpop-kategori", 1, 2), ...kjent(r["kpop-band"], 1, 3) },
        duo: uteAv({ ...kjent(r.duo, 1, 5), ...kat("duo-kategori", 1, 3) }, r["nye-menneske"]),
        ettnavn: Object.fromEntries(Object.entries(beskrevet(kjent(r.ettnavn, 2, 10), r["ettnavn-hva"], SANG)).filter(([, v]) => ![v.no, v.l.nb, v.l.en].some((n) => n && /\s/.test(n.replace(/\s*\(.*\)/, ""))))),
        "norsk-rock": uteAv({ ...r["norsk-rock"], ...kat("norsk-rock-kategori", 1, 1) }, r["nye-menneske"]),
      }
    },
  },
  musiker: {
    raa: {
      ...medHva("bassist", yrke("Q584301", "Q12360214"), { min: 7, fra: 1 }),
      ...medHva("russisk-komponist", fraLand("Q159", "Q34266", "Q15180") + medYrke("Q36834"), { min: 5, fra: 1 }),
      ...medHva("musikal", "?w wdt:P31/wdt:P279* wd:Q2743 . { ?w wdt:P86 ?x } UNION { ?w wdt:P676 ?x } ?x wdt:P31 wd:Q5 .", { min: 2, fra: 1 }),
      ...medHva("bass-instrument", "VALUES ?i { wd:Q46185 wd:Q80019 } ?x wdt:P1303 ?i ; wdt:P31 wd:Q5 .", { min: 4, fra: 1 }),
      "bassist-kategori": enKat(["American jazz double-bassists", "American male double-bassists", "Jazz double-bassists", "American rock bass guitarists", "British jazz double-bassists", "British rock bass guitarists", "English rock bass guitarists", "Norwegian jazz upright-bassists", "Norwegian bass guitarists", "Swedish jazz double-bassists", "Jamaican reggae musicians"]),
      "bassist-kategori-hva": (raa) => beskrivelser(raa["bassist-kategori"]),
      "musikal-kategori": enKat(["Musical theatre composers", "Musical theatre lyricists", "British musical theatre composers", "British musical theatre lyricists", "American musical theatre composers", "American musical theatre lyricists"], 1),
      "musikal-norsk": noKat(["Musikalkomponister"], 1),
    },
    lag: (r) => ({
      bassist: { ...beskrevet(kjent(r["bass-instrument"], 1, 7), r["bass-instrument-hva"], /bass/i), ...beskrevet(kjent(r["bassist-kategori"], 1, 5), r["bassist-kategori-hva"], /bass|^(?!.*(?:drum|keyboard|pian|sing|guitar|act(?:or|ress))).*musici/i), ...beskrevet(kjent(r.bassist, 2, 10), r["bassist-hva"], /bass|^(?!.*(?:drum|tromm|keyboard|pian|act(?:or|ress)|skuespill|guitar|gitar)).*(?:musici|musik)/i) },
      "russisk-komponist": beskrevet(kjent(r["russisk-komponist"], 1, 6), r["russisk-komponist-hva"], /russ|soviet|sovjet/i),
      musikal: { ...kjent(r.musikal, 1, 4), ...kjent(r["musikal-kategori"], 1, 2), ...r["musikal-norsk"] },
    }),
  },
  kunstner: {
    raa: {
      ...landOgYrke("nordisk-kunstner", ["Q34", "Q35", "Q756617", "Q33", "Q189"], KUNSTNER, { min: 3, fra: 1 }),
      impresjonist: () => wikidata("VALUES ?b { wd:Q40415 wd:Q166713 wd:Q38024 } ?x wdt:P135 ?b ; wdt:P31 wd:Q5 .", { min: 3, fra: 1, merker: BORGER }),
      "impresjonist-kategori": enKat(["Impressionist painters", "French Impressionist painters", "American Impressionist painters", "Canadian Impressionist painters", "Post-impressionist painters", "French Post-impressionist painters"]),
      ...landOgYrke("nederlandsk-maler", NEDERLANDSK, ["Q1028181", "Q3391743", "Q11569986", "Q1925963"], { min: 8, fra: 2 }),
      "nederlandsk-kategori": enKat(["Early Netherlandish painters", "Flemish Baroque painters", "Flemish Renaissance painters", "Dutch Golden Age painters", "Belgian painters", "20th-century Dutch painters", "20th-century Belgian painters", "19th-century Dutch painters"]),
    },
    lag: (r) => ({
      nordisk: beskrevet(beskrevet(kjent(r["nordisk-kunstner"], 1, 3), r["nordisk-kunstner-hva"], PENSEL), r["nordisk-kunstner-hva"], /swed|dan(?:ish|sk)|finn|finsk|iceland|island|svensk/i),
      impresjonist: { ...kjent(r.impresjonist, 1, 4), ...kjent(r["impresjonist-kategori"], 1, 4) },
      nederlandsk: { ...beskrevet(beskrevet(kjent(r["nederlandsk-maler"], 1, 12), r["nederlandsk-maler-hva"], FAGLIG.maler), r["nederlandsk-maler-hva"], /dutch|flem|belg|netherland|nederland|flamsk|holland/i), ...kjent(r["nederlandsk-kategori"], 1, 9) },
    }),
  },
  forfatter: {
    raa: {
      ...landOgYrke("dansk-forfatter", ["Q35", "Q756617"], FORFATTER, { min: 2, fra: 1 }),
      ...landOgYrke("iberisk-forfatter", ["Q29", "Q45", "Q45670", ...LATIN], FORFATTER, { min: 9, fra: 2 }),
      ...deltHva("dramatiker", ["Q214917"], (q) => `?x wdt:P106 wd:${q} .`, 3, { min: 12 }),
      antikk: () => levde("P570", "", "0530", 3, { min: 5 }, `VALUES ?o { ${[...FORFATTER, "Q201788", "Q4964182", "Q1234713", "Q901402", "Q12859263", "Q11499147", "Q82955", "Q1238570", "Q333634"].map((q) => `wd:${q}`).join(" ")} } ?x wdt:P106 ?o .`),
      "antikk-hva": (raa) => beskrivelser(raa.antikk),
    },
    lag: (r) => {
      const av = (kilde, norsk, ellers) => beskrevet(kjent(r[kilde], norsk, ellers), r[`${kilde}-hva`], SKRIVER)
      return {
        dansk: beskrevet(av("dansk-forfatter", 1, 2), r["dansk-forfatter-hva"], /dan(?:ish|sk)|greenland|faroe|grønland|færøy/i),
        iberisk: beskrevet(av("iberisk-forfatter", 1, 12), r["iberisk-forfatter-hva"], new RegExp(`spani|spansk|catal|katal|basque|baskisk|galic|portug|castil|${LATIN_HVA.source}`, "i")),
        dramatiker: beskrevet(kjent(r.dramatiker, 2, 15), r["dramatiker-hva"], /play|dramat|theat|teater|writer|author|forfatter/i),
        antikk: beskrevet(beskrevet(kjent(r.antikk, 1, 7), r["antikk-hva"], /writer|author|poet|playwright|dramat|historian|philosoph|orator|rhetor|satir|epigram|comic|comed|traged|geograph|lyric|forfatter|dikter|historiker|filosof|taler|biograph|novelist|grammarian|physician|theolog|bishop|church father/i), r["antikk-hva"], /greek|roman|latin|gresk|romersk|athen|hellen|sparta|alexandri|syracus|byzant|rome\b|macedon|thebes|samos|miletus|ephes|cyren|sicil|presocratic|stoic|cynic|epicur|neoplaton/i),
      }
    },
  },
  person: {
    raa: {
      motstand: () => wikidata(`{ ${fraLand("Q20")} ?x wdt:P106 wd:Q1397808 } UNION { ${fraLand("Q20")} ?x wdt:P463 wd:Q2419495 } UNION { ?x wdt:P463 wd:Q1631061 }`),
      "motstand-kategori": noKat(["Norske motstandsfolk under andre verdenskrig", "Medlemmer av Kompani Linge", "Milorg", "Osvald-gruppen"], 1),
      ...medHva("roma", `VALUES ?l { wd:Q1747689 wd:Q17167 wd:Q2277 wd:Q201038 } ?x wdt:P27 ?l ; wdt:P31 wd:Q5 .`, { min: 6, fra: 2 }),
      ...medHva("spillskaper", yrke("Q18882335", "Q58287519", "Q3630699", "Q2702296", "Q3476620"), { min: 3, fra: 1 }),
      "spillskaper-kategori": enKat(["Video game designers", "Video game directors", "Video game producers", "Japanese video game designers", "American video game designers", "Norwegian video game designers", "Video game programmers", "Video game writers", "Board game designers"]),
    },
    lag: (r) => ({
      motstand: utenNavn({ ...r.motstand, ...r["motstand-kategori"] }, /milorg|gruppen|gjengen|kompani|\bcompany\b|hjemmestyrk|sabotasj|operasjon|aksjon|museum|ulykken|affær|distrikt|bjørn west|\bsaken\b|avisa?\b|\bfilm\b/i),
      roma: Object.fromEntries(Object.entries(beskrevet(kjent(r.roma, 1, 9), r["roma-hva"], /^(?!.*(?:rom(?:an|ersk|erske) (?:emperor|keiser|usurper)|emperor of|byzantine emperor)(?!.*(?:wife|mother|daughter|sister|son\b|consort|hustru|kone|mor\b|datter|bror|brother))).*(?:rom[ae]|latin|italy|consul|konsul|senator|gladiator)/i)).filter(([x]) => !(x in r.keiser))),
      spillskaper: { ...beskrevet(kjent(r.spillskaper, 1, 4), r["spillskaper-hva"], /game|spill|programm|design/i), ...kjent(r["spillskaper-kategori"], 1, 2) },
    }),
  },
  selskap: {
    raa: {
      ...Object.fromEntries(Object.entries(SELSKAP_FRA_NYE).map(([id, [land, min]]) => [`selskap-${id}`, () => delt(land.flatMap((l) => FIRMATYPE.map((q) => [q, l])), ([q, l]) => `{ ?x wdt:P31 wd:${q} . ?x wdt:P17 wd:${l} } UNION { ?x wdt:P31 wd:${q} . ?x wdt:P495 wd:${l} }`, 1, { min, merker: LAND })])),
      "firma-hva-6": (raa) => beskrivelser(Object.assign({}, ...Object.keys(SELSKAP_FRA_NYE).map((id) => raa[`selskap-${id}`]))),
      "firma-annet-6": (raa) => deSom([...new Set(Object.keys(SELSKAP_FRA_NYE).flatMap((id) => Object.keys(raa[`selskap-${id}`])))], `?x wdt:P31 ?t . ?t wdt:P279* ?o . FILTER(?o IN (${IKKE_FIRMASLAG.map((q) => `wd:${q}`).join(", ")}))`),
      kamera: enKat(["Photography companies of Japan", "Photography companies of Germany", "Lens manufacturers", "Photography equipment manufacturers", "Photography companies"], 1),
      "kamera-type": () => wikidata("VALUES ?v { wd:Q15328 wd:Q62927 wd:Q196353 wd:Q1210061 } { ?x wdt:P1056 ?v } UNION { ?x wdt:P452 ?v } ?x wdt:P31 ?k .", { min: 1 }),
      sportsutstyr: enKat(["Sporting goods manufacturers", "Sporting goods brands", "Sportswear brands", "Swimwear manufacturers", "Ski equipment manufacturers", "Snowboarding companies", "Golf equipment manufacturers", "Outdoor clothing brands", "Fishing equipment manufacturers", "Climbing and mountaineering equipment companies", "Cricket equipment manufacturers", "Tennis equipment manufacturers", "Skateboarding companies", "Surfwear brands", "Athletic shoe brands", "Rugby league equipment", "Sporting goods manufacturers of the United States", "Sporting goods manufacturers of Germany", "Sporting goods manufacturers by country"], 1),
      esport: () => wikidata("?x wdt:P31 wd:Q61974339 .", { min: 1, merker: LAND }),
      "esport-kategori": enKat(["Esports teams", "Esports teams by country", "Defunct and inactive esports teams"], 1),
      "nye-annet-merke": (raa) => deSom([...new Set(["kamera", "sportsutstyr", "esport-kategori"].flatMap((k) => Object.keys(raa[k])))], "?x wdt:P31 ?t . FILTER(?t IN (wd:Q5, wd:Q13406463, wd:Q4167836, wd:Q11424, wd:Q571, wd:Q7725634, wd:Q15632617, wd:Q5398426, wd:Q1656682, wd:Q20741022, wd:Q8074, wd:Q7889, wd:Q3957, wd:Q486972, wd:Q500834, wd:Q27020041, wd:Q349, wd:Q31629, wd:Q2990963, wd:Q29048322))"),
    },
    lag: (r) => {
      const kat = (k) => uteAv(utenNavn(kjent(r[k], 1, 1), /^(?:list of|liste over)|\bindustry\b|\bhistory of\b|championship|league$/i), r["nye-annet-merke"])
      const annetFirma = new Set(r["firma-annet-6"])
      const fra = (id, min) => Object.fromEntries(Object.entries(utenNavn(kjent(r[`selskap-${id}`], 1, min), IKKE_MERKE)).filter(([x, v]) => { const h = r["firma-hva-6"][x]; return !annetFirma.has(x) && !/^\p{Ll}/u.test(v.no || v.l.nb || v.l.en || v.l.mul || "") && (!h || (!IKKE_FIRMAHVA.test(h) && (FRA_LANDET[id].test(h) || !ANDRE_LAND.test(h)))) }))
      return { fransk: fra("fransk", 4), "kina-korea": fra("kina-korea", 4), kamera: { ...kat("kamera"), ...kjent(r["kamera-type"], 1, 1) }, sportsutstyr: kat("sportsutstyr"), esport: { ...r.esport, ...kat("esport-kategori") } }
    },
  },
  mytologi: {
    raa: {
      vann: enKat(["Sea and river gods", "Sea and river goddesses", "Water gods", "Water goddesses", "Water deities", "Sea goddesses", "River goddesses", "Oceanids", "Nereids"], 0),
      japan: enKat(["Japanese gods", "Japanese goddesses", "Shinto kami", "Yōkai", "Japanese legendary creatures", "Japanese ghosts", "Characters in Japanese mythology"], 1),
      "japan-type": () => wikidata("VALUES ?k { wd:Q524158 wd:Q11663 wd:Q210262 } ?x wdt:P31 ?k .", { min: 1 }),
      engel: enKat(["Angels", "Archangels", "Individual angels", "Angels in Christianity", "Angels in Islam", "Demons", "Demons in Judaism", "Demons in Christianity", "Demons in Islam", "Demons in Hinduism", "Goetic demons"], 1),
      "engel-type": () => wikidata("VALUES ?k { wd:Q235113 wd:Q177413 wd:Q178342 } ?x wdt:P31 ?k .", { min: 1 }),
      nordost: enKat(["Slavic gods", "Slavic goddesses", "Slavic deities", "Slavic legendary creatures", "Slavic folklore characters", "Russian folklore characters", "Bogatyrs", "Finnish gods", "Finnish goddesses", "Finnish deities", "Characters in the Kalevala", "Finnish legendary creatures", "Lithuanian gods", "Lithuanian goddesses", "Latvian gods", "Latvian goddesses", "Baltic gods", "Baltic goddesses", "Baltic legendary creatures", "Prussian gods", "Estonian gods", "Estonian legendary creatures"], 1),
      urfolk: enKat(["Native American tribes", "Native American tribes by state", "First Nations", "First Nations in British Columbia", "First Nations in Ontario", "Indigenous peoples of North America"], 1),
      "urfolk-type": () => wikidata("VALUES ?l { wd:Q30 wd:Q16 } VALUES ?k { wd:Q41710 wd:Q103817 wd:Q392316 wd:Q7840353 wd:Q2472587 } ?x wdt:P31 ?k ; wdt:P17 ?l .", { min: 2, fra: 1 }),
      "nye-hva-myte": (raa) => beskrivelser({ ...raa.japan, ...raa.engel, ...raa.nordost, ...raa.vann, ...raa.urfolk, ...raa["urfolk-type"] }),
      "nye-annet-myte": (raa) => deSom([...new Set(["vann", "japan", "engel", "nordost", "urfolk"].flatMap((k) => Object.keys(raa[k])))], "?x wdt:P31 ?t . FILTER(?t IN (wd:Q5, wd:Q13406463, wd:Q11424, wd:Q571, wd:Q7725634, wd:Q134556, wd:Q9134, wd:Q9174, wd:Q132241, wd:Q838948, wd:Q3305213, wd:Q7889, wd:Q5398426, wd:Q47461344, wd:Q8261, wd:Q3624078, wd:Q34770, wd:Q41176, wd:Q16970, wd:Q845945))"),
    },
    lag: (r) => {
      const av = (k, ellers, re) => { const t = utenNavn(uteAv(kjent(r[k], 1, ellers), r["nye-annet-myte"]), /mytholog|mytologi|religion|^list|folklore|deit(?:y|ies)$|\bculture|\bcult\b|festival|temple|demonolog|angelolog|hierarch/i); return re ? beskrevet(t, r["nye-hva-myte"], re) : t }
      return {
        vann: av("vann", 2),
        japan: { ...av("japan", 1, /^(?!.*(?:film|manga|anime|novel|series|game|politician|temple|shrine\b.*in )).*/i), ...r["japan-type"] },
        engel: { ...av("engel", 1, /^(?!.*(?:film|novel|series|game|album|band\b|painting|book)).*/i), ...r["engel-type"] },
        nordost: av("nordost", 1, /^(?!.*(?:film|novel|series|game|album|band\b|opera|painting)).*/i),
        urfolk: { ...av("urfolk", 2, /people|tribe|nation|band|folk|stamme|indian|confeder|ethnic|group/i), ...beskrevet(kjent(r["urfolk-type"], 1, 3), r["nye-hva-myte"], /native|indigenous|tribe|first nation|indian|urfolk|indianer|algonqu|iroquo|sioux|inuit|people of|folk/i) },
      }
    },
  },
}

const KILDER = {
  by: {
    raa: {
      "by-id": () => byId((id) => !NYE_BYER.includes(id) && !BYER_HOST.includes(id)),
      by: (raa) => byer(raa["by-id"]),
      "by-id-2": () => byId((id) => NYE_BYER.includes(id)),
      "by-2": (raa) => byer(raa["by-id-2"]),
      "by-id-3": () => byId((id) => BYER_HOST.includes(id)),
      "by-3": (raa) => byer(raa["by-id-3"]),
      "by-rhinen": async () => wikidata(await deSom([...new Set([...Object.keys(await kategori(["Populated places on the Rhine", "Cities and towns on the Rhine"], 1, "en")), ...(await sparql("SELECT DISTINCT ?x WHERE { ?x wdt:P206 wd:Q584 ; wdt:P31/wdt:P279* wd:Q486972 . }")).flat()])], "?x wdt:P31/wdt:P279* wd:Q486972 ."), { min: 4 }),
      "by-middelhavet": async () => wikidata(await deSom([...new Set([...Object.keys(await kategori(["Mediterranean port cities and towns", "Port cities and towns of the Mediterranean Sea", "Populated coastal places in Greece", "Populated coastal places in Spain", "Port cities and towns of the Adriatic Sea", "Port cities and towns of the Tyrrhenian Sea", "Port cities and towns of the Ionian Sea"], 1, "en")), ...(await sparql("SELECT DISTINCT ?x WHERE { VALUES ?h { wd:Q4918 wd:Q13924 wd:Q38882 wd:Q37495 wd:Q34575 wd:Q41489 wd:Q155971 wd:Q216791 } ?x wdt:P206 ?h ; wdt:P31/wdt:P279* wd:Q486972 . }")).flat()])], "?x wdt:P31/wdt:P279* wd:Q486972 ."), { min: 8 }),
      // Capitals of what is no more, and of what has another now.
      "by-hovedstad": async () => {
        const naa = new Set((await sparql("SELECT DISTINCT ?x WHERE { ?l wdt:P31 wd:Q3624078 ; wdt:P36 ?x . FILTER NOT EXISTS { ?l wdt:P576 ?d } }")).flat())
        const foer = [...(await sparql("SELECT DISTINCT ?x WHERE { ?l wdt:P31 ?t ; p:P36/ps:P36 ?x ; wikibase:sitelinks ?n . FILTER(?n >= 45) VALUES ?t { wd:Q3024240 wd:Q3624078 wd:Q6256 wd:Q417175 wd:Q48349 wd:Q1520223 } }"))].flat()
        return wikidata(await deSom([...new Set(foer)].filter((x) => !naa.has(x)), "?x wdt:P31/wdt:P279* wd:Q486972 ."), { min: 8 })
      },
      "by-ostersjoen": async () => {
        const id = [...new Set([...Object.keys(await kategori(["Port cities and towns of the Baltic Sea"], 1, "en")), ...(await sparql(`SELECT DISTINCT ?x WHERE { VALUES ?h { ${OSTERSJOEN.map((q) => `wd:${q}`).join(" ")} } ?x wdt:P206 ?h ; wdt:P31/wdt:P279* wd:Q486972 . }`)).flat()])]
        return wikidata(await deSom(id, "?x wdt:P31/wdt:P279* wd:Q486972 ."), { min: 4 })
      },
    },
    lag: (r) => {
      for (const [merke, kilde] of [["ostersjoen", "by-ostersjoen"], ["rhinen", "by-rhinen"], ["middelhavet", "by-middelhavet"], ["hovedstad", "by-hovedstad"]]) for (const v of Object.values(r[kilde])) v.t = [merke]
      return rader(utenNavn(samlet(medFolketall({ ...r.by, ...r["by-2"], ...r["by-3"] }), r["by-ostersjoen"], r["by-rhinen"], r["by-middelhavet"], r["by-hovedstad"]), IKKE_BY), { krav: (v) => v.t })
    },
  },
  oy: { raa: { oy: () => wikidata(type("Q23442"), { min: 9, fra: 3, merker: "(wdt:P17|wdt:P206)", punkt: true }), "oy-sverige": () => wikidata("?x wdt:P31 wd:Q23442 ; wdt:P17 wd:Q34 .", { min: 3, merker: "(wdt:P17|wdt:P206)", punkt: true }), "oy-5": () => delt(["Q159", "Q223", "Q20", "Q189", "Q16", "Q30", ...INDISKE, "Q924", "Q668", "Q252", "Q408", "Q836", "Q805", "Q114", "Q1029"], (q) => `?x wdt:P17 wd:${q} ; wdt:P31/wdt:P279* wd:Q23442 .`, 2, { min: 3, merker: "(wdt:P17|wdt:P206)", punkt: true }), "oy-6": () => delt(["Q183", "Q55"], (q) => `?x wdt:P17 wd:${q} ; wdt:P31/wdt:P279* wd:Q23442 .`, 1, { min: 2, merker: "(wdt:P17|wdt:P206)", punkt: true }), "oy-land": () => wikidata(`${ILand(...Object.values(OYLAND).flat())} ?x wdt:P31/wdt:P279* wd:Q23442 .`, { min: 5, merker: "(wdt:P17|wdt:P206)", punkt: true }) }, lag: (r) => rader(utenNavn(samlet(kjent(r.oy, 3, 9), r["oy-sverige"], r["oy-land"], kjent(r["oy-6"], 1, 2), Object.fromEntries(Object.entries(r["oy-5"]).filter(([, v]) => oymerker(v).some((m) => m === "indiske" || m === "polar"))), nordligeOyer()), IKKE_OY), { krav: oymerker }) },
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
  "norsk-sted": { raa: { ...Object.fromEntries(Object.values(VEGER).flat().map((nr) => [`veg-${nr}`, () => vegpunkter(nr)])), mjosa: strandlinje("Mjøsa") }, lag: norskeSteder },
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
  innsjo: { raa: { innsjo: () => wikidata("?x wdt:P31/wdt:P279* wd:Q23397 ; wikibase:sitelinks ?sl . FILTER(?sl >= 6)", { merker: LAND }), "innsjo-sverige": () => delt(["Q34"], (q) => `?x wdt:P17 wd:${q} ; wdt:P31/wdt:P279* wd:Q23397 .`, 3, { min: 3, merker: LAND }), "innsjo-sverige-stor": () => kategoriDirekte(["Insjöar i Sverige om minst 10 kvadratkilometer", "Insjöar i Sverige om minst fem kvadratkilometer", "Insjöar i Sverige om minst två kvadratkilometer"], "sv") }, lag: (r) => rader(samlet(Object.fromEntries(Object.entries(r.innsjo).filter(([, v]) => v.t.includes(NORGE) || v.s >= (v.no ? 7 : v.t.length && !har(v, EUROPA) ? 9 : 20))), kjent(r["innsjo-sverige"], 1, 3), Object.fromEntries(Object.entries(r["innsjo-sverige-stor"]).map(([x, v]) => [x, { ...v, t: [...v.t, "Q34"] }]))), { krav: (v) => [v.t.includes("Q34") && "sverige", !v.t.includes(NORGE) && "utland", har(v, EUROPA) && "europa", (har(v, AFRIKA) || har(v, ASIA)) && "afrika-asia", har(v, ["Q30", "Q16", "Q96"]) && "nord-amerika"].filter(Boolean) }) },
  elv: {
    raa: { elv: () => wikidata(type("Q4022"), { min: 12, merker: LAND }), "elv-5": () => delt(["Q145", "Q27", "Q183", "Q159"], (q) => `?x wdt:P17 wd:${q} ; wdt:P31/wdt:P279* wd:Q4022 .`, 2, { min: 4, merker: LAND }), "elv-6": () => delt(["Q38", "Q29", "Q45", "Q142"], (q) => `?x wdt:P17 wd:${q} ; wdt:P31/wdt:P279* wd:Q4022 .`, 2, { min: 3, merker: LAND }), lakseelv: async () => {
      const spor = async (query) => JSON.parse(await hentTekst("https://data.ssb.no/api/v0/no/table/08991", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, response: { format: "json-stat2" } }) }))
      return spor([{ code: "Fangst2", selection: { filter: "item", values: ["A", "G"] } }, { code: "Elver", selection: { filter: "all", values: ["*"] } }, { code: "ContentsCode", selection: { filter: "item", values: ["Laks"] } }, { code: "Tid", selection: { filter: "all", values: ["*"] } }])
    }, "elv-sverige": () => wikidata("?x wdt:P17 wd:Q34 ; wdt:P31/wdt:P279* wd:Q4022 .", { min: 2, merker: LAND }) },
    // Rivers with salmon caught since 1993 (Statistics Norway), "Enningdalselva (Berbyelva)" by both names. A tag only where Norway has the river.
    lag: (r) =>
      rader(medLaks(r.lakseelv, samlet(Object.fromEntries(Object.entries(r.elv).filter(([, v]) => v.t.includes(NORGE) || v.s >= (v.no ? 10 : 22))), r["elv-sverige"], landselver(r["elv-5"]), landselver(r["elv-6"]), kartverket("elv", "J", 1))), {
        krav: (v) => [har(v, AMERIKA) && "amerika", v.t.length && !har(v, EUROPA) && "utenfor-europa", v.t.includes(NORGE) && "norge", v.t.includes("Q34") && "sverige", har(v, ASIA) && !har(v, EUROPA) && "asia", har(v, AFRIKA) && "afrika", har(v, ["Q145", "Q27"]) && "britisk", v.t.includes("Q183") && "tysk", har(v, ["Q38", "Q29", "Q45"]) && "sor-europa", v.t.includes("Q142") && "frankrike", v.t.includes("Q159") && "russisk", v.t.includes("LAKS") && "laks"].filter(Boolean),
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
      ...NYE.artist.raa,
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
      ...landOgYrke("dansk-artist", ["Q35", "Q756617"], MUSIKER, { min: 3, fra: 1 }),
      "dansk-band": () => wikidata(bandFra("Q35"), { min: 2 }),
      ...landOgYrke("tysk-artist", ["Q183"], MUSIKER, { min: 8, fra: 2 }),
      "tysk-band": () => wikidata(bandFra("Q183"), { min: 5 }),
      ...landOgYrke("irsk-artist", ["Q27", "Q26"], MUSIKER, { min: 5, fra: 1 }),
      "irsk-band": () => wikidata(bandFra("Q27"), { min: 3 }),
      "nordirsk-band": enKat(["Musical groups from Northern Ireland", "Musical groups from Belfast", "Rock music groups from Northern Ireland"], 1),
      "amerikansk-band": () => delt(["Q215380", "Q5741069", "Q2088357", "Q9212979", "Q216337", "Q641066", "Q56816954", "Q281643"], (q) => `?x wdt:P31 wd:${q} . { ?x wdt:P495 wd:Q30 } UNION { ?x wdt:P17 wd:Q30 }`, 3, { min: 8 }),
      ...medSjanger("soul", ["Q131272", "Q45981", "Q850412", "Q268253", "Q164444"], 8),
      ...medSjanger("synth", ["Q1298934", "Q187760", "Q598929"], 6),
      ...medSjanger("reggae", ["Q9794", "Q54365", "Q573484", "Q474027", "Q209498"], 5),
      ...medSjanger("britpop", ["Q189045"], 3),
      ...medSjanger("punk", ["Q3071", "Q10922", "Q487914", "Q598929"], 6),
      "britpop-kategori": enKat(["Britpop groups"]),
      "punk-kategori": enKat(["English punk rock groups", "American punk rock groups", "Norwegian punk rock groups", "Swedish punk rock groups", "Pop punk groups", "Hardcore punk groups", "German punk rock groups", "Australian punk rock groups", "Street punk groups", "Oi! groups", "First wave of punk", "Anarcho-punk groups"], 1),
      "punk-norsk": noKat(["Norske punkband"], 1),
      "synth-kategori": enKat(["British synth-pop new wave groups", "English new wave musical groups", "American new wave musical groups", "British new wave musical groups", "New wave groups", "English synth-pop groups", "American synth-pop groups", "Synth-pop groups", "Synthpop groups", "Synth-pop new wave groups", "Synth-pop new wave musicians", "British synth-pop groups", "Norwegian synth-pop groups", "Swedish synth-pop groups", "German synth-pop groups"], 1),
      "reggae-kategori": enKat(["Jamaican reggae musical groups", "British reggae musical groups", "Jamaican reggae musicians", "Jamaican reggae singers", "Jamaican dancehall musicians", "Ska musical groups", "Jamaican ska groups", "Second-wave ska groups", "Third-wave ska groups", "2 Tone Records artists", "Roots Reggae musicians", "Reggae musical groups"], 1),
      motown: () => wikidata("VALUES ?p { wd:Q43327 wd:Q1779834 wd:Q3114965 } ?x wdt:P264 ?p .", { min: 3, fra: 1 }),
      "motown-kategori": enKat(["Motown artists"], 1),
      hit70: hitliste(1970),
      "hit70-hva": (raa) => beskrivelser(raa.hit70),
      hit80: hitliste(1980),
      "hit80-hva": (raa) => beskrivelser(raa.hit80),
      hit90: hitliste(1990),
      "hit90-hva": (raa) => beskrivelser(raa.hit90),
      "liverpool-band": enKat(["Musical groups from Liverpool", "Musical groups from Manchester", "Musicians from Liverpool", "Musicians from Manchester", "Singers from Liverpool", "Singers from Manchester", "English pop singers from Liverpool", "Musical groups from Salford", "Rappers from Manchester", "Musical groups from Greater Manchester", "Musical groups from Merseyside"], 1),
      ...medHva("liverpool-artist", "VALUES ?b { wd:Q24826 wd:Q18125 wd:Q48370 } VALUES ?o { wd:Q177220 wd:Q488205 wd:Q639669 wd:Q753110 wd:Q855091 wd:Q2252262 wd:Q386854 wd:Q130857 } ?x wdt:P19 ?b ; wdt:P106 ?o .", { min: 4 }),
      ...landOgYrke("latin-artist", LATIN, ["Q177220", "Q488205", "Q639669", "Q753110", "Q2252262", "Q855091"], { min: 9, fra: 2 }),
      "latin-band": () => delt(LATIN, (q) => `{ ?x wdt:P495 wd:${q} } UNION { ?x wdt:P17 wd:${q} } ?x wdt:P31 ?t . FILTER(?t IN (wd:Q215380, wd:Q5741069, wd:Q2088357, wd:Q9212979, wd:Q216337, wd:Q641066, wd:Q56816954, wd:Q281643))`, 3, { min: 5 }),
      "norsk-rap": noKat(["Norske rappere", "Norske hiphopgrupper", "Norske hip-hopgrupper", "Norske hiphopmusikere"], 1),
      "norsk-rap-en": enKat(["Norwegian rappers", "Norwegian hip hop groups"], 1),
      "norsk-rap-yrke": () => wikidata(`{ ${fraLand("Q20")} ?x wdt:P106 wd:Q2252262 } UNION { ?x wdt:P495 wd:Q20 ; wdt:P136 wd:Q11401 } `),
      samisk: noKat(["Samiske musikere", "Samiske sangere", "Samiske musikkgrupper", "Samisk musikk", "Samiske band", "Samiske artister", "Joikere"], 1),
      "samisk-folk": () => wikidata(`?x wdt:P172 wd:Q48199 . ${medYrke("Q177220", "Q488205", "Q639669", "Q753110", "Q36834", "Q2252262")}`),
      "samisk-en": enKat(["Sámi musicians", "Sámi musical groups", "Norwegian Sámi musicians", "Swedish Sámi musicians", "Finnish Sámi musicians", "Sámi music"], 1),
      "samisk-hva": (raa) => beskrivelser({ ...raa.samisk, ...raa["samisk-en"] }),
      // The questions that ask for a band do not take one person.
      "band-menneske": (raa) => deSom([...new Set(["britpop", "synth", "punk", "amerikansk-band", "britpop-kategori", "synth-kategori", "punk-kategori", "punk-norsk"].flatMap((k) => Object.keys(raa[k])))], "?x wdt:P31 wd:Q5 ."),
      "artist-annet": (raa) => annet(Object.assign({}, ...["nordirsk-band", "britpop-kategori", "punk-kategori", "punk-norsk", "synth-kategori", "reggae-kategori", "motown-kategori", "liverpool-band"].map((k) => raa[k]))).then((id) => deSom(id, "?x wdt:P31 ?t . FILTER(?t != wd:Q5)")),
      bandmedlem: () => wikidata(`{ ?x wdt:P463 ?b } UNION { ?b wdt:P527 ?x } { ?b wdt:P495 wd:Q20 } UNION { ?b wdt:P17 wd:Q20 } ?b wdt:P31/wdt:P279* wd:Q215380 . ?x wdt:P31 wd:Q5 .`),
    },
    lag: (r) => {
      const artist = (kilde, norsk, ellers) => beskrevet(kjent(r[kilde], norsk, ellers), r[`${kilde}-hva`], SANG)
      // A composer or conductor of classical music is not what a question about artists and bands is after.
      const popartist = (kilde, norsk, ellers) => Object.fromEntries(Object.entries(artist(kilde, norsk, ellers)).filter(([x]) => { const h = r[`${kilde}-hva`][x] ?? ""; return !KLASSISK.test(h) || POP.test(h) }))
      const metal = kjent(r.metal, 1, 9)
      const kat = (kilde, norsk, ellers) => uteAv(kjent(r[kilde], norsk, ellers), r["artist-annet"])
      // What the genres have judged, and the best known with other genres (Pearl Jam among the punk groups), the category does not bring back.
      const sjangerkat = (g, ellers) => Object.fromEntries(Object.entries(kat(`${g}-kategori`, 1, ellers)).filter(([x, v]) => !r[`${g}-sjangrer`][x]?.length && v.s < 30))
      return rader(
        merket({ ...NYE.artist.lag(r),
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
          dansk: { ...popartist("dansk-artist", 1, 4), ...kjent(r["dansk-band"], 1, 2) },
          tysk: { ...popartist("tysk-artist", 2, 10), ...kjent(r["tysk-band"], 1, 7) },
          irsk: { ...popartist("irsk-artist", 1, 6), ...kjent(r["irsk-band"], 1, 3), ...kat("nordirsk-band", 1, 3) },
          usaband: uteAv(kjent(r["amerikansk-band"], 2, 9), r["band-menneske"]),
          soul: kjent(iSjanger(r.soul, r["soul-sjangrer"], /soul|r&b|rhythm and blues|funk|motown|new jack|doo-wop|gospel/i, {}, 0.45), 2, 10),
          britpop: uteAv({ ...kjent(r.britpop, 1, 3), ...kat("britpop-kategori", 1, 1) }, r["band-menneske"]),
          synth: uteAv({ ...kjent(iSjanger(r.synth, r["synth-sjangrer"], /synth-?pop|new wave|new romantic|dark ?wave|cold ?wave/i, {}, 0.3), 2, 9), ...sjangerkat("synth", 4) }, r["band-menneske"]),
          reggae: { ...kjent(iSjanger(r.reggae, r["reggae-sjangrer"], /reggae|\bska\b|dancehall|rocksteady|\bdub\b|2 tone|ragga|roots|lovers rock|calypso/i, {}, 0.3), 1, 6), ...kat("reggae-kategori", 1, 2) },
          punk: uteAv({ ...kjent(iSjanger(r.punk, r["punk-sjangrer"], /(?<!post-|post |dance-|synth-?|cyber|steam)punk|oi!|hardcore|riot grrrl|emo\b|screamo|garage rock/i, {}, 0.34), 1, 8), ...sjangerkat("punk", 3), ...r["punk-norsk"], ...kjent(Object.fromEntries(Object.entries(r.punk).filter(([x]) => (r["punk-sjangrer"][x] ?? []).some((g) => /^(?:punk rock|hardcore punk|pop-?\s?punk)$/i.test(g)))), 1, 8) }, r["band-menneske"]),
          motown: { ...kjent(r.motown, 1, 3), ...kat("motown-kategori", 1, 2) },
          ...Object.fromEntries(["hit70", "hit80", "hit90"].map((h) => [h, beskrevet(Object.fromEntries(Object.entries(r[h]).filter(([, v]) => v.s >= 3)), r[`${h}-hva`], SANG)])),
          nordvest: { ...kat("liverpool-band", 1, 3), ...artist("liverpool-artist", 1, 5) },
          latin: { ...popartist("latin-artist", 2, 12), ...kjent(r["latin-band"], 1, 7) },
          "norsk-rap": { ...r["norsk-rap"], ...r["norsk-rap-en"], ...r["norsk-rap-yrke"] },
          samisk: { ...beskrevet({ ...r.samisk, ...r["samisk-en"] }, r["samisk-hva"], SANG), ...r["samisk-folk"] },
        }),
        { ...merkede, andre: ["nb", "nn", "mul", "en"] },
      )
    },
  },
  musiker: {
    raa: {
      ...NYE.musiker.raa,
      ...medHva("trommeslager", yrke("Q386854"), { min: 6, fra: 2 }),
      ...medHva("pianist", yrke("Q486748", "Q61996187", "Q61947380"), { min: 14, fra: 4 }),
      cellist: () => wikidata(yrke("Q13219637"), { min: 5, merker: BORGER }),
      ...medHva("produsent", yrke("Q183945"), { min: 10, fra: 3 }),
      "norsk-komponist": () => wikidata(fraLand("Q20") + medYrke("Q36834")),
      ...medHva("norsk-klassisk", fraLand("Q20") + medYrke("Q2865819", "Q158852", "Q486748", "Q1259917", "Q13219637", "Q765778", "Q61996187", "Q30903", "Q27914", "Q639669")),
      "norsk-klassisk-kategori": () => kategori(["Norske operasangere", "Norske dirigenter", "Norske klassiske pianister", "Norske fiolinister", "Norske cellister", "Norske organister", "Norske bratsjister", "Norske fløytister"], 1),
      visesanger: () => kategori(["Norske visesangere"], 1),
      ...medHva("dirigent", yrke("Q158852"), { min: 10, fra: 3 }),
      ...medHva("operasanger", yrke("Q2865819"), { min: 8, fra: 2 }),
      ...medHva("gitarist", yrke("Q855091"), { min: 14, fra: 3 }),
      ...medHva("saksofonist", yrke("Q12800682"), { min: 6, fra: 2 }),
      ...medHva("fiolinist", yrke("Q1259917", "Q3560496"), { min: 8, fra: 2 }),
      barokk: () => levde("P569", "1560", "1721", 3, { min: 6 }, "?x wdt:P106 wd:Q36834 ."),
    },
    lag: (r) =>
      folk(
        merket({ ...NYE.musiker.lag(r),
          trommeslager: beskrevet(kjent(r.trommeslager, 2, 8), r["trommeslager-hva"], /drum|percuss|tromm|musici|musik/i),
          pianist: beskrevet(kjent(r.pianist, 4, 18), r["pianist-hva"], /pian|compos|komponi|keyboard|musici|musik|jazz|organ/i),
          cellist: kjent(r.cellist, 1, 5),
          produsent: beskrevet(kjent(r.produsent, 4, 14), r["produsent-hva"], LYD),
          "norsk-komponist": r["norsk-komponist"],
          "norsk-klassisk": { ...beskrevet(r["norsk-klassisk"], r["norsk-klassisk-hva"], /classical|klassisk|opera|conductor|dirigent|violin|fiolin|cell|organ|sopran|soprano|tenor|baryton|baritone|mezzo|konsertpianist|concert pianist|kammermus|flaut|fløyt|bratsj|viola|klarinett|obo|trompet/i), ...r["norsk-klassisk-kategori"] },
          visesanger: r.visesanger,
          dirigent: beskrevet(kjent(r.dirigent, 3, 13), r["dirigent-hva"], /conduct|dirigent|kapellm|maestro/i),
          operasanger: beskrevet(kjent(r.operasanger, 2, 10), r["operasanger-hva"], /opera|sopran|tenor|barit|baryt|mezzo|\bbass\b|contralto|sing|sang|castrat|vocal/i),
          gitarist: beskrevet(kjent(r.gitarist, 5, 18), r["gitarist-hva"], /guitar|gitar|^(?!.*(?:drum|tromm|bass|keyboard|pian|act(?:or|ress)|skuespill|singer|sanger|songwriter|låtskriv)).*(?:musici|musik)/i),
          saksofonist: beskrevet(kjent(r.saksofonist, 1, 7), r["saksofonist-hva"], /sax|saks|^(?!.*(?:sing|sang|pian|trump|drum|tromm|clarinet|klarinett|guitar|gitar)).*jazz/i),
          fiolinist: beskrevet(kjent(r.fiolinist, 2, 10), r["fiolinist-hva"], /violin|fiolin|fiddl|felespill|spelemann|hardanger/i),
          barokk: kjent(r.barokk, 1, 7),
        }),
        merkede,
      ),
  },
  kunstner: {
    raa: {
      ...NYE.kunstner.raa,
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
      ...medHva("amerikansk-kunstner", fraLand("Q30") + medYrke(...KUNSTNER), { min: 10, fra: 2 }),
      ...landOgYrke("tysk-kunstner", TYSKLAND, KUNSTNER, { min: 10, fra: 2 }),
      ...landOgYrke("latin-kunstner", LATIN, KUNSTNER, { min: 6, fra: 1 }),
      ...medHva("fotograf", yrke("Q33231", "Q957729"), { min: 10, fra: 2 }),
      "fotograf-kategori": () => kategori(["Norske fotografer"], 1),
      "renessanse-kategori": () => kategori(["Italian Renaissance painters", "Italian Renaissance sculptors", "Italian Renaissance architects", "Quattrocento painters", "Italian Mannerist painters", "Italian Mannerist sculptors", "Italian Mannerist architects", "Cinquecento painters", "15th-century Italian painters", "16th-century Italian painters", "15th-century Italian sculptors", "16th-century Italian sculptors", "15th-century Italian architects", "16th-century Italian architects"], 1, "en"),
      "renessanse-kategori-hva": (raa) => beskrivelser(raa["renessanse-kategori"]),
      bokillustrator: () => wikidata("VALUES ?g { wd:Q131539 wd:Q8275050 wd:Q254554 wd:Q699 } { ?b wdt:P136 ?g } UNION { ?b wdt:P31 ?g } ?b wdt:P110 ?x . ?x wdt:P31 wd:Q5 .", { min: 5, fra: 2, merker: BORGER }),
    },
    lag: (r) => {
      const av = (kilde, norsk, ellers, re) => beskrevet(kjent(r[kilde], norsk, ellers), r[`${kilde}-hva`], re)
      return folk(
        merket({ ...NYE.kunstner.lag(r),
          maler: av("maler", 6, 25, FAGLIG.maler),
          norsk: r["norsk-kunstner"],
          spansk: beskrevet(av("spansk-maler", 2, 9, FAGLIG.maler), r["spansk-maler-hva"], SPANSK_HVA),
          britisk: beskrevet(av("britisk-kunstner", 2, 12, FAGLIG.maler), r["britisk-kunstner-hva"], BRITISK_HVA),
          skulptor: av("skulptor", 3, 16, FAGLIG.skulptor),
          arkitekt: av("arkitekt", 4, 16, FAGLIG.arkitekt),
          mote: { ...av("motedesigner", 1, 6, FAGLIG.mote), ...kjent(r.motehus, 1, 6) },
          amerikansk: beskrevet(av("amerikansk-kunstner", 2, 13, FAGLIG.maler), r["amerikansk-kunstner-hva"], /americ|amerik|\bU\.?S\.?\b/i),
          tysk: beskrevet(av("tysk-kunstner", 2, 14, FAGLIG.maler), r["tysk-kunstner-hva"], /german|tysk/i),
          latin: beskrevet(av("latin-kunstner", 1, 7, FAGLIG.maler), r["latin-kunstner-hva"], LATIN_HVA),
          fotograf: { ...av("fotograf", 2, 13, /photo|foto/i), ...r["fotograf-kategori"] },
          renessanse: beskrevet(kjent(r["renessanse-kategori"], 1, 6), r["renessanse-kategori-hva"], /paint|sculpt|archit|artist|goldsmith|engrav|maler|billed|skulpt|arkitekt|kunstner|polymath|draughts/i),
          illustrator: { ...Object.fromEntries(Object.entries(av("illustrator", 1, 9, FAGLIG.illustrator)).filter(([x]) => r["illustrator-barn"].includes(x) || /child|barn|bildebok|picture book|fairy|eventyr/i.test(r["illustrator-hva"][x] ?? ""))), ...kjent(r.bokillustrator, 1, 6) },
        }),
        merkede,
      )
    },
  },
  forfatter: {
    raa: {
      ...NYE.forfatter.raa,
      ...medHva("russisk-forfatter", fraLand("Q159", "Q34266", "Q15180", "Q2184", "Q186096") + medYrke(...FORFATTER), { min: 10, fra: 3 }),
      ...medHva("amerikansk-forfatter", fraLand("Q30") + medYrke(...FORFATTER), { min: 16, fra: 4 }),
      ...medHva("italiensk-forfatter", fraLand("Q38", "Q172579", "Q148540", "Q4948", "Q170174", "Q173065", "Q153529", "Q174306", "Q154849") + medYrke(...FORFATTER), { min: 12, fra: 3 }),
      ...medHva("nordost-forfatter", fraLand("Q33", "Q189", "Q62633") + medYrke(...FORFATTER), { min: 4, fra: 1 }),
      ...landOgYrke("britisk-forfatter", [...BRITISK, "Q27"], FORFATTER, { min: 15, fra: 4 }),
      ...landOgYrke("svensk-forfatter", ["Q34"], FORFATTER, { min: 6, fra: 1 }),
      ...landOgYrke("japansk-forfatter", ["Q17", "Q188712"], FORFATTER, { min: 7, fra: 2 }),
      ...landOgYrke("tysk-forfatter", TYSKSPRAAKLIG, FORFATTER, { min: 14, fra: 3 }),
      "norsk-lyriker": () => wikidata(fraLand("Q20", "Q756617") + medYrke("Q49757")),
      "norsk-lyriker-kategori": () => kategori(["Norske lyrikere", "Norske poeter"], 1),
      ...medHva("fransk-forfatter", fraLand("Q142", "Q70972", "Q71084", "Q58326", "Q207162", "Q69808") + medYrke(...FORFATTER), { min: 14, fra: 4 }),
    },
    lag: (r) => {
      const av = (kilde, norsk, ellers, fra) => beskrevet(beskrevet(kjent(r[kilde], norsk, ellers), r[`${kilde}-hva`], SKRIVER), r[`${kilde}-hva`], fra)
      return folk(
        merket({ ...NYE.forfatter.lag(r),
          russisk: av("russisk-forfatter", 2, 13, /russi|sovjet|soviet/i),
          amerikansk: av("amerikansk-forfatter", 4, 20, /americ|amerik|\bU\.?S\.?\b/i),
          italiensk: av("italiensk-forfatter", 3, 16, /ital|florent|venetian|sicil|sardinian|roman\b|latin|neapolitan|tuscan/i),
          fransk: av("fransk-forfatter", 4, 18, /fren|frans|occitan|breton/i),
          nordost: av("nordost-forfatter", 1, 5, /finn|finsk|iceland|island/i),
          britisk: av("britisk-forfatter", 3, 18, /british|english|scottish|welsh|irish|britisk|engelsk|skotsk|walisisk|irsk|cornish/i),
          svensk: av("svensk-forfatter", 1, 8, /swed|svensk/i),
          japansk: av("japansk-forfatter", 1, 8, /japan/i),
          tysk: av("tysk-forfatter", 3, 17, fraTysk),
          "norsk-lyriker": { ...r["norsk-lyriker"], ...r["norsk-lyriker-kategori"] },
        }),
        merkede,
      )
    },
  },
  idrettsutover: {
    raa: {
      ...NYE.idrettsutover.raa,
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
      liverpool: () => wikidata("?x p:P54/ps:P54 wd:Q1130849 .", { min: 5, merker: BORGER }),
      realmadrid: () => wikidata("?x p:P54/ps:P54 wd:Q8682 .", { min: 5, merker: BORGER }),
      ...medHva("nfl", yrke("Q19204627"), { min: 7, fra: 2 }),
      fotballkvinne: () => wikidata("?x wdt:P106 wd:Q937857 ; wdt:P21 wd:Q6581072 .", { min: 7, fra: 2, merker: BORGER }),
      ...Object.fromEntries(Object.entries({ tysk: ["Q183", "Q713750", "Q16957"], argentina: ["Q414"], england: ["Q145", "Q21"], italia: ["Q38", "Q172579"] }).map(([id, land]) => [`fotball-${id}`, () => delt(land, (q) => `?x wdt:P27 wd:${q} ; wdt:P106 wd:Q937857 .`, 4, { min: 14 })])),
      "fotball-england-hva": (raa) => beskrivelser(raa["fotball-england"]),
      "fotball-tysk-hva": (raa) => beskrivelser(raa["fotball-tysk"]),
      "fotball-argentina-hva": (raa) => beskrivelser(raa["fotball-argentina"]),
      "fotball-italia-hva": (raa) => beskrivelser(raa["fotball-italia"]),
      ...medHva("mma", yrke("Q11607585"), { min: 5, fra: 2 }),
      "norsk-friidrett": () => wikidata(fraLand("Q20") + medYrke("Q11513337", "Q4009406", "Q13381753", "Q4439155", "Q13382460", "Q12803959", "Q17405793", "Q13464497", "Q13381689", "Q18510502", "Q13724897")),
      fotballdommer: () => wikidata(yrke("Q859528"), { min: 3, merker: BORGER }),
      "fotballdommer-kategori": () => kategori(["Norske fotballdommere"], 1),
      turner: () => wikidata(yrke("Q16947675", "Q13381572", "Q24037210"), { min: 5, fra: 2, merker: BORGER }),
      "turner-kategori": () => kategori(["Norske turnere"], 1),
      motorsykkel: () => wikidata(yrke("Q3014296", "Q63243629", "Q12327806"), { min: 3, merker: BORGER }),
      "motorsykkel-kategori": () => kategori(["Norwegian speedway riders", "Swedish speedway riders", "Danish speedway riders", "British speedway riders", "Polish speedway riders", "Australian speedway riders", "Individual Speedway World Champions", "Speedway World Champions", "500cc World Championship riders", "MotoGP World Championship riders", "Motocross riders", "Norwegian motorcycle racers", "Belgian motocross riders", "American motocross riders", "Norwegian motocross riders"], 0, "en"),
      "norsk-alpint": () => wikidata(fraLand("Q20") + medYrke("Q4144610")),
      "norsk-alpint-kategori": () => kategori(["Norske alpinister"], 1),
      "norsk-skoyte": () => wikidata(fraLand("Q20") + medYrke("Q10866633", "Q13219587", "Q18200514")),
      "norsk-skoyte-kategori": () => kategori(["Norske skøyteløpere", "Norske kunstløpere"], 1),
      "norsk-ishockey": () => wikidata(fraLand("Q20") + medYrke("Q11774891")),
      "norsk-ishockey-kategori": () => kategori(["Norske ishockeyspillere"], 1),
      "brett-kategori": () => kategoriDirekte(["Norske snøbrettkjørere", "Norske freestylekjørere"]),
      brett: () => wikidata(yrke("Q15709642", "Q17502714", "Q13561328", "Q18617021"), { min: 4, merker: BORGER }),
    },
    lag: (r) => {
      const uten = (ting, land) => Object.fromEntries(Object.entries(ting).filter(([, v]) => !v.t.includes(land)))
      const mann = (ting) => utenNavn(ting, /U\.?\d\d\b/)
      return folk(
        merket({ ...NYE.idrettsutover.lag(r),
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
          liverpool: kjent(r.liverpool, 1, 7),
          realmadrid: kjent(r.realmadrid, 1, 7),
          nfl: beskrevet(kjent(r.nfl, 1, 9), r["nfl-hva"], /football|quarterback|fotball|receiver|running back|linebacker|tackle|lineman|NFL/i),
          fotballkvinne: kjent(r.fotballkvinne, 1, 9),
          tysk: beskrevet(kjent(r["fotball-tysk"], 4, 17), r["fotball-tysk-hva"], /german|tysk/i),
          argentina: beskrevet(kjent(r["fotball-argentina"], 4, 18), r["fotball-argentina-hva"], /argent/i),
          england: beskrevet(kjent(r["fotball-england"], 4, 18), r["fotball-england-hva"], /^(?!.*(?:scottish|welsh|northern irish|skotsk|walisisk|nordirsk)).*(?:english|british|england|engelsk|britisk|footballer|fotball)/i),
          italia: beskrevet(kjent(r["fotball-italia"], 4, 18), r["fotball-italia-hva"], /ital/i),
          mma: beskrevet(kjent(r.mma, 1, 6), r["mma-hva"], /martial|MMA|fighter|kampsport|wrestl|kickbox|jiu|judo|UFC|bokser|boxer/i),
          "norsk-friidrett": r["norsk-friidrett"],
          dommer: { ...kjent(r.fotballdommer, 1, 4), ...r["fotballdommer-kategori"] },
          turner: { ...kjent(r.turner, 1, 6), ...r["turner-kategori"] },
          motorsykkel: { ...kjent(r.motorsykkel, 1, 4), ...kjent(r["motorsykkel-kategori"], 1, 2) },
          "norsk-alpint": { ...r["norsk-alpint"], ...r["norsk-alpint-kategori"] },
          "norsk-skoyte": { ...r["norsk-skoyte"], ...r["norsk-skoyte-kategori"] },
          "norsk-ishockey": { ...r["norsk-ishockey"], ...r["norsk-ishockey-kategori"] },
        }),
        { ...merkede, andre: ["nb", "nn", "mul", "en"] },
      )
    },
  },
  person: {
    raa: {
      ...NYE.person.raa,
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
      nobel: () => wikidata("VALUES ?p { wd:Q38104 wd:Q44585 } ?x wdt:P166 ?p ; wdt:P31 wd:Q5 .", { min: 1 }),
      ...medHva("gangster", yrke("Q46961", "Q1404030", "Q254508", "Q20650518", "Q2543769", "Q619851", "Q11242506", "Q16144978", "Q2627286", "Q10659189"), { min: 5, fra: 2 }),
      "gangster-kategori": () => kategori(["American gangsters", "Outlaws of the American Old West", "American bank robbers", "Kray twins associates", "American mobsters of Italian descent", "Depression-era gangsters", "British gangsters", "English gangsters", "Mexican drug traffickers", "Colombian drug traffickers", "Bosses of the Genovese crime family", "Bosses of the Gambino crime family", "Bosses of the Bonanno crime family", "Bosses of the Lucchese crime family", "Bosses of the Colombo crime family", "Chicago Outfit bosses", "Sicilian Mafia bosses", "Camorristi", "Public enemies", "Gunmen of the American Old West", "Yakuza members", "Bushrangers"], 0, "en"),
      ...medHva("forsteverdenskrig", "?x wdt:P607 wd:Q361 ; wdt:P31 wd:Q5 .", { min: 30, fra: 8 }),
      "forsteverdenskrig-kategori": () => kategori(["World War I spies", "World War I flying aces", "British Army generals of World War I", "French military personnel of World War I", "German Army generals of World War I", "World War I leaders", "People of World War I", "Russian military personnel of World War I", "Women in World War I", "Political leaders of World War I", "World War I poets"], 0, "en"),
      "hovding-kategori": () => kategori(["Native American leaders", "Native American people of the Indian Wars", "Apache people", "Sioux people", "Lakota leaders", "Cherokee people", "Chiefs of the Cheyenne people", "Cheyenne people", "Shawnee people", "Comanche people", "Chiefs of the Comanche", "Nez Perce people", "Blackfoot people", "Mohawk people", "Seminole people", "Principal Chiefs of the Cherokee Nation (1794–1907)", "Indigenous leaders in Canada", "Cree people", "Ojibwe people", "Iroquois people", "Seneca people", "Ute people", "Crow tribe", "Crow people", "Kiowa people", "Oglala people", "Hunkpapa people", "Dakota people", "Brulé people", "Haudenosaunee people", "Odawa people", "Shoshone people", "Navajo people", "Arapaho people", "Pawnee people", "Powhatan people", "Wampanoag people", "Lenape people", "Choctaw people", "Chickasaw people", "Creek people", "Muscogee people", "Haida people", "Native American activists", "Tribal chairpersons"], 0, "en"),
      "hovding-hva": (raa) => beskrivelser(raa["hovding-kategori"]),
      ...medHva("lege", yrke("Q39631", "Q774306", "Q186360", "Q3368718", "Q783906", "Q15924224", "Q2374149"), { min: 24, fra: 5 }),
      "norsk-lege": () => kategori(["Norske leger"], 1),
      ...medHva("antikk-hellas", "VALUES ?l { wd:Q11772 wd:Q844930 wd:Q5690 wd:Q83958 wd:Q3037 } ?x wdt:P27 ?l ; wdt:P31 wd:Q5 .", { min: 7, fra: 2 }),
      "antikk-hellas-tid": () => levde("P570", "", "0250", 6, { min: 12 }),
      "antikk-hellas-tid-hva": (raa) => beskrivelser(raa["antikk-hellas-tid"]),
      renessanse: () => levde("P569", "1370", "1575", 12, { min: 35 }),
      "renessanse-hva": (raa) => beskrivelser(raa.renessanse),
      sultan: async () => wikidata(await deSom(await lenker(["List of sultans of the Ottoman Empire", "List of caliphs", "List of monarchs of Persia", "List of Mughal emperors", "Mughal emperors", "Delhi Sultanate", "List of rulers of Egypt", "List of monarchs of Morocco", "Ayyubid dynasty", "Mamluk Sultanate", "List of sultans of Zanzibar", "List of sultans of Brunei", "Umayyad dynasty", "Abbasid Caliphate", "List of Abbasid caliphs", "Fatimid Caliphate", "Safavid Iran", "Qajar Iran", "Seljuk Empire", "Sultanate of Malacca", "List of monarchs of Oman", "List of rulers of Oman", "Pahlavi dynasty", "Sultanate of Rum", "List of caliphs of Córdoba", "Caliphate of Córdoba", "Durrani Empire", "List of heads of state of Afghanistan", "Nasrid dynasty", "Almohad Caliphate", "Timurid Empire", "Bengal Sultanate", "List of Sunni dynasties", "Yang di-Pertuan Agong", "Sultan", "Shah"]), "?x wdt:P31 wd:Q5 ."), { min: 4 }),
      "sultan-hva": (raa) => beskrivelser(raa.sultan),
      ...medHva("okonom", yrke("Q188094"), { min: 16, fra: 3 }),
      "norsk-okonom": () => kategori(["Norske økonomer", "Norske samfunnsøkonomer"], 1),
      ...medHva("teolog", yrke("Q1234713", "Q55737401", "Q3315492"), { min: 16, fra: 4 }),
      "norsk-teolog": () => kategori(["Norske teologer"], 1),
      kirkefar: () => kategori(["Church Fathers"], 1, "en"),
      "norsk-forsker": () => wikidata(fraLand("Q20") + medYrke(...VITENSKAP, "Q205375", "Q188094", "Q201788", "Q4964182", "Q14467526", "Q1622272"), { min: 2, fra: 1 }),
      "norsk-forsker-hva": (raa) => beskrivelser(raa["norsk-forsker"]),
      "norsk-forsker-kategori": () => kategori(["Norske oppfinnere", "Norske fysikere", "Norske kjemikere", "Norske matematikere", "Norske biologer", "Norske botanikere", "Norske zoologer", "Norske geologer", "Norske meteorologer", "Norske astronomer", "Norske informatikere", "Norske arkeologer"], 1),
      talkshow: () => wikidata("{ ?x wdt:P106 wd:Q18668527 } UNION { ?p wdt:P31 wd:Q622812 ; wdt:P371 ?x } UNION { ?p wdt:P136 wd:Q622812 ; wdt:P371 ?x } UNION { ?p wdt:P136 wd:Q1407245 ; wdt:P371 ?x } ?x wdt:P31 wd:Q5 .", { min: 5, merker: BORGER }),
      "talkshow-hva": (raa) => beskrivelser(raa.talkshow),
    },
    lag: (r) => {
      const av = (kilde, norsk, ellers, re) => (re ? beskrevet(kjent(r[kilde], norsk, ellers), r[`${kilde}-hva`], re) : kjent(r[kilde], norsk, ellers))
      const uten = (kilde, ting, re) => Object.fromEntries(Object.entries(ting).filter(([x]) => !re.test(r[`${kilde}-hva`][x] ?? "")))
      return folk(
        merket({ ...NYE.person.lag(r),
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
          nobel: r.nobel,
          gangster: { ...uten("gangster", av("gangster", 1, 6, /gang|mob|outlaw|robber|crim|drug|mafia|narco|lovløs|kriminell|bandit|bushranger|gunfight|gunman|thief|yakuza|camorr|cartel|highway|lawman/i), /politic|fiction/i), ...kjent(r["gangster-kategori"], 1, 3) },
          forsteverdenskrig: { ...av("forsteverdenskrig", 8, 40, /general|admiral|marshal|command|military|officer|soldier|pilot|ace|offiser|feltmarskalk|leader|president|prime minister|chancellor|emperor|king|kaiser|spy|nurse|poet|statesman|politic|monarch|tsar|minister|flyger|flyver/i), ...kjent(r["forsteverdenskrig-kategori"], 1, 6) },
          hovding: beskrevet(kjent(r["hovding-kategori"], 1, 2), r["hovding-hva"], /chief|leader|warrior|høvding|leder|medicine man|holy man|war |statesm|prophet|activist|interpreter|diplomat|sachem|negotiat|resist|scout|kriger|guide|daughter/i),
          lege: { ...av("lege", 6, 30, /physician|surgeon|doctor|medic|lege|kirurg|patholog|anatom|bacteriol|psychiatr|neurolog|immunol|virolog|nurse|cardiolog|pediatr|obstet|gynec|physiolog|ophthalm|pharmac/i), ...kjent(r["norsk-lege"], 3, 6) },
          "antikk-hellas": { ...av("antikk-hellas", 2, 10), ...uten("antikk-hellas-tid", av("antikk-hellas-tid", 5, 20, /greek|gresk|athen|sparta|macedon|makedon|hellen|syracus|cynic|stoic|philosoph/i), /roman|romer|jewish|chinese|kines|indian|persian/i) },
          renessanse: uten("renessanse", av("renessanse", 20, 45), /ottoman|osman|mughal|mogul|safavid|persia|japan|\bchin|kines|\bming\b|korea|\bindia|aztek|aztec|\binca|\binka|sultan|shah\b|sjah|samurai|daimyo|vietnam|siam|thai|ethiop|etiop|songhai|maya\b|sikh|tibet|mongol/i),
          sultan: beskrevet(kjent(r.sultan, 1, 5), r["sultan-hva"], /sultan|caliph|kalif|shah|sjah|mughal|mogul|mogol|padishah/i),
          okonom: { ...av("okonom", 3, 20, /econom|økonom|finans|financ/i), ...r["norsk-okonom"] },
          teolog: { ...uten("teolog", av("teolog", 4, 20, /theolog|teolog|church|kirke|saint|bishop|biskop|priest|prest|reform|monk|munk|pope|pave|mystic|christian|kristen|missionar|patriarch|cardinal|apostle/i), /muslim|islam|jewish|rabbi|buddh|hindu/i), ...r["norsk-teolog"], ...kjent(r.kirkefar, 1, 8) },
          "norsk-forsker": { ...beskrevet(r["norsk-forsker"], r["norsk-forsker-hva"], NORSK_FORSKER), ...r["norsk-forsker-kategori"] },
          talkshow: av("talkshow", 1, 6, /host|present|talk|televis|\bTV\b|journal|comedi|komiker|programled|broadcast|personality|anchor|radio|konferans/i),
        }),
        { ...merkede, andre: ["nb", "nn", "mul", "en"] },
      )
    },
  },
  verdenssted: {
    raa: {
      ...NYE.verdenssted.raa,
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
      "hoppbakke-kategori": noKat(["Hoppbakker i Norge", "Tidligere hoppbakker i Norge"], 1),
      "hoppbakke-verden": enKat(["Ski jumping venues by country"], 2),
      planetsted: () => wikidata("?x wdt:P376 ?h . FILTER(?h != wd:Q2) ?h wdt:P31 ?t .", { min: 9, fra: 2 }),
      ...Object.fromEntries(Object.entries(SEVERDIGHETER).map(([id, [land, ikke]]) => [`severdighet-${id}`, () => iLandet(land, 10, ikke)])),
      ...Object.fromEntries(Object.entries(SER_I_LAND).map(([id, land]) => [`severdighet-${id}`, async () => Object.assign({}, ...(await land.reduce(async (alt, l) => [...(await alt), await iLandet(l, land.length > 3 ? 8 : 7)], Promise.resolve([]))))])),
      ...Object.fromEntries(Object.entries(SER_I_BY).map(([id, [q, min]]) => [`severdighet-${id}`, () => iByen(q, min, "wdt:P131/wdt:P131?/wdt:P131?")])),
      "severdighet-skottland": () => iByen("Q22", 7, "wdt:P131/wdt:P131?/wdt:P131?/wdt:P131?"),
      "by-severdighet-5": (raa) => deSom([...Object.keys(SER_I_LAND), "skottland", "praha", "madrid", "washington"].flatMap((id) => Object.keys(raa[`severdighet-${id}`])), "?x wdt:P31 ?t . ?t wdt:P279* ?o . FILTER(?o IN (wd:Q515, wd:Q15284, wd:Q123705, wd:Q50337, wd:Q1059478, wd:Q928830, wd:Q55488, wd:Q22808403, wd:Q14562709, wd:Q3957))"),
      // One level of municipalities at a time: the whole tree in one question runs out of time.
      "sted-kreta": async () => {
        const alle = new Set()
        for (let sett = ["Q1267522", "Q210487", "Q19896769"], n = 0; sett.length && n < 5; n++) {
          const barn = (await forHver(sett, "?b", "?b wdt:P131 ?x .")).flat().filter((x) => /^Q\d+$/.test(x) && !alle.has(x))
          for (const x of barn) alle.add(x)
          sett = [...new Set(barn)]
        }
        return wikidata(await deSom([...alle], "?x wdt:P625 ?p ."), { min: 3 })
      },
      "fjell-amerika": () => delt(["Q30", "Q16", "Q414", "Q298", "Q739", "Q717", "Q419", "Q736", "Q750", "Q155", "Q96", "Q774", "Q800", "Q804", "Q223", "Q783", "Q792", "Q811"], (q) => `VALUES ?k { wd:Q8502 wd:Q8072 wd:Q169358 wd:Q1197120 wd:Q46831 } ?x wdt:P31 ?k ; wdt:P17 wd:${q} .`, 4, { min: 5, merker: LAND }),
      kloster: slagAv(["Q44613", "Q160742"], 7, { fra: 2 }),
      "norsk-kloster": () => kategori(["Klostre i Norge", "Norske klostre", "Middelalderklostre i Norge"], 1),
      konsertsal: slagAv(["Q1060829", "Q8719053", "Q153562", "Q27951514", "Q641226"], 8, { fra: 2 }),
      "konsertsal-type": (raa) => deSom(Object.keys(raa.konsertsal), "?x wdt:P31 ?t . ?t wdt:P279* ?o . FILTER(?o IN (wd:Q1060829, wd:Q8719053, wd:Q153562))"),
      "norsk-konserthall": () => kategori(["Konserthus i Norge", "Kulturhus i Norge", "Konsertscener i Norge", "Konsertsteder i Norge", "Konserthaller i Norge", "Konsertlokaler i Norge", "Konsertsteder i Oslo", "Kulturhus i Oslo", "Musikkscener i Norge", "Utesteder i Oslo"], 1),
      "norsk-konserthall-type": () => wikidata("VALUES ?k { wd:Q1060829 wd:Q8719053 wd:Q153562 wd:Q1329623 wd:Q641226 wd:Q1763828 wd:Q27951514 } ?x wdt:P31 ?k ; wdt:P17 wd:Q20 ."),
      kapp: slagAv(["Q185113", "Q191992"], 4, { fra: 1 }),
      alpint: alpinsteder,
      pilegrim: () => wikidata("?x wdt:P31 wd:Q15135589 .", { min: 3 }),
      "pilegrim-kategori": () => kategori(["Catholic pilgrimage sites", "Holy cities", "Christian pilgrimage sites", "Islamic holy places", "Hindu holy cities", "Hindu pilgrimage sites", "Hindu pilgrimage sites in India", "Shrines to the Virgin Mary", "Shia shrines", "Shia Islamic holy places", "Sunni Islamic holy places", "Sufi Islamic holy places", "Jewish pilgrimage sites", "Catholic pilgrimage sites in France", "Catholic pilgrimage sites in Italy", "Catholic pilgrimage sites in Spain", "Roman Catholic pilgrimage sites in Ireland", "Anglican pilgrimage sites", "Eastern Orthodox pilgrimage sites", "Evangelical-Lutheran pilgrimage sites", "Char Dham temples", "Jyotirlingas", "Hindu pilgrimage sites in Nepal", "Hindu pilgrimage sites in Sri Lanka", "Hindu pilgrimage sites in Pakistan", "Buddhist holy places", ...["Afghanistan", "Bangladesh", "Cambodia", "China", "India", "Indonesia", "Japan", "Laos", "Myanmar", "Nepal", "South Korea", "Sri Lanka", "Thailand"].map((l) => `Buddhist pilgrimage sites in ${l}`), "Shikoku Pilgrimage Sites", "Shia Muslim holy cities", "Sikh takhts"], 0, "en"),
      sykehus: () => kategori(["Sykehus i Norge", "Sykehus i Oslo", "Tidligere sykehus i Norge", "Psykiatriske sykehus i Norge", "Helseforetak"], 1),
      "sykehus-type": () => wikidata("?x wdt:P31/wdt:P279* wd:Q16917 ; wdt:P17 wd:Q20 ."),
      hoyskole: () => kategori(["Høyskoler i Norge", "Universiteter i Norge", "Tidligere høyskoler i Norge", "Private høyskoler i Norge", "Universiteter og høyskoler i Norge", "Statlige høyskoler i Norge", "Kunsthøgskoler i Norge"], 1),
      "hoyskole-type": () => wikidata("VALUES ?k { wd:Q3918 wd:Q38723 wd:Q15407956 wd:Q875538 wd:Q902104 wd:Q1371037 wd:Q189004 } ?x wdt:P31 ?k ; wdt:P17 wd:Q20 ."),
      fottur: slagAv(["Q2143825", "Q13405588", "Q628179"], 3, { fra: 1 }),
      "fottur-norsk": () => kategori(["Turstier i Norge", "Fotruter i Norge", "Pilegrimsleder i Norge", "Turruter i Norge", "Pilegrimsleder", "Turstier", "Fotturer i Norge"], 1),
      rute: () => wikidata("VALUES ?k { wd:Q405155 wd:Q337912 wd:Q194029 wd:Q445741 wd:Q3355034 } ?x wdt:P31 ?k .", { min: 3 }),
      "rute-kategori": () => kategori(["Trade routes", "Pilgrimage routes", "Christian pilgrimage routes", "Historic trails and roads in the United States", "Roman roads", "Roman roads in Italy", "Camino de Santiago routes", "Ancient roads and tracks", "Silk Road", "Trails and roads in the American Old West", "Roman roads in England", "Medieval roads and tracks"], 0, "en"),
      orkester: slagAv(["Q239582", "Q2470540", "Q42998"], 4, { fra: 1 }),
      "orkester-norsk": () => kategori(["Norske orkestre", "Norske symfoniorkestre", "Norske kammerorkestre"], 1),
      // What the categories hold beside what they are about: a museum in a university, a good carried along a route.
      "hoyskole-rett": (raa) => deSom(Object.keys(raa.hoyskole), "?x wdt:P31 ?t . ?t wdt:P279* ?o . FILTER(?o IN (wd:Q38723, wd:Q3918, wd:Q4671277))"),
      "rute-rett": (raa) => deSom(Object.keys(raa["rute-kategori"]), "?x wdt:P31 ?t . ?t wdt:P279* ?o . FILTER(?o IN (wd:Q34442, wd:Q628179, wd:Q405155, wd:Q337912, wd:Q83620, wd:Q194029))"),
      "norsk-konserthall-rett": (raa) => deSom(Object.keys(raa["norsk-konserthall"]), "?x wdt:P31 ?t . ?t wdt:P279* ?o . FILTER(?o IN (wd:Q1060829, wd:Q8719053, wd:Q153562, wd:Q1329623, wd:Q641226, wd:Q1763828, wd:Q27951514, wd:Q24354, wd:Q622425, wd:Q18674739, wd:Q7075, wd:Q15206070))"),
      "sted-annet": (raa) => annet(Object.assign({}, ...["norsk-kloster", "norsk-konserthall", "pilegrim-kategori", "sykehus", "hoyskole", "fottur-norsk", "rute-kategori", "orkester-norsk", "hoppbakke-kategori", "hoppbakke-verden"].map((k) => raa[k]))),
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
      const blant = (ting, med) => Object.fromEntries(Object.entries(ting).filter(([x]) => med.includes(x)))
      const minus = (ting, bort) => Object.fromEntries(Object.entries(ting).filter(([x, v]) => !bort.includes(x) && !/^\p{Ll}/u.test(v.no || v.l.nb || v.l.en || "")))
      const kat = (kilde, norsk, ellers) => uteAv(kjent(r[kilde], norsk, ellers), r["sted-annet"])
      return rader(
        merket({ ...NYE.verdenssted.lag(r),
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
          hoppbakke: { ...av("hoppbakke", 1, 2), ...kat("hoppbakke-kategori", 1, 1), ...kat("hoppbakke-verden", 1, 2) },
          planetsted: minus(av("planetsted", 2, 12, /^(?:måne(?:n|hav|kuppel)|the moon|lunar mare)$|atmosf|atmosph|starkiller/i), r["planetsted-romfart"]),
          ...Object.fromEntries(Object.keys(SEVERDIGHETER).map((id) => [`severdighet-${id}`, minus(av(`severdighet-${id}`, 3, 16, IKKE_SEVERDIGHET), id === "tyrkia" ? r["tyrkia-istanbul"] : r["by-severdighet"])])),
          ...Object.fromEntries([...Object.keys(SER_I_LAND), "skottland", "praha", "madrid", "washington"].map((id) => [`severdighet-${id}`, minus(av(`severdighet-${id}`, 2, { "sor-amerika": 13, "mellom-amerika": 12, "australia-nz": 13, skottland: 10 }[id] ?? 8, IKKE_SEVERDIGHET), r["by-severdighet-5"])])),
          "sted-kreta": utenNavn(minus(av("sted-kreta", 1, 5), []), /airport|lufthavn|battle|slaget|universit|\bprovince\b|municipality|mission/i),
          "fjell-amerika": av("fjell-amerika", 2, 7),
          kloster: { ...av("kloster", 2, 9), ...kat("norsk-kloster", 1, 1) },
          konsertsal: { ...av("konsertsal", 1, 10, /cinema|kino|stadium|velodrome|race|ice rink|ishall/i), ...Object.fromEntries(Object.entries(av("konsertsal", 1, 6)).filter(([x]) => r["konsertsal-type"].includes(x))) },
          "norsk-konserthall": { ...blant(kat("norsk-konserthall", 1, 1), r["norsk-konserthall-rett"]), ...r["norsk-konserthall-type"] },
          kapp: samlet(av("kapp", 1, 4, /launch|air force|space force/i), kartverket("nesISjø", "G", 1)),
          alpint: minus(av("alpint", 1, 2), []),
          pilegrim: { ...av("pilegrim", 1, 4), ...kat("pilegrim-kategori", 1, 6) },
          sykehus: samlet({ ...kat("sykehus", 1, 1), ...r["sykehus-type"] }, kartverket("sykehus", "A", 1)),
          hoyskole: { ...blant(kat("hoyskole", 1, 1), r["hoyskole-rett"]), ...r["hoyskole-type"] },
          fottur: { ...av("fottur", 1, 3), ...kat("fottur-norsk", 1, 1) },
          rute: { ...av("rute", 1, 3), ...blant(kat("rute-kategori", 1, 3), r["rute-rett"]) },
          orkester: { ...utenNavn(kjent(r.orkester, 1, 5), /big band|jazz/i), ...kat("orkester-norsk", 1, 1) },
          "severdighet-amsterdam": minus(av("severdighet-amsterdam", 1, 6, IKKE_SEVERDIGHET), r["amsterdam-stasjon"]),
          "sted-tyrkia": minus(utenNavn(r["sted-tyrkia"], /^slaget|battle|siege|beleiring|sjøslag|^Europavei|air base|nova roma|alpidene|middelhavslandene|sibir|siberian|ordo |shipwreck|republic of|emirate|council|armistice|istanbul|airport|province|universit|turkey|tyrkia|anatolia$|middelhavet|svartehavet|midtøsten|kurdistan|konstantinopel|shooting|\d{4}|language|kurds/i), [...r["tyrkia-istanbul"], ...r["tyrkia-annet"]]),
        }),
        merkede,
      )
    },
  },
  selskap: {
    raa: {
      ...NYE.selskap.raa,
      ...Object.fromEntries(Object.entries(SELSKAP_FRA).map(([id, [land, min]]) => [`selskap-${id}`, () => delt(FIRMATYPE, (q) => `{ ?x wdt:P31 wd:${q} . ?x wdt:P17 wd:${land} } UNION { ?x wdt:P31 wd:${q} . ?x wdt:P495 wd:${land} }`, 1, { min, merker: LAND })])),
      ...Object.fromEntries(Object.entries(VARER).map(([id, q]) => [`vare-${id}`, merkevare(q)])),
      ...Object.fromEntries(Object.entries(SELSKAP_FRA_HOST).map(([id, [land, min]]) => [`selskap-${id}`, () => delt(FIRMATYPE, (q) => `{ ?x wdt:P31 wd:${q} . ?x wdt:P17 wd:${land} } UNION { ?x wdt:P31 wd:${q} . ?x wdt:P495 wd:${land} }`, 1, { min, merker: LAND })])),
      ...Object.fromEntries(Object.entries(MERKEKATEGORI).map(([id, [under, , kat]]) => [`merke-${id}`, enKat(kat, under)])),
      ...Object.fromEntries(Object.entries(NORSKMERKE).map(([id, kat]) => [`merke-${id}`, noKat(kat, 1)])),
      "type-hotell": slagAv(["Q1631129"], 2),
      "type-fly": slagAv(["Q936518"], 3),
      "type-rom": slagAv(["Q17505024"], 1),
      "type-forskning": slagAv(["Q31855", "Q7315155"], 8, { fra: 2 }),
      "type-parti": slagAv(["Q7278"], 13, { fra: 3 }),
      "type-post": slagAv(["Q1529128", "Q1468664"], 2),
      "type-whisky": () => wikidata("{ ?x wdt:P31 wd:Q10592239 } UNION { ?x wdt:P1056 wd:Q281 } UNION { ?x wdt:P1056 wd:Q382947 }", { min: 1 }),
      "norsk-tele-type": () => wikidata("?x wdt:P17 wd:Q20 ; wdt:P452 ?i . VALUES ?i { wd:Q418 wd:Q25245117 wd:Q6886315 }"),
      "norsk-klaer-type": () => wikidata("?x wdt:P17 wd:Q20 ; (wdt:P452|wdt:P1056) ?i . VALUES ?i { wd:Q11460 wd:Q12684 wd:Q11828862 wd:Q28823 wd:Q29583 wd:Q607081 wd:Q1137365 }"),
      // Not what makes: people, films, lists, models of cars and planes, battles, drinks as such.
      "merke-annet": (raa) => deSom([...new Set([...Object.keys(MERKEKATEGORI), ...Object.keys(NORSKMERKE)].flatMap((id) => Object.keys(raa[`merke-${id}`])))], "?x wdt:P31 ?t . FILTER(?t IN (wd:Q5, wd:Q13406463, wd:Q4167836, wd:Q11424, wd:Q482994, wd:Q571, wd:Q7725634, wd:Q134556, wd:Q15632617, wd:Q5398426, wd:Q1656682, wd:Q3231690, wd:Q29048322, wd:Q15056993, wd:Q15056995, wd:Q811704, wd:Q15126161, wd:Q3957, wd:Q486972, wd:Q41710, wd:Q8148, wd:Q14565199, wd:Q4167410, wd:Q11446, wd:Q4830453000))"),
      "merke-hva": (raa) => beskrivelser(Object.assign({}, ...[...Object.keys(MERKEKATEGORI), ...Object.keys(NORSKMERKE)].map((id) => raa[`merke-${id}`]), ...["fly", "hotell", "rom", "forskning", "parti", "post", "whisky"].map((id) => raa[`type-${id}`]))),
      "firma-hva-5": (raa) => beskrivelser(Object.assign({}, ...Object.keys(SELSKAP_FRA_HOST).map((id) => raa[`selskap-${id}`]))),
      "firma-annet-5": (raa) => deSom([...new Set(Object.keys(SELSKAP_FRA_HOST).flatMap((id) => Object.keys(raa[`selskap-${id}`])))], `?x wdt:P31 ?t . ?t wdt:P279* ?o . FILTER(?o IN (${IKKE_FIRMASLAG.map((q) => `wd:${q}`).join(", ")}))`),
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
      const annet = new Set([...r["firma-annet"], ...r["firma-annet-5"]])
      const kat = (id) => uteAv(utenNavn(kjent(r[`merke-${id}`], 1, MERKEKATEGORI[id]?.[1] ?? 1), /^(?:list of|liste over)|\bindustry\b|\bhistory of\b/i), r["merke-annet"])
      const rolle = (id, ...ting) => iRollen(id, Object.assign({}, kat(id), ...ting), r["merke-hva"])
      const fra = (id, ting) => Object.fromEntries(Object.entries(ting).filter(([x]) => { const h = r["firma-hva-5"][x]; return !h || (!IKKE_FIRMAHVA.test(h) && (FRA_LANDET[id].test(h) || !ANDRE_LAND.test(h))) }))
      const plate = new Set(r["firma-plate"])
      const ren = (ting) => Object.fromEntries(Object.entries(utenNavn(ting, IKKE_MERKE)).filter(([x, v]) => !annet.has(x) && !/^\p{Ll}/u.test(v.no || v.l.nb || v.l.en || v.l.mul || "")))
      const uten = (id, ting) => Object.fromEntries(Object.entries(ting).filter(([, v]) => !IKKE_VARE[id]?.test(v.no || v.l.nb || v.l.en || v.l.mul || "")))
      const vare = (id) => Object.fromEntries(Object.entries(ren(kjent(r[`vare-${id}`], 1, id === "mat" ? 8 : 3))).filter(([x, v]) => firma.has(x) && !(id === "mat" && v.t.includes(NORGE))))
      return rader(
        merket({ ...NYE.selskap.lag(r),
          ...Object.fromEntries(Object.entries(SELSKAP_FRA).map(([id, [, min]]) => [id, uten(id, ren(kjent(r[`selskap-${id}`], 1, min)))])),
          ...Object.fromEntries(Object.keys(VARER).map((id) => [id, uten(id, vare(id))])),
          spill: Object.fromEntries(Object.entries(ren(kjent(r.spillselskap, 1, 5))).filter(([x]) => !plate.has(x))),
          plate: utenNavn(kjent(r.plateselskap, 1, 3), /^JTBC/),
          ...Object.fromEntries(Object.entries(SELSKAP_FRA_HOST).map(([id, [, min]]) => [id, fra(id, ren(kjent(r[`selskap-${id}`], 1, min)))])),
          ...Object.fromEntries(["lastebil", "sykkel", "verktoy", "lyd", "brennevin", "instrument", "traktor", "gammelbil"].map((id) => [id, rolle(id)])),
          whisky: rolle("whisky", r["type-whisky"]),
          fly: rolle("fly", kjent(r["type-fly"], 1, 4)),
          hotell: rolle("hotell", kjent(r["type-hotell"], 1, 3)),
          post: rolle("post", kjent(r["type-post"], 1, 3)),
          rom: rolle("rom", kjent(r["type-rom"], 1, 1)),
          forskning: { ...utenNavn(rolle("forskning", kjent(r["type-forskning"], 1, 10)), /universit(?!.*(?:instit|lab|cent))/i), ...kat("norsk-forskning") },
          parti: Object.fromEntries(Object.entries(iRollen("parti", kjent(r["type-parti"], 2, 16), r["merke-hva"])).filter(([, v]) => !v.t.includes(NORGE))),
          "norsk-klaer": { ...rolle("norsk-klaer"), ...r["norsk-klaer-type"] },
          "norsk-tele": rolle("norsk-tele", r["norsk-tele-type"]),
          "norsk-kollektiv": utenNavn(
            Object.fromEntries(Object.entries(kat("norsk-kollektiv")).filter(([x, v]) => !/airline|flyselskap|aviation|helic?k?opter|offshore|cargo|\btank|\bbulk|\bgas\b|freight|gods|lufthavn|airport|luftfart/i.test(r["merke-hva"][x] ?? "") && /\bbus|buss|rail|jernbane|\btrain|\btog|tram|trikk|sporvei|ferry|ferje|ferge|passenger|passasjer|public transport|kollektiv|trafikk|transit|rutelag|bilrute|billag|dampsk|damskib|steamship|cruise|hurtig|T-bane|metro\b|ekspress|express|båt|boat|ruter\b|\bNSB\b|\bVy\b/i.test(`${r["merke-hva"][x] ?? ""} ${v.no} ${Object.values(v.l).join(" ")}`))),
            /\bAir\b|helikopter|helicopter|\bfly|airways|offshore|shipping|eiendom|baneservice|CargoNet|Cargolink|Bane NOR|container|ulykke|rederiforbund/i,
          ),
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
      naturkatastrofe: slagAv(["Q7944", "Q7692360", "Q167903", "Q7935", "Q8070"], 3, { fra: 1 }),
      "naturkatastrofe-norsk": () => kategori(["Skred i Norge", "Naturkatastrofer i Norge", "Jordskjelv i Norge", "Snøskred i Norge"], 1),
      traktat: slagAv(["Q131569", "Q6934728", "Q9557810", "Q321839"], 6, { fra: 2 }),
      tennisturnering: () => wikidata("?x wdt:P641 wd:Q847 ; wdt:P31 ?k . FILTER NOT EXISTS { ?x wdt:P31 wd:Q5 } FILTER NOT EXISTS { ?x wdt:P585 ?d } FILTER NOT EXISTS { ?x wdt:P580 ?d }", { min: 3 }),
      hestelop: () => wikidata("VALUES ?s { wd:Q187916 wd:Q1057954 wd:Q1163715 wd:Q13360155 wd:Q2917909 } ?x wdt:P641 ?s ; wdt:P31 ?k . FILTER NOT EXISTS { ?x wdt:P31 wd:Q5 } FILTER NOT EXISTS { ?x wdt:P31 wd:Q726 } FILTER NOT EXISTS { ?x wdt:P585 ?d } FILTER NOT EXISTS { ?x wdt:P625 ?d }", { min: 2 }),
      "hestelop-kategori": () => kategori(["Flat races in Great Britain", "National Hunt races in Great Britain", "Horse races in the United States", "Grade 1 stakes races in the United States", "Group 1 flat races in Australia", "Harness races", "Triple Crown races in the United States", "Horse races in France", "Harness races in France", "Open middle distance horse races", "Harness racing in Sweden", "Harness races in Sweden", "Triple Crown of Thoroughbred Racing", "Horse races in Japan", "Horse races in Ireland"], 0, "en"),
      filmpris: slagAv(["Q4220917", "Q1407225"], 7, { fra: 2 }),
      "filmpris-norsk": () => kategori(["Norske filmpriser", "Norske TV-priser", "Filmpriser", "TV-priser", "Amandaprisen"], 0),
      idrettspris: () => wikidata("VALUES ?k { wd:Q381165 wd:Q927580 wd:Q1364556 wd:Q38033430 wd:Q15229229 wd:Q618779 } ?x wdt:P31 ?k ; wdt:P641 ?i .", { min: 2 }),
      "idrettspris-kategori": () => kategori(["Sports trophies and awards", "Association football trophies and awards", "National Hockey League trophies and awards", "National Football League trophies and awards", "National Basketball Association awards", "Major League Baseball trophies and awards", "Tennis awards", "Golf trophies and awards", "Rugby union trophies and awards", "Ice hockey trophies and awards", "Cricket awards and rankings", "American football trophies and awards", "Cycling jerseys", "European football trophies and awards", "Sports awards", "College football national player awards", "Sports awards by country"], 0, "en"),
      "idrettspris-norsk": () => kategori(["Idrettspriser", "Norske idrettspriser", "Sportspriser"], 1),
      lop: () => wikidata("VALUES ?k { wd:Q40244 wd:Q938458 wd:Q26272041 wd:Q215677 wd:Q2338524 wd:Q18608583 } ?x wdt:P31 ?k ; wdt:P641 ?i . VALUES ?i { wd:Q40244 wd:Q542 wd:Q207338 wd:Q600536 wd:Q215677 wd:Q1062765 wd:Q179687 wd:Q282406 wd:Q3694569 wd:Q845145 wd:Q130949 wd:Q10980 wd:Q3609 wd:Q11415064 wd:Q22857 wd:Q500050 wd:Q53121 wd:Q2248366 wd:Q500834 } FILTER NOT EXISTS { ?x wdt:P585 ?d }", { min: 2 }),
      "lop-kategori": () => kategori(["Turrenn", "Norske turrenn", "Maratonløp", "Maraton", "Mosjonsløp", "Norske løp", "Løp i Norge", "Turrenn på ski", "Norske mosjonsløp", "Halvmaratonløp", "Ultramaratonløp", "Motbakkeløp", "Friidrettskonkurranser i Norge", "Langrennskonkurranser", "Norske turritt"], 1),
      "lop-en": () => kategori(["Ski marathons", "World Marathon Majors", "Marathons in Europe", "Marathons in the United States", "Marathons in Norway", "Marathons in Sweden", "Worldloppet", "Worldloppet Ski Federation", "Ultramarathons", "Half marathons", "Marathons in Germany", "Marathons in Asia", "Marathons in the United Kingdom", "Road running competitions", "Skyrunning competitions"], 0, "en"),
      kjentdyr: slagAv(["Q26401003", "Q57814795", "Q45057027"], 2, { fra: 1 }),
      "kjentdyr-kategori": () => kategori(["Individual dogs", "Individual elephants", "Individual orcas", "Individual horses", "Individual cats", "Individual bears", "Individual polar bears", "Individual gorillas", "Individual chimpanzees", "Individual whales", "Individual giraffes", "Individual tortoises", "Individual birds", "Individual lions", "Individual giant pandas", "Animals in space", "Individual primates", "Individual animals", "Individual walruses", "Individual penguins", "Individual sheep", "Cloned animals", "Oldest animals", "Individual pigs", "Individual cattle", "Individual wild boars", "Dogs in politics", "Individual rhinoceroses", "Individual pinnipeds", "Individual monkeys", "Individual parrots", "Animal deaths by euthanasia", "United States presidential pets"], 0, "en"),
      "kjentdyr-norsk": () => kategori(["Berømte dyr", "Kjente dyr", "Kjente hunder", "Kjente hester", "Individuelle dyr"], 1),
      robot: slagAv(["Q11012", "Q584529", "Q643962", "Q1007767", "Q389459"], 2, { fra: 1 }),
      "robot-kategori": () => kategori(["Humanoid robots", "Bipedal humanoid robots", "Social robots", "Robotic animals", "Mars rovers", "Lunar rovers", "Entertainment robots", "Domestic robots", "Industrial robots", "Military robots", "Robots of Japan", "Robots of the United States", "Rovers", "2000s robots", "2010s robots", "2020s robots", "1990s robots", "Rolling robots", "Quadruped robots", "Robotic vacuum cleaners", "Android (robot)", "Surgical robots", "Self-driving cars"], 0, "en"),
      asteroide: () => wikidata("?x wdt:P31 wd:Q3863 ; wikibase:sitelinks ?sl . FILTER(?sl >= 35)", { min: 35 }),
      dvergplanet: () => wikidata("{ ?x wdt:P31 wd:Q2199 } UNION { ?x wdt:P31 wd:Q12304031 }", { min: 3 }),
      funn: () => wikidata("VALUES ?k { wd:Q10855061 wd:Q164099 wd:Q199414 wd:Q5398059 wd:Q43299 wd:Q35255 } ?x wdt:P31 ?k .", { min: 3 }),
      "funn-kategori": () => kategori(["Bog bodies", "Treasure troves", "Treasure troves of the United Kingdom", "Treasure troves of England", "Viking treasure troves", "Archaeological artifacts", "Archaeological discoveries in Norway", "Germanic archaeological artifacts", "Ancient Greek and Roman sculptures of Aphrodite", "Hominin fossils", "Viking ships", "Hoards", "Viking swords", "Iron Age ships", "Bronze Age artifacts", "Norse and medieval artefacts", "Venus figurines", "Mummies", "Runestones", "Archaeological discoveries in Egypt", "Archaeological discoveries in Israel", "Archaeological discoveries in Italy", "Archaeological discoveries in China", "Archaeological discoveries in Greece", "Archaeological discoveries in the United Kingdom", "Archaeological discoveries in Turkey", "Archaeological discoveries in Iraq", "Dead Sea Scrolls", "Medieval European objects in the British Museum", "Ancient Greek vases", "Scandinavian archaeology"], 0, "en"),
      "funn-norsk": () => kategori(["Arkeologiske funn i Norge", "Arkeologiske funn", "Vikingskip", "Vikingtidsfunn", "Skattefunn"], 1),
      "begivenhet-annet": (raa) => annet(Object.assign({}, ...["naturkatastrofe-norsk", "hestelop-kategori", "filmpris-norsk", "idrettspris-kategori", "idrettspris-norsk", "lop-kategori", "lop-en", "kjentdyr-kategori", "kjentdyr-norsk", "robot-kategori", "funn-kategori", "funn-norsk"].map((k) => raa[k]))),
      "dyr-fiktiv": (raa) => deSom(Object.keys({ ...raa.kjentdyr, ...raa.robot, ...raa["robot-kategori"] }), "?x wdt:P31 ?t . ?t wdt:P279* ?o . FILTER(?o IN (wd:Q95074, wd:Q15632617, wd:Q14514600, wd:Q3658341, wd:Q22988604, wd:Q15773347))"),
      miljo: slagAv(["Q1785733"], 3),
      "miljo-kategori": () => kategori(["Norske miljøorganisasjoner"], 1),
    },
    lag: (r) => {
      const av = (kilde, norsk, ellers, ikke) => (ikke ? utenNavn(kjent(r[kilde], norsk, ellers), ikke) : kjent(r[kilde], norsk, ellers))
      const kat = (kilde, norsk, ellers) => uteAv(kjent(r[kilde], norsk, ellers), r["begivenhet-annet"])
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
          naturkatastrofe: { ...av("naturkatastrofe", 1, 4), ...kat("naturkatastrofe-norsk", 1, 1) },
          traktat: av("traktat", 1, 8),
          tennis: medNavn(av("tennisturnering", 1, 4, /\b(?:19|20)\d\d\b|vinnere|winners|champions$|hall of fame|^stade|records|statistics|\blist\b/i), /open|masters|cup|championship|tournament|classic|grand prix|international|wimbledon|roland|grand slam|mesterskap|finals|ladies|\bATP\b|\bWTA\b|trophy|challenger|exhibition/i),
          hestelop: { ...av("hestelop", 1, 3, AAR), ...utenNavn(kat("hestelop-kategori", 1, 2), AAR) },
          filmpris: { ...av("filmpris", 1, 9), ...kat("filmpris-norsk", 1, 1) },
          idrettspris: { ...av("idrettspris", 1, 3), ...kat("idrettspris-kategori", 1, 2), ...kat("idrettspris-norsk", 1, 1), ...utenNavn(medNavn(av("cup", 2, 8, AAR), CUP), IKKE_CUP) },
          lop: { ...av("lop", 1, 2, /\b(?:19|20)\d\d\b|OL\b|mesterskap|championship|\bgames\b|^(?:tour|giro|gp|vuelta|volta|circuit|memorial|clásica|clasica|classique|gran premio|coppa|trofeo|triptyque|sparkassen|grand prix) |landevei|\bUCI\b|sluitingsprijs|at the olympics/i), ...utenNavn({ ...kat("lop-kategori", 1, 1), ...kat("lop-en", 1, 2) }, /\b(?:19|20)\d\d\b|OL\b|mesterskap|championship|\bgames\b/i) },
          kjentdyr: uteAv({ ...av("kjentdyr", 1, 5), ...kat("kjentdyr-kategori", 1, 3), ...kat("kjentdyr-norsk", 1, 1) }, r["dyr-fiktiv"]),
          robot: uteAv({ ...av("robot", 1, 2), ...kat("robot-kategori", 1, 2) }, r["dyr-fiktiv"]),
          // There are hundreds with a first name or a country: those in most Wikipedias, and what a spacecraft has been to.
          asteroide: { ...Object.fromEntries(Object.entries(r.asteroide).filter(([, v]) => v.s >= 47 || /Bennu|Ryugu|Itokawa|Apophis|Dimorphos|Didymos|Dinkinesh|Donaldjohanson|Annefrank|Toutatis|Šteins|Steins|Arrokoth|Chariklo|Chiron|Phaethon|Icarus|Ikaros|Hidalgo|Hektor|Patroclus|Vesta|Braille/.test(v.l.en ?? v.l.mul ?? ""))), ...r.dvergplanet },
          funn: { ...av("funn", 1, 4), ...kat("funn-kategori", 1, 3), ...kat("funn-norsk", 1, 1) },
          miljo: { ...av("miljo", 1, 4, /^(?:National Park Service|Live Earth|Team (?:Trees|Seas))$/), ...r["miljo-kategori"] },
        }),
        merkede,
      )
    },
  },
  // Gods, spirits and creatures by whose they are, and what they are gods of.
  mytologi: {
    raa: {
      ...NYE.mytologi.raa,
      "myte-kina": enKat(["Chinese gods", "Chinese goddesses", "Chinese legendary creatures", "Characters in Chinese mythology", "Journey to the West characters", "Investiture of the Gods characters", "Legendary Chinese people", "Chinese deities", "Taoist deities", "Chinese dragons", "Deities in Chinese folk religion", "Deities in Taoism", "Mythological emperors", "Chinese mythology"], 1),
      mesoamerika: enKat(["Aztec gods", "Aztec goddesses", "Maya gods", "Maya goddesses", "Inca gods", "Inca goddesses", "Maya deities", "Aztec deities", "Inca deities", "Mesoamerican deities", "Aztec legendary creatures", "Maya mythology and religion"], 0),
      afrika: enKat(["African gods", "African goddesses", "Yoruba gods", "Yoruba goddesses", "Yoruba deities", "African legendary creatures", "Igbo gods", "Igbo goddesses", "Voodoo gods", "Voodoo goddesses", "Zulu gods", "Zulu legendary creatures", "Akan deities", "African deities", "African folklore", "African mythology", "Dahomean gods", "Dahomean goddesses", "Bantu mythology", "Zulu mythology", "Polynesian gods", "Polynesian goddesses", "Hawaiian gods", "Hawaiian goddesses", "Hawaiian legendary creatures", "Māori gods", "Māori goddesses", "Maori gods", "Māori legendary creatures", "Polynesian mythology", "Māori mythology", "Tongan deities", "Samoan mythology", "Hawaiian mythology", "Polynesian deities", "Characters in Polynesian mythology", "Legendary Māori people", "Rapa Nui mythology", "Tahitian deities", "Hawaiian legendary figures"], 0),
      himmel: enKat(["Solar gods", "Solar goddesses", "Lunar gods", "Lunar goddesses", "Thunder gods", "Thunder goddesses", "Sky and weather gods", "Sky and weather goddesses"], 0),
      visdom: enKat(["Wisdom gods", "Wisdom goddesses", "Knowledge gods", "Knowledge goddesses", "Arts gods", "Arts goddesses", "Crafts gods", "Crafts goddesses", "Music and singing gods", "Music and singing goddesses", "Muses", "Writing gods", "Writing goddesses", "Literature gods", "Learning gods", "Education gods", "Education goddesses"], 0),
      kjaerlighet: enKat(["Love and lust gods", "Love and lust goddesses", "Fertility gods", "Fertility goddesses", "Beauty gods", "Beauty goddesses", "Beauty deities", "Marriage gods", "Marriage goddesses", "Agricultural gods", "Agricultural goddesses", "Fertility deities"], 0),
      "himmel-hva": (raa) => beskrivelser(raa.himmel),
      // Zheng He and Deng Xiaoping are in the categories of people worshipped or told of.
      "myte-kina-hva": (raa) => beskrivelser(raa["myte-kina"]),
      "myte-menneske": (raa) => deSom([...new Set(["myte-kina", "mesoamerika", "afrika"].flatMap((k) => Object.keys(raa[k])))], "?x wdt:P31 wd:Q5 ."),
      "myte-annet": (raa) => deSom([...new Set(["myte-kina", "mesoamerika", "afrika", "himmel", "visdom", "kjaerlighet"].flatMap((k) => Object.keys(raa[k])))], "?x wdt:P31 ?t . FILTER(?t IN (wd:Q13406463, wd:Q11424, wd:Q571, wd:Q7725634, wd:Q134556, wd:Q9134, wd:Q9174, wd:Q132241, wd:Q838948, wd:Q3305213, wd:Q7889, wd:Q5398426, wd:Q47461344, wd:Q8261))"),
    },
    lag: (r) => {
      const av = (k, ellers) => utenNavn(uteAv(kjent(r[k], 1, ellers), r["myte-annet"]), /mytholog|mytologi|religion|^list|folklore|deit(?:y|ies)$|\bculture|\bcult\b|festival|temple/i)
      return rader(merket({ ...NYE.mytologi.lag(r), kina: beskrevet(uteAv(av("myte-kina", 2), r["myte-menneske"]), r["myte-kina-hva"], KINESISK_MYTE), mesoamerika: uteAv(av("mesoamerika", 1), r["myte-menneske"]), afrika: uteAv(av("afrika", 1), r["myte-menneske"]), himmel: beskrevet(av("himmel", 2), r["himmel-hva"], /^(?!.*(?:sky god|rain|wind god|storm god|weather)(?!.*(?:sun|solar|moon|lunar|thunder|lightning))).*/i), visdom: av("visdom", 2), kjaerlighet: av("kjaerlighet", 2) }), merkede)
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
      landslag: () => wikidata("VALUES ?k { wd:Q6979593 wd:Q1194951 wd:Q23759293 wd:Q23901123 wd:Q46135307 wd:Q23905105 wd:Q17004260 wd:Q1366722 } { ?x wdt:P31 ?k } UNION { ?x wdt:P31/wdt:P279 ?k }", { min: 6 }),
      "landslag-kallenavn": async (raa) => {
        const ut = []
        for (const sprak of ["en", "no"]) {
          const tittel = new Map((await forHver(Object.keys(raa.landslag), "?x ?n", `?ar schema:about ?x ; schema:isPartOf <https://${sprak}.wikipedia.org/> ; schema:name ?n`)).filter(([, n]) => !/under-|\bU-?\d\d|olympic/i.test(n)).map(([x, n]) => [n, x]))
          for (const [n, t] of Object.entries(await wikitekst([...tittel.keys()], sprak, true))) for (const k of kallenavnI(t)) ut.push([k, raa.landslag[tittel.get(n)]?.s ?? 1])
        }
        return ut
      },
      pseudonym: () => sparql(`SELECT ?n ?s ?x WHERE { VALUES ?o { ${[...FORFATTER, "Q715301", "Q11892507", "Q191633", "Q1930187", "Q482980"].map((q) => `wd:${q}`).join(" ")} } ?x wdt:P742 ?n ; wdt:P106 ?o ; wdt:P31 wd:Q5 ; wikibase:sitelinks ?s . FILTER(?s >= 14) }`),
      // A singer who has written a book has stage names, not pen names.
      "pseudonym-hva": (raa) => beskrivelser(Object.fromEntries(raa.pseudonym.map(([, , x]) => [x, 1]))),
      toppdomene: async () => (await hentTekst("https://data.iana.org/TLD/tlds-alpha-by-domain.txt")).split("\n").filter((x) => /^[A-Z]+$/.test(x)).map((x) => x.toLowerCase()),
      "ssb-fornavn": async () => JSON.parse(await hentTekst("https://data.ssb.no/api/v0/no/table/10501", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: [{ code: "Fornavn", selection: { filter: "all", values: ["*"] } }, { code: "Tid", selection: { filter: "item", values: ["2025"] } }], response: { format: "json-stat2" } }) })),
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
      const utovere = new Set(JSON.parse(readFileSync(path.join(rot, "features/spill/data/stegern-reserve/idrettsutover.json"), "utf8")).map((x) => bare(x[0])))
      const stedsnavn = new Set(["by", "norsk-sted"].flatMap((f) => JSON.parse(readFileSync(path.join(rot, `features/spill/data/stegern-reserve/${f}.json`), "utf8")).filter((x) => x[2] >= 5).flatMap((x) => [x[0], x[1]])).concat(LANDNAVN).map(bare))
      const gamle = r.bynavn.flatMap((l) => {
        const navn = l.replace(/\([^)]*\)|\{\{[^}]*\}\}/g, "").replace(/^\*+/, "").split("→").map((x) => x.trim())
        return navn.slice(0, -1).filter((n) => bare(n) !== bare(navn.at(-1))).flatMap((n) => n.split(/\s*(?:\/|,| or )\s*/)).filter((n) => /^\p{Lu}/u.test(n) && n.length < 32 && !/airport|avenue|street|road|station|\bpark\b|province|district|["\u201c]/i.test(n))
      })
      const fornavn = new Set(Object.values(r["ssb-fornavn"].dimension.Fornavn.category.label).map(bare))
      return rader(
        {
          ...merket({ klubb: barenavn([...r["klubb-kallenavn"], ...r["klubb-p1449"]].map(([n, s]) => [n, Number(s)]).filter(([n]) => !stedsnavn.has(bare(n)) && !/\bF\.?C\b|^\p{Lu}{2,5}$|["\u201c]|\b(?:is|are|was|used|commonly|meaning|since|until|also)\b/u.test(n)), "klubb") }),
          ...merket({ idrett: barenavn(r["idrett-kallenavn"].filter(([, , x]) => IDRETT.test(r["idrett-hva"][x] ?? "") && !IKKE_IDRETT.test(r["idrett-hva"][x])).map(([n, s]) => [n, Number(s)]).filter(([n, s]) => (/\s/.test(n) || s >= 30) && !utovere.has(bare(n))), "idrett") }),
          ...merket({ derby: utenNavn(samlet(kjent(r.derby, 1, 3), kjent(r["derby-kategori"], 1, 2)), /\d{3}|final|supercopa|super ?cup|shield|messi|big (?:four|five|six)|list of/i) }),
          ...merket({ landslag: barenavn(r["landslag-kallenavn"].map(([n, s]) => [n, Number(s)]).filter(([n]) => !IKKE_LANDSLAG.has(bare(n)) && !stedsnavn.has(bare(n)) && !utovere.has(bare(n)) && !/^\p{Lu}{2,5}$|["\u201c]|\b(?:is|are|was|used|commonly|meaning|since|until|also|team|national)\b/u.test(n)), "landslag") }),
          ...merket({ pseudonym: barenavn(r.pseudonym.filter(([n, , x]) => /\p{Lu}/u.test(n) && !IKKE_PSEUDONYM.has(bare(n)) && !fornavn.has(bare(n)) && !/^\S*[.*…\d]\S*$/.test(n) && !/^for |^N\. ?N\.?$|^.{1,2}$|,/.test(n) && (!r["pseudonym-hva"][x] || PENN.test(r["pseudonym-hva"][x].replace(/song ?writ\S*|låtskriv\S*/gi, "")))).map(([n, s]) => [n, Number(s)]), "pseudonym") }),
          ...Object.fromEntries(r.toppdomene.map((n) => [`tld ${n}`, { s: 5, no: "", l: { mul: `.${n}` }, a: [], e: [], t: ["toppdomene"] }])),
          ...Object.fromEntries(Object.entries(r["ssb-fornavn"].dimension.Fornavn.category.index).filter(([, i]) => (r["ssb-fornavn"].value[i] ?? 0) >= 200).map(([k, i]) => [`fornavn ${k}`, { s: r["ssb-fornavn"].value[i], no: "", l: { mul: r["ssb-fornavn"].dimension.Fornavn.category.label[k] }, a: [], e: [], t: [k.startsWith("1") ? "jentenavn" : "guttenavn"] }])),
          ...merket({ bynavn: barenavn(gamle.filter((n) => !/[†<>]|building|constituency|^town of|division|barangay/i.test(n)).map((n) => [n, 5]), "bynavn") }),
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
  idrettsutover: ["Éric Perrot|norsk-skiskytter", "Ukaleq Slettemark|norsk-skiskytter", "Marta Vieira da Silva|svensk", "Joakim Noah|svensk", "Nico Rosberg|finsk", "Simo Häyhä|finsk", "Malick Thiaw|finsk", "Manfred Burgsmüller|nfl", "Nuri Şahin|tysk", "Eric Maxim Choupo-Moting|tysk", "Sead Kolasinac|tysk", "Gianni Infantino", "Charles Sherrington", "Veronica Guerin", "Maria Mitchell", "Richard Madden", "Bradley Barcola|liverpool", "Ronald Araújo|liverpool", "Bernardo Silva|realmadrid", "Javier Milei|argentina", "Julio Iglesias|realmadrid", "Raymond Sommer|motorsykkel", "Lucien Bianchi|motorsykkel", "Ivana Trump", "Venio Losert|barcelona", "Gabriel Jesus|barcelona", "Justin Bieber", "Perry Farrell", "Michelangelo", "Antony Garrett Lisi"],
  person: ["Epic Games|spillskaper", "Wario|spillskaper", "Soulja Boy|spillskaper", "Diogenes Laertios|roma", "James Callaghan|okonom", "Joseph Paul Franklin|gangster", "William Lyon Mackenzie King|okonom", "Abelprisen", "Jo Nesbø|norsk-forsker", "Babur|renessanse", "Guru Nának|renessanse", "Thugee", "Penitent  thief", "Firdausi|sultan", "Bhimrao Ramji Ambedkar|teolog", "Zheng He|renessanse", "Suleiman I den store|renessanse", "Mimar Sinan|renessanse", "Muhammad II|renessanse", "Lucius Apuleius Platonicus|antikk-hellas", "Ireneus av Lyon|antikk-hellas", "Enheduanna|antikk-hellas", "Nikita Khrusjtsjov|forsteverdenskrig", "Sergej Eisenstein|forsteverdenskrig", "Sergej Jesenin|forsteverdenskrig", "Janka Kupala|forsteverdenskrig", "Herbert Marcuse|forsteverdenskrig", "Ludwig Erhard|forsteverdenskrig", "Walter Ulbricht|forsteverdenskrig", "Cemal Gürsel|forsteverdenskrig", "Eugenio Montale|forsteverdenskrig", "Carl Spitteler|forsteverdenskrig", "Maurice Chevalier|forsteverdenskrig", "Cole Porter|forsteverdenskrig", "Jules Rimet|forsteverdenskrig", "Alfred Dreyfus|forsteverdenskrig", "Nikolaj Jezjov|forsteverdenskrig", "Paul-Henri Spaak|forsteverdenskrig", "Moshe Sharett|forsteverdenskrig", "Nazrul Islam|forsteverdenskrig", "Heinrich Lübke|forsteverdenskrig", "Imre Nagy|forsteverdenskrig", "Akbar den store|renessanse", "Abbas I av Persia|renessanse", "Selim II|renessanse", "René Coty|forsteverdenskrig", "Erich Neumann|forsteverdenskrig", "Johann Olav Koss|norsk-forsker", "Svein Gjedrem|norsk-forsker", "Martin Olsen Schøyen|norsk-forsker", "Gerhard Henrik Armauer Hansen", "Svampebob Firkant", "Mobutu Sese Seko=The Guide", "Aleksandr Litvinenko|general", "Keiser Ruizong av Tang=Li Si"],
  forfatter: ["George Santayana|iberisk", "Miloš Forman|dramatiker", "Milos Forman|dramatiker", "Sokrates|antikk", "Thales|antikk", "Perikles|antikk", "Pytagoras|antikk", "Patrick av Irland|antikk", "Papa Ormisda|antikk", "Gelasius I|antikk", "Bent Larsen|dansk", "Fredrik Bajer|dansk", "Georg Nikolaus von Nissen|dansk", "Javier Milei|iberisk", "Guillermo del Toro|iberisk", "Cantinflas|iberisk", "høgnorsk", "Laleh|svensk", "Le Corbusier|tysk", "Paracelsus|tysk", "Charles Bukowski|tysk", "Ayumi Hamasaki|japansk", "Britt Ekland|svensk", "Maher Zain|svensk", "Hannes Alfvén|svensk", "Roald Dahl|norsk-lyriker", "Jostein Gaarder|norsk-lyriker", "Anne Carson|nordost", "Tuomas Holopainen|nordost", "Tomi Putaansuu|nordost", "Freddie Mercury|britisk", "Tycho Brahe|norsk-lyriker", "Johannes V. Jensen|norsk-lyriker"],
  mytologi: ["Melqart|engel", "Faravahar|engel", "fenghuang|japan", "Marduk|vann", "Sun Wukong|japan", "Marduk|engel", "Amaterasu|vann", "Nemesis|vann", "Izanami|vann", "Ganges - religiøs betydning|vann", "Sarasvati River|vann", "Neith|vann", "Kinesisk drage|vann", "Veles|vann", "Hellas' riksvåpen", "Danmarks riksvåpen", "Orcus|nordost", "Bal des Ardents", "Perchta|nordost", "Bigfoot|nordost", "Rübezahl|nordost", "finner|urfolk", "latviere|urfolk", "abkhaser|urfolk", "Arameere|urfolk", "Wayuu-folk|urfolk", "indianerreservat", "Tre systrer-metoden", "Arhuaco people|urfolk", "Zenúes|urfolk", "Mixe|urfolk", "Piaroa|urfolk", "Dot Lake Village", "Keiko|japan", "Nīlakantha dhāranī", "climate of ancient Rome", "Phu yak|engel", "Rangda|engel", "Kali|engel", "Boginka|engel", "Garabandal apparitions", "Prophecy of Seventy Weeks", "Smurl haunting", "Osculum infame", "Demonization", "Islamic exorcism", "Sanctuary of Saint Michael the Archangel", "djevelpakt", "Barranco de Badajoz", "Okinoshima|japan", "Aokigahara", "Himejiborgen", "Canis lupus hodophilax", "Putuo Shan", "Maya Codex of Mexico", "Vishnu|himmel", "Isis|himmel", "Uranos|himmel", "Eos|himmel", "Poseidon|himmel", "Hekate|himmel", "Ptah|himmel", "Nut|himmel", "Aither|himmel", "Njord|himmel", "Anemoi|himmel", "Pasifaë|himmel", "modergudinne", "El|himmel", "Pazuzu", "dragekongen|himmel", "Gud Fader", "Agion Pneuma", "muse", "Caelus|visdom", "Apollon|kjaerlighet", "Herakles|kjaerlighet", "Kronos|kjaerlighet", "Amon|kjaerlighet", "Saturn|kjaerlighet", "Sobek|kjaerlighet", "Enki|kjaerlighet", "Antinous|kjaerlighet", "Hachiman|kjaerlighet", "Svantevit|kjaerlighet", "Sun of May", "Lacandon people", "Tzotzil people", "San Bartolo", "moai", "Upolu", "Sao civilization", "elepaioer", "Mountains of Kong", "Mountains of the Moon", "Ascalapha odorata", "Lucy Lloyd", "Tian|himmel", "Mixcoatl|himmel", "Adroa|himmel", "Waaq|himmel", "Dagda|himmel", "Neith|himmel", "Cao Guojiu|visdom", "Mana", "Ingen Ryūki", "Lu Xun|kina", "Osiris|himmel", "Artemis|visdom"],
  begivenhet: ["Paris–Corrèze", "Classic Haribo", "Subida a Urkiola", "1", "DARPA Grand Challenge|robot", "Dyson|robot", "Cartesian coordinate robot|robot", "Martian Moons Exploration|robot", "Tier I|tennis", "Capture the Flag", "Yde Girl|kjentdyr", "Ardi|kjentdyr", "Manchester Mummy", "Zond 6", "Zond 7", "Brown Dog affair", "vokterhund", "Momoiro Clover Z", "grand slam-turnering", "Association of Tennis Professionals", "Women's Tennis Association", "Det internasjonale tennisforbundet", "Kategori:WTA-touren", "Fårehunder", "Chief Mouser to the Cabinet Office", "Rhinocerus", "ultraløp", "androide", "hestestridsvogn", "artefakt", "tidskapsel", "moselik", "runestein", "langskip", "knarr", "vikingskip", "Qumran|funn", "Ales stener|funn", "Shrine of the Book|funn", "South-pointing chariot|funn", "Buried Pyramid|funn", "Nisqually Indian Community", "Vinča symbols|funn", "SATOR AREPO TENET OPERA ROTAS", "Gram|funn", "opphavsrett", "ytringsfrihet", "varemerke", "monogami", "Russlands anneksjon av Krim i 2014", "Solvalla", "norsk kaldblodstraver", "Bosch|robot", "Magellan|robot", "Hermes|robot", "George|robot", "Toto|kjentdyr", "Eroticline Awards", "Donald Trump|kjentdyr", "Messi|kjentdyr", "PGA Catalunya Resort", "Superclasico de las Americas", "litteraturpris"],
  oy: ["Japan"],
  navn: ["Zlatko Dalić", "Valerij Karpin", "In Germany", "Due to rejection by many German fans", "Nationalelf . Whereas in foreign media", "Nedrykk", "Fart", "Turn", "Bandy", "Grus", "Gevir", "Sprint", "Kogge", "Lepra", "Country", "Jazz"],
  selskap: ["FC Carl Zeiss Jena|kamera", "Mr Price Group|sportsutstyr", "Bogotá Beer Company=BBC", "Victoria's Secret|sportsutstyr", "Giorgio Armani|sportsutstyr", "KTM|sportsutstyr", "Hugo Boss|sportsutstyr", "Reebok Stadium|sportsutstyr", "fotballsko|sportsutstyr", "Victorinox|sportsutstyr", "leggbeskytter|sportsutstyr", "Supreme|sportsutstyr", "tannbeskytter|sportsutstyr", "The Timberland Company|sportsutstyr", "Ralph Lauren Corporation|sportsutstyr", "Eaton Corporation|sportsutstyr", "Yokohama Rubber Company|sportsutstyr", "Moncler|sportsutstyr", "Gant|sportsutstyr", "Benelli|sportsutstyr", "Swoosh|sportsutstyr", "Steyr-Daimler-Puch|sportsutstyr", "Nike Air Max|sportsutstyr", "Air Force 1|sportsutstyr", "Adidas Etrusco Unico|sportsutstyr", "J. Barbour and Sons|sportsutstyr", "fotball|sportsutstyr", "Oniverse|sportsutstyr", "ECCO|sportsutstyr", "Puch|sportsutstyr", "VF Corporation|sportsutstyr", "Geox|sportsutstyr", "Sumitomo Rubber Industries|sportsutstyr", "Laurin & Klement|sportsutstyr", "Strawberry Shortcake|sportsutstyr", "MRF Tyres|sportsutstyr", "Stüssy|sportsutstyr", "Intimissimi|sportsutstyr", "Nike+iPod|sportsutstyr", "Newell Brands|sportsutstyr", "Adidas Superstar|sportsutstyr", "Nike Hoop Summit|sportsutstyr", "Tanfoglio|sportsutstyr", "Adidas Predator|sportsutstyr", "Akubra|sportsutstyr", "Furuno|sportsutstyr", "Nike Mag|sportsutstyr", "AlphaTauri|sportsutstyr", "Lee Cooper|sportsutstyr", "Adidas Stan Smith|sportsutstyr", "Celio|sportsutstyr", "Nautica|sportsutstyr", "Marina Auto Stadium|sportsutstyr", "Gottex|sportsutstyr", "Yeezy|sportsutstyr", "Moon Boot|sportsutstyr", "La Perla|sportsutstyr", "Eddie Bauer Holdings|sportsutstyr", "Juicy Couture|sportsutstyr", "Marina Rinaldi|sportsutstyr", "Andrew Christian|sportsutstyr", "Olin Corporation|sportsutstyr", "México.|sportsutstyr", "Kipling|sportsutstyr", "Cotton On Group|sportsutstyr", "Kickers|sportsutstyr", "Mitsubishi Chemical Corporation|sportsutstyr", "Zamboni Company|sportsutstyr", "LZR Racer|sportsutstyr", "FUBU|sportsutstyr", "Invicta|sportsutstyr", "ABC-Mart|sportsutstyr", "Rockport Company|sportsutstyr", "Bass Pro Shops|sportsutstyr", "Iconix Brand Group|sportsutstyr", "Jarden|sportsutstyr", "Vista Outdoor|sportsutstyr", "Ed Meier|sportsutstyr", "Iceberg|sportsutstyr", "Alexander Leutner & Co.|sportsutstyr", "Original Penguin|sportsutstyr", "PINKO|sportsutstyr", "Nike Free|sportsutstyr", "Zumiez|sportsutstyr", "Navico|sportsutstyr", "Nike Blazers|sportsutstyr", "Pink|sportsutstyr", "Yadea|sportsutstyr", "EBSCO Industries|sportsutstyr", "Reebok Human Rights Award|sportsutstyr", "Generation Adidas|sportsutstyr", "Driza-Bone|sportsutstyr", "Reebok Pump|sportsutstyr", "MEBEA|sportsutstyr", "Jolidon|sportsutstyr", "Macbeth Footwear|sportsutstyr", "Pentland Group|sportsutstyr", "Chuck Taylor All-Stars|sportsutstyr", "Snurfer|sportsutstyr", "Rog|sportsutstyr", "Lucky Brand Jeans|sportsutstyr", "Shinola Detroit|sportsutstyr", "Tommy Bahama|sportsutstyr", "Soap|sportsutstyr", "Affliction Clothing|sportsutstyr", "Foot Locker|sportsutstyr", "Sport-Saller|sportsutstyr", "Adidas Telstar|sportsutstyr", "Adidas Jabulani|sportsutstyr", "EssilorLuxottica|kamera", "Essilor|kamera", "blinkmikroskop|kamera", "Hoya Corporation|kamera", "European Pressphoto Agency|kamera", "ORWO|kamera", "Svema|kamera", "Yodobashi Camera|kamera", "CeWe|kamera", "Foma Bohemia|kamera", "Studio Harcourt|kamera", "Varilux|kamera", "Castro Camera|kamera", "China Lucky Film|kamera", "Efke|kamera", "Dixons Group|kamera", "Tasma|kamera", "Studio Biederer|kamera", "B&H Photo Video|kamera", "Noritsu|kamera", "Velbon|kamera", "Bic Camera|kamera", "Lehnert & Landrock|kamera", "Zink|kamera", "Hofatelier Elvira|kamera", "Carl-Zeiss-Stiftung|kamera", "MKF 6|kamera", "Hirox|kamera", "Stillfried & Andersen|kamera", "Elliott & Fry|kamera", "Gevacolor|kamera", "London Stereoscopic and Photographic Company|kamera", "Zeiss projector|kamera", "W. & D. Downey|kamera", "Sigma SA mount|kamera", "Bergger|kamera", "Fotomat|kamera", "Hindustan Photo Films|kamera", "Olympus scandal|kamera", "Kodak Alaris|kamera", "Azomureș|kamera", "Berlebach|kamera", "Transitions Optical|kamera", "Jessops|kamera", "Norelco|kamera", "Hill & Adamson|kamera", "Black Photo Corporation|kamera", "Bourne & Shepherd|kamera", "Burton Brothers|kamera", "Foster Grant|kamera", "Ritz Camera Centers|kamera", "Sommer and Behles|kamera", "William Eastman Palmer & Sons|kamera", "Šechtl and Voseček|kamera", "The Josef Sudek Studio|kamera", "Camera World|kamera", "Vargas Brothers Art Studio|kamera", "Deo Gratias Photo Studio|kamera", "Wothlytype|kamera", "Bedford Lemere & Co.|kamera", "Central Color|kamera", "Henry's|kamera", "Maco|kamera", "PhotoDisc|kamera", "Snappy Snaps|kamera", "Sunpak|kamera", "Tooton's|kamera", "Carl Zeiss SMT|kamera", "Harlip|kamera", "Johnstone|kamera", "Tyree Studio|kamera", "VisionDirect|kamera", "Zoomar|kamera", "Fengtai Photographic Studio|kamera", "Central Camera|kamera", "Gauvin & Gentzel|kamera", "Adorama|kamera", "Century Precision Optics|kamera", "Dutton & Michaels|kamera", "Fox Photo|kamera", "Slik Corporation|kamera", "Charles Frank Ltd|kamera", "Eyebuydirect|kamera", "Allen's of Tenby|kamera", "Vision Source|kamera", "Totalvision|kamera", "Photodom|kamera", "Pier59 Studios|kamera", "Ilford Photo|kamera", "Takumar|kamera", "Nikkor|kamera", "Zuiko|kamera", "Rokkor|kamera", "Fujinon|kamera", "Carl Zeiss Meditec|kamera", "Metz|kamera", "Hama|kamera", "Schneider Kreuznach|kamera", "Rodenstock GmbH|kamera", "Rodenstock Photo Optics|kamera", "Cooke Optics|kamera", "Sachtler|kamera", "Angénieux|kamera", "Meyer-Optik|kamera", "Taylor Hobson|kamera", "Tokina|kamera", "Tamron|kamera", "Samyang Optics|kamera", "Viltrox|kamera", "Kenko|kamera", "Soligor|kamera", "Venus Optics|kamera", "FILM Ferrania|kamera", "Ferrania Technologies S.p.A|kamera", "Doi|kamera", "Okaya Optical|kamera", "Pentax K|kamera", "Agfa-Gevaert|kamera", "Saski Baskonia|esport", "spillklan|esport", "Faceit|esport", "Eleague|esport", "WeMade Entertainment|esport", "Twin Galaxies|esport", "Esports Federation of Ukraine|esport", "Japan eNational football team|esport", "South Korea national esports team|esport", "Philippines national esports team|esport", "Philippines national MLBB team|esport", "Verstappen Sim Racing|esport", "Formula One Group|fransk", "Taj Hotels Resorts and Palaces|fransk", "Bravia|fransk", "DeNA|fransk", "McCormick & Company|fransk", "Olam Group Limited|fransk", "Chrysler Europe|fransk", "Carglass|fransk", "Cartoonito|fransk", "Jane's Information Group|fransk", "Quiksilver|fransk", "Birkinveske|fransk", "Nutri-score|fransk", "Petit-Beurre|fransk", "Plesio|fransk", "Bombardier Transportation|fransk", "Clear|fransk", "Monte Cristo|fransk", "John Lobb Bootmaker|fransk", "Coca-Cola Blak|fransk", "Blue Line|fransk", "Cif|fransk", "Actel|fransk", "Hamoud Boualem|fransk", "Auticon|fransk", "Atac|fransk", "Pike Place Fish Market|fransk", "Rohr|fransk", "Spiders|fransk", "Roulé|fransk", "Hine|fransk", "Chantilly porcelain|fransk", "Worth|fransk", "Kickers|fransk", "Raspberry Pi|kina-korea", "Shenzhen Bao'an internasjonale lufthavn|kina-korea", "Tata Daewoo Commercial Vehicle|kina-korea", "Esprit|kina-korea", "Cartoonito|kina-korea", "Alcatel|kina-korea", "Pandora Technogies|kina-korea", "3|kina-korea", "Kumon|kina-korea", "Naxos|kina-korea", "Lazard|kina-korea", "Girls Planet 999|kina-korea", "Google China|kina-korea", "Ubisoft Shanghai|kina-korea", "Disney Networks Group Asia Pacific|kina-korea", "Trinity Airways|kina-korea", "Kurzweil Music Systems|kina-korea", "Sapphire Technology|kina-korea", "Silk Road Fund|kina-korea", "Dagong Global Credit Rating|kina-korea", "CJ ENM Entertainment Division|kina-korea", "Den kinesiske østjernbanen|kina-korea", "MCI|lyd", "Wey|lastebil", "Jensen|lastebil", "General Dynamics|rom", "NSB Arkitektkontor|norsk-kollektiv", "NSB Kompetansesenter|norsk-kollektiv", "Oslo distrikt|norsk-kollektiv", "Sørlandets Slepebåtkompani|norsk-kollektiv", "Norsk Bane|norsk-kollektiv", "Norske jernbaneselskap|norsk-kollektiv", "Norsk Spisevognselskap|norsk-kollektiv", "Kurzgesagt|tysk", "Alfa Romeo|gammelbil", "Jeep|gammelbil", "Lancia|gammelbil", "Alpine|gammelbil", "Rolls-Royce Limited|gammelbil", "British Leyland Motor Corporation|gammelbil", "Brilliance China Auto|gammelbil", "Leyland Motors|gammelbil", "Aixam|gammelbil", "AM General|gammelbil", "MÁVAG|gammelbil", "Kreidler|gammelbil", "Pullman Palace Car Company|gammelbil", "Stellantis Europe|gammelbil", "Trojan-Tauranac Racing|gammelbil", "GAC Fiat Chrysler|gammelbil", "FCA Srbija|gammelbil", "Dennis Specialist Vehicles|gammelbil", "Officine Meccaniche|gammelbil", "Brough Superior|gammelbil", "Matchless|gammelbil", "Siemens AG|lyd", "Acer Inc.|lyd", "Micro-Star International|lyd", "BenQ|lyd", "Apacer Technology|lyd", "Aureal Semiconductor|lyd", "Palm Products GmbH|lyd", "konjakk|brennevin", "calvados|brennevin", "Limoncello|brennevin", "Sambuca|brennevin", "Pálinka|brennevin", "Kirschwasser|brennevin", "Crème de cassis|brennevin", "Eau de vie|brennevin", "Pommeau|brennevin", "Brandy de Jerez|brennevin", "Peruvian Pisco|brennevin", "Petite Champagne|brennevin", "Cyprus brandy|brennevin", "Damson gin|brennevin", "Chios Mastiha|brennevin", "Allasch|brennevin", "Barack|brennevin", "Poire Williams|brennevin", "Rosolio|brennevin", "Marillenschnaps|brennevin", "Guignolet|brennevin", "Xtabentún|brennevin", "Ponche crema|brennevin", "Cathedral of Rum|brennevin", "Cultural references to absinthe|brennevin", "Burrow Hill Cider Farm|brennevin", "Sassolino|brennevin", "Vespetrò|brennevin", "Vinjak|brennevin", "skotsk whisky|whisky", "whiskey sour|whisky", "Tennessee Whiskey|whisky", "Gibson L-5|instrument", "International Harvester strike of 1979–1980|traktor", "John Deere snowmobiles|traktor", "John Deere Powershift transmission|traktor", "M2 light tractor|traktor", "International Harvester Branch House|traktor", "SpaceX|fly", "Spyker|fly", "MiG Alley|fly", "Learjet 45|fly", "Virgin Galactic|fly", "Rocket Lab|fly", "Khrunichev State Research and Production Space Center|fly", "Progress State Research and Production Rocket Space Center|fly", "Martin-Baker|fly", "Ball Aerospace & Technologies|fly", "Verdenspostforeningen|post", "pakkeboks|post", "Aeroporti di Roma SpA|post", "Reich Postal Ministry|post", "Postal Union of the Americas|post", "European Conference of Postal and Telecommunications Administrations|post", "América Latina Logística|post", "DHL Packstation|post", "Small European Postal Administration Cooperation|post", "Ministry of Posts and Telecommunications|post", "Katoen Natie|post", "Sikorsky Aircraft Corporation|rom", "Hiller Aircraft Company|rom", "Aeronca|rom", "Terafab|rom", "LEON|rom", "Commercial Crew Program|rom", "Zhuque-2|rom", "Zhuque-3|rom", "Laplace-P|rom", "SpaceXAI|rom", "Shield AI|rom", "International Astronautical Congress|rom", "Swift Engineering|rom", "Abelprisen|forskning", "Kavliprisen|forskning", "forskningsinstitutt|forskning", "salernoskolen|forskning", "medical laboratory|forskning", "Spacelab|forskning", "Saint-Paul-lès-Durance|forskning", "Oslo Flaggfabrikk|norsk-klaer", "Tandberg|norsk-tele", "Nittedal jordstasjon|norsk-tele", "Televerkets forskningsinstitutt|norsk-tele", "Telenorsenteret|norsk-tele", "Telenoreksperten|norsk-tele", "VHF Data|norsk-tele", "NORSAT|norsk-tele", "DNA|norsk-tele", "MTU|norsk-tele", "Grenseløs kommunikasjon|norsk-tele", "Rema 1000|svensk", "Norrlandsoperan|svensk", "Vadstena slott|svensk", "Örbyhus Castle|svensk", "Kilereimvariator|svensk", "Drain Gang|svensk", "UFC Fight Night 153|svensk", "Auticon|svensk", "United Rentals|svensk", "Ytong|svensk", "Port of Halmstad|svensk", "FlixTrain|svensk", "Lazard|svensk", "Esso Motor Hotel|svensk", "Mapillary|svensk", "Hyundai Motor Company|tysk", "Sprite|tysk", "ASICS|tysk", "John Wiley & Sons|tysk", "Thalys|tysk", "Dunlop|tysk", "Television Broadcasts Limited|tysk", "railjet|tysk", "Lazard|tysk", "Sandoz|tysk", "InterSky|tysk", "Assimil|tysk", "Staatsbibliothek Bamberg|tysk", "Herzog August Bibliothek Wolfenbüttel|tysk", "Euronext|italiensk", "John Wiley & Sons|italiensk", "railjet|italiensk", "ÖBB Nightjet|italiensk", "Cartoonito|italiensk", "Always|italiensk", "École française de Rome|italiensk", "UHU|italiensk", "Reusch|italiensk", "Triumph|sykkel", "Riley|sykkel", "Ortlieb|sykkel", "Maskinfabriks-aktiebolaget Scania|sykkel", "Bell Sports|sykkel", "Velomotors|sykkel", "MEBEA|sykkel", "Ariel Motorcycles|sykkel", "Borile|sykkel", "NSU Motorenwerke|sykkel", "Aisin|lastebil", "Denso|lastebil", "Coventry Climax|lastebil", "Kyocera|verktoy", "Fortive|verktoy", "Hitachi Energy|verktoy", "Tungaloy Corporation|verktoy", "Sabatier|verktoy", "Bernard Krone Holding|verktoy", "John Wiley & Sons=New York", "John Wiley & Sons|japansk"],
  verdenssted: ["rakettskytefelt", "Norsk filminstitutt|norsk-museum", "Soufrière Hills|fjell-britisk", "Cordilleras Béticas|fjell-britisk", "Queen Mary's Peak|fjell-britisk", "Mount Usborne|fjell-britisk", "Mount Belinda|fjell-britisk", "Santa Maria Maggiore|tempel", "Heliopolis|tempel", "İzmit|ruinby", "E9 European long distance path|algarve", "Las Palmas|rakett", "Bibliotheca Gabriel García Márquez|bibliotek", "moai", "gravitasjonsbølgedetektor", "Library Genesis", "nasjonalbibliotek", "turisthytte", "omforeinte område", "omforent område", "Universitetets aula|norsk-anlegg", "Idrettsplassen|norsk-anlegg", "KNM Harald Haarfagre|norsk-anlegg", "KNM Tordenskjold|norsk-anlegg", "Camp Norway|norsk-anlegg", "Hjerkinn skytefelt|norsk-anlegg", "Miklagard Golf|norsk-leir", "Åker gård|norsk-leir", "Linnekleppen brannvakttårn|norsk-leir", "Bollmannsveien|norsk-leir", "Akkasætra|norsk-leir", "Marineholmen|norsk-leir", "Den Norske Fjellskolen Rondeheim", "Den Norske Fjellskole", "Musandam|emiratene", "Nahwa|emiratene", "Abu Musa|emiratene", "Fransk Marokko|marokko", "Spansk Marokko|marokko", "Balaklava|severdighet-russland", "Bazardüzü|severdighet-russland", "Kjempebuddhaen i Leshan|ruinby", "Menara Kuala Lumpur|observatorium", "BOOMERanG experiment|observatorium", "Lincoln Laboratory|observatorium", "Mount Lemmon Survey|observatorium", "Paris|pilegrim", "Ardbeg|severdighet-skottland", "Klungset leir", "The Leonardo|severdighet-sor-afrika", "Dødehavet|pilegrim", "Berlinmuren|pilegrim", "Gwadar Port", "Crypta Neapolitana|rute", "Argiletum|rute", "Philadelphion|rute", "Birralee International School", "Institutt for sammenliknende politikk", "Institutt for musikk", "Fakultet for biovitenskap og akvakultur", "Fakultet for samfunnsvitenskap", "Centre of Marine Resource Management", "Johnnie Walker|severdighet-skottland", "Prinds Christian Augusts Minde|sykehus", "Tronka|sykehus", "Batavia|severdighet-australia-nz", "Martin Luther King|severdighet-washington", "Temple of Debod|severdighet-egypt", "Rafah-overgangen", "Philadelphikorridoren", "USAs barriere mot Mexico", "365 Crete earthquake", "Gordonstoun|severdighet-skottland", "Europavei 05", "Europavei 18", "A1 road|severdighet-skottland", "Loarre Castle|kloster", "Zeyrek Mosque|kloster", "Trinità dei Monti|kloster", "Auberge de Castille|kloster", "moské", "Guptariket", "silke", "karavane", "Sweden Solar System", "Kongevei", "Albula Tunnel|fottur", "passerelle Léopold-Sédar-Senghor|fottur", "Watling Street|fottur", "Regelbau 638", "Norwegian Mobile Army Surgical Hospital", "Gïeleaernie|norsk-konserthall", "Institut français de Norvège", "Halti kvenkultursenter|norsk-konserthall", "Kvensk institutt|norsk-konserthall", "Granåsen skisenter|norsk-konserthall", "Briskeby gressbane|norsk-konserthall", "tyrkisk", "bosnisk", "Lazisk", "Ubykhisk", "Karakalpak", "Kurmanji", "Hermanos de las Escuelas Cristianas", "Konstantinopel"],
  artist: ["Hades|kpop", "Ike & Tina Turner|blues", "Roger Glover|blues", "Phil Lynott|blues", "Joe Walsh|blues", "Sabrina|afrikansk", "Bond|synth", "Shakira|spansk", "Ricky Martin|spansk", "Theo James|spansk", "Alejandro Amenábar|spansk", "Jesús Franco|spansk", "Kinto Sol|spansk", "Carlos Manuel de Céspedes d.e.|spansk", "Adelina Patti|spansk", "Kyle Alessandro|spansk", "Lupe Fuentes|spansk", "Andrés Calamaro|spansk", "Sebastián Yatra|spansk", "The Three Tenors|spansk", "Shirota Yuu|spansk", "Vicente Espinel|spansk", "Nathy Peluso|spansk", "Julio Peña|spansk", "Soledad Miranda|spansk", "Manu Ríos|spansk", "Berta Vázquez|spansk", "Natalia Oreiro|spansk", "Nicole Kidman|australsk", "Abbie Cornish|australsk", "Emily Browning|australsk", "Toni Collette|australsk", "Jesse Spencer|australsk", "Cecilia Cheung|australsk", "Oliver Sykes|australsk", "Ruby Rose|australsk", "Caitlin Stasey|australsk", "Craig Horner|australsk", "Sophie Lowe|australsk", "Donna Williams|australsk", "Wanda Wiłkomirska|australsk", "Wade Robson|australsk", "LSD|australsk", "Anusha Dandekar|australsk", "Shibani Dandekar|australsk", "Felix Mallard|australsk", "Cassi Thomson|australsk", "Robert Stigwood|australsk", "Gigi Edgley|australsk", "Dena Kaplan|australsk", "Avril Lavigne|fransk", "Albert Schweitzer|fransk", "Jean Gabin|fransk", "Emir Kusturica|fransk", "Arthur Rubinstein|fransk", "Adolphe Sax|fransk", "Varg Vikernes|fransk", "Demis Roussos|fransk", "Julie Delpy|fransk", "Gabriel Marcel|fransk", "Goran Bregović|fransk", "Carlos Gardel|fransk", "Grace Jones|fransk", "Golshifteh Farahani|fransk", "Deanna Durbin|fransk", "Lolo Ferrari|fransk", "Khatia Buniatishvili|fransk", "Agnès Jaoui|fransk", "Wanda Landowska|fransk", "Chiara Mastroianni|fransk", "Valérie Lemercier|fransk", "Sandrine Kiberlain|fransk", "Caterina Valente|fransk", "Pierre Brice|fransk", "Maria de Medeiros|fransk", "Nora Arnezeder|fransk", "Catherine Spaak|fransk", "Clara Morgane|fransk", "Christa Ludwig|fransk", "Annie Cordy|fransk", "Edita Pjekha|fransk", "Lili Damita|fransk", "Alison Moyet|fransk", "Fud Leclerc|fransk", "Aphrodite's Child|fransk", "Bertrand Bonello|fransk", "Natasha St-Pier|fransk", "Warda al-Jazairia|fransk", "Rokia Traoré|fransk", "Go-Jo|fransk", "Loalwa Braz|fransk", "Riccardo Cocciante|fransk", "Ivry Gitlis|fransk", "Philippe Léotard|fransk", "Damon Albarn|islandsk", "Marija Aljokhina|islandsk", "Eivør Pálsdóttir|islandsk", "Jón Gnarr|islandsk", "Islands symfoniorkester|islandsk", "Little Big|duo", "Smosh|duo", "Kalush|duo", "SunStroke Project|duo", "Cheech og Chong|duo", "Crash Test Dummies|duo", "G.R.L.|duo", "Outlandish|duo", "Alcest|duo", "Orfeus|ettnavn", "Twiggy|ettnavn", "Fernandel|ettnavn", "Terpandros|ettnavn", "Ziryâb|ettnavn", "Tyagaraja|ettnavn", "Freddie|ettnavn", "Akon|afrikansk", "Idris Elba|afrikansk", "Ludacris|afrikansk", "Troye Sivan|afrikansk", "Ciara|afrikansk", "Yannick Noah|afrikansk", "Hadise|afrikansk", "DJ Snake|afrikansk", "Aya Nakamura|afrikansk", "KSIOlajidebt|afrikansk", "Frida Boccara|afrikansk", "Gaitana|afrikansk", "Jessy Matador|afrikansk", "Natacha Atlas|afrikansk", "Concha Buika|afrikansk", "Genevieve Nnaji|afrikansk", "Akosua Busia|afrikansk", "Skepta|afrikansk", "Phil Ramone|afrikansk", "Black Thought|afrikansk", "Gérard Darmon|afrikansk", "Saba|afrikansk", "Raffi|afrikansk", "J.R. Rotem|afrikansk", "Hind Laroussi|afrikansk", "Faudel|afrikansk", "Najoua Belyzel|afrikansk", "Abd al Malik|afrikansk", "Omotola Jalade Ekeinde|afrikansk", "Juliet Ibrahim|afrikansk", "Zeudi Araya|afrikansk", "Herbert Macaulay|afrikansk", "Sheck Wes|afrikansk", "Carole Samaha|afrikansk", "Trevor Jones|afrikansk", "Dean Geyer|afrikansk", "Stella Damasus|afrikansk", "Odunlade Jonathan Adekola|afrikansk", "Leon Botha|afrikansk", "Yousra|afrikansk", "Muna|afrikansk", "Anoushka|afrikansk", "Bhumibol Adulyadej|blues", "Maha Vajiralongkorn|blues", "Sirikit av Thailand|blues", "Noemi|blues", "Leonor Watling|blues", "Yvonne De Carlo|blues", "Guy Marchand|blues", "Joseph Jackson|blues", "Alan Silvestri|blues", "Ahmet Ertegün|blues", "Freddie|blues", "Anoushka Shankar|blues", "Taio Cruz|blues", "Just 4 Fun|norsk-rock", "Bendik Singers|norsk-rock", "Adjágas|norsk-rock", "Gangnam Style|kpop", "KAJ|kpop", "Dr. Feelgood|synth", "Wet Wet Wet|synth", "The Saturdays|synth", "The Veronicas|synth", "Boris Grebensjtsjikov|reggae", "Johnny Clegg|reggae", "Tony Allen|reggae", "Tokio Hotel|punk", "13th Floor Elevators|punk", "Bush|punk", "Hawkwind|punk", "Bad Manners|synth", "Scandal|punk", "McFly|punk", "Lovebugs|britpop", "Lighthouse Family|britpop", "The Hoosiers|britpop", "Scouting for Girls|britpop", "The Housemartins|britpop", "Fools Garden|britpop", "Chris de Burgh|latin", "Tom Araya|latin", "Christine Dancke|norsk-rap", "Gunnar Greve|norsk-rap", "André Eriksen|norsk-rap", "Magdi Omar Ytreeide Abdelmaguid|norsk-rap", "Momoiro Clover Z|punk", "Exo|synth", "Bigbang|synth", "Little Big|punk", "Brainstorm|britpop", "Mumij Troll|britpop", "Wet Leg|britpop", "Zveri|britpop", "7B|britpop", "Kirk Douglas|soul", "Thalía|reggae", "Danny Elfman|reggae", "Elvis Costello|reggae", "Bruno Mars|motown", "Neil Young|motown", "Eivør Pálsdóttir|dansk", "Tom Tykwer|tysk", "John Lydon|irsk", "Maureen O'Hara|irsk", "Aphex Twin|irsk", "Tom Morello|irsk", "Post Malone|nordvest", "John Paul Jones|nordvest", "joik", "Eva Perón|latin", "Muffe", "Madcon|synth", "Jonny Jakobsen|dansk", "R.E.M.|punk", "The Specials|punk", "Prince=The Symbol", "Foo Fighters|metal", "Screaming Trees|metal", "The Beatles|metal", "Duran Duran|metal"],
  musiker: ["Dima Bilan|russisk-komponist", "Bob Marley|bassist", "Dima Bilan|russisk", "Justin Hinds|bassist", "Rokia Traoré|musikal", "Bob Marley|gitarist", "Courtney Love|gitarist", "Tommy Stinson|gitarist", "Ole Beich|gitarist", "Kenny Loggins|gitarist", "Gustavo Dudamel|fiolinist"],
  by: ["Pontevedra|middelhavet", "La Coruña|middelhavet", "Sant Martí|middelhavet", "Puerto de la Cruz|middelhavet", "Baalbek|middelhavet", "Bergama|middelhavet", "Frankfurt|hovedstad", "Houston|hovedstad", "Austin|hovedstad", "La Coruña|hovedstad", "Köln|hovedstad", "Rouen|hovedstad", "Brandenburg an der Havel|hovedstad", "Willemstad|hovedstad", "Sayda|hovedstad"],
  kunstner: ["Sven Hedin|nordisk", "Jukka Poika|nordisk", "Edward Emerson Barnard|fotograf", "Pablo Picasso|impresjonist", "Henri Matisse|impresjonist", "Piet Mondrian|impresjonist", "Robert Delaunay|impresjonist", "John William Waterhouse|impresjonist", "Raoul Dufy|impresjonist", "Mikhail Vrubel|impresjonist", "Karl Schmidt-Rottluff|impresjonist", "Jean Metzinger|impresjonist", "Albert Gleizes|impresjonist", "Wyndham Lewis|impresjonist", "Marcel Iancu|impresjonist", "Amadeo de Souza Cardoso|impresjonist", "Albert Anker|impresjonist", "Rudolf von Alt|impresjonist", "Viktor Madarász|impresjonist", "Octave Mirbeau|impresjonist", "Aino Kallas|impresjonist", "Lodewijk van Deyssel|impresjonist", "Alexandru Bogdan-Pitești|impresjonist", "Robert B. Sherman|impresjonist", "George Gallo|impresjonist", "Ten American Painters|impresjonist", "Theo van Gogh|nederlandsk", "De Stijl|nederlandsk", "Den gyldne tidsalder i nederlandsk malerkunst|nederlandsk", "Tidlig nederlandsk maleri|nederlandsk", "Haagse School|nederlandsk", "Utrecht-skolen|nederlandsk", "Hendrik Petrus Berlage|nederlandsk", "Titus van Rijn|nederlandsk", "Edgar P. Jacobs|nederlandsk", "Jijé|nederlandsk", "Louis Paul Boon|nederlandsk", "Adriaen de Vries|nederlandsk", "Jan Theuninck|nederlandsk", "Max Wolf|fotograf", "Sven Hedin|fotograf", "Constantin Brâncuși|fotograf", "Ernesto Sabato|latin", "Silvio Rodríguez|latin", "Johann Sebastian Bach", "Louis Kahn|amerikansk"],
  "norsk-sted": ["Elva|elv-nord", "Bekken|elv-nord", "Bekken|fjord-nord", "Fjell|fredrikstad-sarpsborg", "Sand|fredrikstad-sarpsborg", "Rød|fredrikstad-sarpsborg", "Strand|helgeland", "Strand|mjosa", "Ring|mjosa", "Gudbrandsdalen|helgeland", "Harstad|helgeland", "Kjelsås|fredrikstad-sarpsborg", "Danmark|mjosa", "Lillesand|strand", "Haugalandet|strand", "Nordkapp|sorlandskysten", "Rjukan|rondane-dovrefjell", "Malmø|sorlandskysten", "Bristol|jotunheimen", "Fjell|moss-rade", "Fjell|tonsberg-faerder", "Fjell|drammen", "Måne|hardangervidda", "Måne|rondane-dovrefjell", "Sand|asker", "Sand|baerum", "Sand|drammen", "Sand|larvik-sandefjord", "Sand|tonsberg-faerder", "Strand|sorlandskysten"],
  innsjo: ["Ancylussjøen", "Pearl Harbor", "Det gylne horn"],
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

// Two sources with one name would read each other's raw data (the gods of China got the people of China).
const kildenavn = new Map()
for (const [navn, k] of Object.entries(KILDER))
  for (const [kilde, hent] of Object.entries(k.raa)) {
    const andre = kildenavn.get(kilde)
    if (andre && andre[1] !== String(hent) && !/KILDER\./.test(String(hent))) throw new Error(`${kilde} er både i ${andre[0]} og ${navn}`)
    kildenavn.set(kilde, [navn, String(hent)])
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
  if (ROLLER[navn]) {
    const fil = path.join(RAA, `${navn}-rolle.json`)
    const hva = existsSync(fil) ? JSON.parse(readFileSync(fil, "utf8")) : {}
    rolle = { navn, samler: new Set() }
    k.lag(raa)
    const mangler = [...rolle.samler].filter((x) => !(x in hva))
    if (mangler.length) {
      const nye = await beskrivelser(Object.fromEntries(mangler.map((x) => [x, 1])))
      for (const x of mangler) hva[x] = nye[x] ?? ""
      writeFileSync(fil, JSON.stringify(hva))
    }
    rolle = { navn, hva }
  } else rolle = null
  const ut = rettet(navn, k.lag(raa))
  // One row per line, so a new fetch gives a readable diff.
  writeFileSync(path.join(rot, "features/spill/data/stegern-reserve", `${navn}.json`), `[\n${ut.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`)
  console.log(`${navn}: ${ut.length} rader`)
}
