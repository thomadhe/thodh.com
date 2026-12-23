import assert from "node:assert/strict"
import { test } from "node:test"
import { stegernDager } from "../features/spill/data/stegern"
import type { StegernSporsmal } from "../features/spill/data/stegern/typer"
import { leggTilDager } from "../features/spill/lib/dag"
import * as L from "../features/spill/lib/server/stegern-logikk"
import { nivaaFor } from "../features/spill/lib/server/stegern-reserve-bygg"
import { SLAG, slagFor, stedsform } from "../features/spill/lib/server/stegern-slag"
import { hoppDm, STEGERN_START } from "../features/spill/lib/stegern"

// The reserve: names of a kind of thing (stadiums, airports …) the server knows beyond the prompt's own list.

const alle = L.helBank.allePrompter!()
/** The prompts that ask for a kind. */
const prompter = (id: string) => alle.filter((s) => slagFor(s.tekst) === SLAG.findIndex((x) => x.id === id))
const forste = (id: string) => prompter(id)[0]
/** A date and number (6 is the final) whose prompt asks for the kind. */
function runde(id: string) {
  for (const [i, d] of stegernDager.entries()) {
    const nr = [...d.sporsmal, null, d.finale].findIndex((s) => s && slagFor(s.tekst) >= 0 && SLAG[slagFor(s.tekst)].id === id)
    if (nr >= 0) return { dato: leggTilDager(STEGERN_START, i), nr, s: nr === 6 ? d.finale : d.sporsmal[nr] }
  }
  throw new Error(`Ingen dag spør om ${id}`)
}
const dom = (s: StegernSporsmal, t: string, sprak: "no" | "en" = "no") => L.finnTreff(s, t, sprak)
const SPRAK = ["no", "en"] as const

test("6/7-stegern-reserve: hvert slag med navn treffer minst én ledetekst, og bare ledetekster som spør om akkurat det", () => {
  for (const slag of SLAG) assert.ok(prompter(slag.id).length, slag.id)
  // A narrower prompt must not get the whole kind.
  for (const t of ["Nevn en italiensk bilmodell", "Nevn et stadion i England", "Nevn en flyplass i USA", "Nevn en norsk artist"]) assert.equal(slagFor(t), -1, t)
})

test("6/7-stegern-reserve: et sted godtas bare der ledeteksten spør", () => {
  for (const sprak of SPRAK) {
    for (const [id, ja, nei] of [
      ["sted-lofoten", ["Raftsundet", "Sørland", "Vareid"], ["Alta", "Haugesund", "Sortland", "Elverum"]],
      ["sted-osterdalen", ["Atnbrua", "Nordre Osen"], ["Bodø", "Sørland", "Magnor", "Røros"]],
      ["sted-solor", ["Magnor", "Skotterud", "Vestmarka"], ["Elverum", "Stavanger", "Bodø"]],
      ["sted-grenland", ["Stridsklev"], ["Larvik"]],
      ["sted-stavanger", ["Boganes", "Dusavik"], ["Trondheim", "Bodø"]],
      ["sted-by-vestlandet", ["Kvernaland"], ["Oslo", "Hamar", "Bodø"]],
      ["sted-nordmore", ["Todalen", "Torvikbukt"], ["Ålesund", "Hamar", "Molde sentrum"]],
      ["sted-e6", ["Fauske", "Korgen"], ["Bergen", "Geilo", "Kristiansand"]],
      ["sted-e39-e18", ["Knarvik", "Vikeså"], ["Hammerfest", "Røros", "Geilo"]],
      ["sted-romerike", ["Rånåsfoss", "Bjørkelangen"], ["Hamar", "Drammen", "Bergen"]],
      ["sted-valdres", ["Ryfoss", "Bagn"], ["Geilo", "Lillehammer", "Voss"]],
      ["sted-tromso", ["Kroken", "Ersfjordbotn"], ["Bodø", "Alta", "Harstad"]],
      ["sted-gate-oslo", ["Hegdehaugsveien", "Toftes gate"], ["Torgallmenningen", "Champs-Élysées"]],
      ["sted-oy-oslofjorden", ["Lindøya", "Gressholmen"], ["Smøla", "Hitra", "Gotland"]],
      ["sted-by-sorlandet", ["Tvedestrand"], ["Oslo", "Bergen", "Hamar"]],
    ] as [string, string[], string[]][]) {
      for (const n of ja) assert.equal(dom(forste(id), n, sprak)?.vis, n, `${id}: ${n}`)
      for (const n of nei) assert.equal(dom(forste(id), n, sprak), null, `${id}: ${n}`)
    }
    // Farms named after everyday things are no answer, and no village is Unikum.
    for (const s of alle.filter((x) => slagFor(x.tekst) >= 0 && SLAG[slagFor(x.tekst)].data === "norsk-sted")) for (const t of ["hus", "hest", "gryte", "barn"]) assert.equal(dom(s, t, sprak), null, `${s.tekst}: ${t}`)
    const navn = forste("etternavn")
    for (const n of ["Husby", "Singh", "Mohamed"]) assert.ok(dom(navn, n, sprak), n)
    for (const n of ["Kari", "Smithson", "Norge"]) assert.equal(dom(navn, n, sprak), null, n)
  }
})

test("6/7-stegern-reserve: snevre ledetekster tar bare det som passer kravet", () => {
  for (const sprak of SPRAK) {
    for (const [id, ja, nei] of [
      ["verdenssted-severdighet-amsterdam", ["Allard Pierson", "Zuidas"], ["Louvre", "Colosseum"]],
      ["verdenssted-park-afrika", ["Tsavo West", "Ruaha"], ["Yellowstone", "Hardangervidda"]],
      ["verdenssted-fjell-afrika", ["Mount Meru", "Toubkal"], ["Mont Blanc", "Galdhøpiggen"]],
      ["person-kina", ["Zuo Zongtang", "Xu Guangqi"], ["Napoleon", "Oda Nobunaga"]],
      ["artist-kanadisk", ["Matthew Good", "Sarah Harmer"], ["Bruce Springsteen", "Kygo"]],
      ["artist-italiensk", ["Franco Battiato", "Gianna Nannini"], ["Shakira", "Kygo"]],
      ["selskap-finsk", ["Outotec", "Vaisala"], ["Volvo", "Toyota"]],
      ["selskap-japansk", ["Kikkoman", "Kirin"], ["Samsung", "Volvo"]],
      ["elv-amerika", ["Pilcomayo", "Marañón"], ["Donau", "Mekong", "Glomma"]],
      ["elv-asia", ["Kızılırmak", "Damodar"], ["Donau", "Nilen", "Glomma", "Mississippi"]],
      ["elv-afrika", ["Ruzizi", "Lualaba"], ["Donau", "Mekong", "Glomma"]],
      ["oy-storbritannia", ["Colonsay", "Lundy"], ["Gotland", "Kreta", "Irland"]],
      ["oy-ostersjoen", ["Naissaar", "Fejø"], ["Kreta", "Orust", "Skye", "Visingsö"]],
      ["oy-sverige", ["Resarö", "Kållandsö"], ["Bornholm", "Hitra", "Kreta"]],
      ["oy-kroatia", ["Šipan", "Žirje"], ["Kreta", "Capri", "Gotland"]],
      ["oy-italia", ["Montecristo", "Giglio"], ["Korfu", "Hvar", "Gotland"]],
      ["oy-makaronesia", ["Alegranza", "Corvo"], ["Mallorca", "Kreta", "Skye"]],
      ["oy-atlanterhavet", ["Surtsey", "Gough Island"], ["Kreta", "Bali", "Gotland", "Hvar"]],
      ["klubb-nederland", ["Telstar", "Roda JC"], ["Celtic", "Rosenborg", "Porto"]],
      ["klubb-england", ["Accrington Stanley", "Bury"], ["Arsenal", "Liverpool", "Celtic", "Rosenborg"]],
      ["klubb-tyrkia-hellas-russland", ["Göztepe", "Panionios"], ["Celtic", "Porto", "Ajax"]],
      ["klubb-frankrike", ["Guingamp", "Le Havre"], ["Ajax", "Porto", "Rosenborg"]],
      ["klubb-portugal", ["Belenenses", "Estoril"], ["Ajax", "Real Madrid", "Santos"]],
      ["klubb-brasil-argentina", ["Avaí", "Banfield"], ["Benfica", "Real Madrid", "Ajax"]],
      ["by-andalucia", ["Lepe", "Priego de Córdoba"], ["Barcelona", "Valencia", "Lisboa"]],
      ["by-ungarn-tsjekkia", ["Znojmo", "Baja"], ["Wien", "Bratislava", "Warszawa"]],
      ["by-bayern", ["Dachau", "Weilheim"], ["Berlin", "Stuttgart", "Salzburg"]],
      ["by-california", ["Lompoc", "Tulare"], ["Seattle", "Las Vegas", "Miami"]],
      ["by-florida", ["Ocala", "Deltona"], ["Atlanta", "Los Angeles", "Houston"]],
      ["by-russland", ["Tsjita", "Syktyvkar"], ["Kyiv", "Minsk", "Riga"]],
      ["by-england", ["Whitby", "Kettering"], ["Edinburgh", "Cardiff", "Dublin"]],
      ["by-skottland", ["Peebles", "Nairn"], ["London", "Belfast", "Manchester"]],
      ["by-irland", ["Mallow", "Ballina"], ["Edinburgh", "London", "Cardiff"]],
      ["by-toscana", ["Bibbiena", "Poppi"], ["Roma", "Milano", "Napoli"]],
      ["by-midtosten", ["Hamadan", "Taiz"], ["Aten", "Casablanca", "Delhi"]],
      ["by-balkan", ["Bitola", "Pleven"], ["Budapest", "Wien", "Roma"]],
      ["by-thailand-vietnam", ["Udon Thani", "Vinh"], ["Singapore", "Manila", "Jakarta"]],
      ["by-indonesia-filippinene", ["Pontianak", "Tacloban"], ["Bangkok", "Singapore", "Hanoi"]],
      ["elv-norge", ["Suldalslågen", "Gaula"], ["Donau", "Mississippi", "Torneträsk"]],
      ["elv-utenfor-europa", ["Pilcomayo", "Irtysj"], ["Donau", "Glomma", "Rhinen"]],
      ["klubb-spania", ["Real Unión", "Numancia"], ["Juventus", "Celtic", "Porto", "Rosenborg"]],
      ["klubb-tyskland", ["Preußen Münster", "Elversberg"], ["Ajax", "Barcelona", "Rapid Wien"]],
      ["klubb-skottland", ["Cove Rangers", "Montrose"], ["Arsenal", "Everton", "Celta Vigo"]],
      ["klubb-alpene", ["Westerlo", "Xamax", "Admira"], ["Ajax", "Lille", "Freiburg"]],
      ["severdighet-paris", ["Pont Neuf", "Conciergerie"], ["Big Ben", "Sagrada Familia", "Times Square"]],
      ["severdighet-new-york", ["Carnegie Hall"], ["Eiffeltårnet", "Big Ben"]],
      // Nobody goes to see an ordinary street or a tube station, and neither is a building.
      ["severdighet-oslo", ["Grusomhetens Teater", "Sagene kirke"], ["Sannergata", "Eiffeltårnet"]],
      ["bygning-oslo", ["Grusomhetens Teater", "Gimle kino"], ["Sannergata", "Ekraveien", "Eiffeltårnet"]],
      ["severdighet-london", ["Loftus Road"], ["Alperton", "Eiffeltårnet"]],
      ["severdighet-bergen", ["Nykirken", "Korskirken"], ["Nidarosdomen", "Eiffeltårnet"]],
      ["dyr-s", ["Småspove", "Splitterne"], ["Hund", "Løve", "Solsikke"]],
      ["dyr-b", ["Bøksanger", "Brølape"], ["Katt", "Løve", "Bjørk"]],
    ] as [string, string[], string[]][]) {
      for (const n of ja) assert.ok(dom(forste(id), n, sprak), `${sprak} ${id}: ${n}`)
      for (const n of nei) assert.equal(dom(forste(id), n, sprak), null, `${sprak} ${id}: ${n}`)
    }
  }
})

test("6/7-stegern-reserve: tydelig gale svar på navnespørsmål avvises", () => {
  for (const sprak of SPRAK) {
    for (const [id, nei] of [
      ["museum", ["museum", "Eiffeltårnet", "Oslo"]],
      ["slott", ["slott", "Stortinget", "Norge"]],
      ["kanal", ["kanal", "NRK", "Glomma"]],
      ["foss", ["foss", "Glomma", "Galdhøpiggen"]],
      ["fjellkjede", ["fjell", "Galdhøpiggen", "Norge"]],
      ["oygruppe", ["øy", "Jamaica", "Oslo"]],
      ["skip", ["skip", "båt", "Hurtigruten"]],
      ["flyselskap", ["fly", "Boeing", "Oslo"]],
      ["flytype", ["fly", "Boeing", "Airbus"]],
      ["romfartoy", ["rakett", "NASA", "USA"]],
      // One genre tag among many is not enough: Wikidata has some EDM on Justin Bieber and some jazz on Madonna.
      ["elektronisk-artist", ["Justin Bieber", "Rihanna", "Céline Dion"]],
      ["jazzmusiker", ["Madonna", "Prince", "Christina Aguilera"]],
      ["countryartist", ["band", "Alexander Rybak"]],
      ["rapper", ["Jennifer Lopez", "Ed Sheeran", "David Bowie"]],
      ["magasin", ["magasin", "TV 2"]],
      ["bokser", ["Magnus Carlsen", "Ole Einar Bjørndalen"]],
      ["tennisspiller", ["Lionel Messi", "Magnus Carlsen"]],
      ["golfspiller", ["Lionel Messi", "Petter Northug"]],
      ["norsk-handballspiller", ["Petter Northug", "Mikkel Hansen"]],
      ["utenlandsk-fotballspiller", ["Erling Haaland", "Magnus Carlsen"]],
      ["eplesort", ["eple", "Banan", "Pære"]],
      // Wikidata calls these physicists, chemists and so on too.
      ["fysiker", ["Goethe", "Immanuel Kant", "Anton van Leeuwenhoek", "Magnus Carlsen"]],
      ["kjemiker", ["Jokeren", "Dolph Lundgren", "Barbara McClintock"]],
      ["matematiker", ["Professor Moriarty", "Karl Popper", "Petter Northug"]],
      ["biolog", ["Charles Dickens", "Paul Walker", "Thom Yorke"]],
      ["polfarer", ["Nansenpass", "Petter Northug", "Neil Armstrong"]],
      ["tegneserieskaper", ["Donald Duck", "Magnus Carlsen", "Henrik Ibsen"]],
      ["artist-metal", ["The Beatles", "Foo Fighters", "Alexander Rybak"]],
      ["artist-norsk-metal", ["Metallica", "a-ha", "Kygo"]],
      ["artist-britisk", ["Bruce Springsteen", "Sigrid"]],
      ["person-general", ["Aleksandr Litvinenko", "Petter Northug"]],
      ["person-spion", ["James Bond", "Austin Powers"]],
      ["person-psykolog", ["Buddha", "Petter Northug"]],
      ["person-data", ["Donald Trump", "Kim Il-sung"]],
      ["person-feminist", ["Gerhard Armauer Hansen", "Donald Trump"]],
      ["person-kokk", ["Petter Northug", "kokk"]],
      ["verdenssted-tarn", ["tårn", "Glomma"]],
      ["verdenssted-severdighet-tyrkia", ["Konstantinopel", "tyrkisk"]],
      ["verdenssted-severdighet-amsterdam", ["Eiffeltårnet", "Oslo", "Spaklerweg"]],
      ["selskap-mat", ["melk", "fisk", "tomat", "BBC"]],
      ["selskap-leketoy", ["sjakk", "backgammon"]],
      ["selskap-vin", ["rødvin", "chianti"]],
      ["selskap-sport", ["voks", "Oslo"]],
      ["selskap-britisk", ["New York", "Royal Society", "Volvo"]],
      ["selskap-dansk", ["7-Eleven", "Brøndby IF"]],
      ["selskap-spill", ["ETH Zürich", "Magnus Carlsen"]],
      ["navn-klubb", ["Bergen", "Norge", "Oslo", "Sverige"]],
      ["navn-idrett", ["Sleepy Joe", "Queen of Crime"]],
      ["navn-derby", ["Mesterligafinalen", "UEFA Super Cup"]],
      ["svommer", ["Petter Northug", "Magnus Carlsen", "svømmer"]],
      // Not the Jura, the Black Forest or Norway.
      ["fjell", ["Galdhøpiggen", "Feldberg", "Chasseral", "Etna", "fjell"]],
      // Zoos are no parks.
      ["park", ["San Diego Zoo", "park"]],
      ["grotte", ["Galdhøpiggen", "Eiffeltårnet", "grotte"]],
      ["kirke", ["kirke", "London", "New York", "Eiffeltårnet", "Den blå moské"]],
      ["plass", ["plass", "Eiffeltårnet", "Oslo"]],
      ["gate", ["gate", "E6", "Eiffeltårnet"]],
      ["skyskraper", ["bygning", "Eiffeltårnet", "Oslo"]],
      ["universitet", ["skole", "Galtvort", "Norge"]],
      ["vokalgruppe", ["Metallica", "Beyoncé", "Coldplay"]],
      ["ishockeyspiller", ["Petter Northug", "Lionel Messi", "Magnus Carlsen"]],
      ["fotballtrener", ["Magnus Carlsen", "Petter Northug", "trener"]],
      ["basketballspiller", ["Lionel Messi", "Petter Northug", "Michael Phelps"]],
    ] as [string, string[]][]) for (const n of nei) assert.equal(dom(forste(id), n, sprak), null, `${sprak} ${id}: ${n}`)
  }
})

test("6/7-stegern-reserve: et navn i reserven er seg selv, ikke en skrivefeil av et annet navn på lista", () => {
  for (const sprak of SPRAK) {
    for (const s of prompter("stadion")) {
      const malmo = dom(s, "Malmö Stadion", sprak)
      assert.equal(malmo?.vis, "Malmö Stadion", s.tekst)
    }
    assert.equal(dom(forste("norsk-dal"), "Tylldalen", sprak)?.vis, "Tylldalen")
    assert.equal(dom(forste("norsk-fotballspiller"), "Harald Berg", sprak)?.vis, "Harald Berg")
  }
})

test("6/7-stegern-reserve: kortformer gir svaret på lista med svarets nivå", () => {
  for (const sprak of SPRAK) {
    for (const [id, kort, helt] of [
      ["flyplass", "Bodø", "Bodø lufthavn"],
      ["bilmodell", "Polo", "Volkswagen Polo"],
      ["bilmodell", "911", "Porsche 911"],
      ["bilmodell", "XC90", "Volvo XC90"],
    ]) {
      const [a, b] = [dom(forste(id), kort, sprak), dom(forste(id), helt, sprak)]
      assert.ok(a && a.i !== null, kort)
      assert.deepEqual(a, b, kort)
    }
    // A make is no model, and a club is its ground only where the list says so.
    assert.equal(dom(alle.find((s) => s.tekst === "Nevn et kjent stadion")!, "Brann", sprak), null)
    for (const t of ["Volvo", "Toyota", "motor"]) assert.equal(dom(forste("bilmodell"), t, sprak), null, t)
  }
})

test("6/7-stegern-reserve: en kirke, en plass og et universitet kjennes igjen slik man sier dem på norsk", () => {
  for (const sprak of SPRAK) {
    for (const [id, former] of [
      ["kirke", ["Vituskatedralen", "St. Vitus-katedralen"]],
      ["kirke", ["Exeter", "domkirken i Exeter", "Exeterkatedralen", "Exeter Cathedral"]],
      ["plass", ["Bastilleplassen", "Place de la Bastille"]],
      ["universitet", ["Leeds", "Universitetet i Leeds", "University of Leeds"]],
    ] as [string, string[]][]) {
      const svar = former.map((n) => dom(forste(id), n, sprak))
      for (const [i, n] of former.entries()) assert.ok(svar[i] && svar[i]!.vis === svar[0]!.vis, `${sprak} ${id}: ${n}`)
    }
    // A parish church is not its town.
    assert.equal(dom(forste("kirke"), "Røros", sprak), null)
  }
})

test("6/7-stegern-reserve: en kortform flere svar deler, går til det håndskrevne svaret eller til ingen av dem", () => {
  const s = (svar: string): StegernSporsmal => ({ ...forste("bilmodell"), svar })
  assert.equal(dom(s("Opel Zyxa|Ford Zyxa|Fiat Uno|Fiat Ducato|Fiat Doblo"), "Zyxa"), null)
  assert.equal(dom(s("Opel Zyxa|Ford Fiesta|Fiat Uno|Fiat Ducato|Fiat Doblo"), "Zyxa")?.vis, "Opel Zyxa")
})

test("6/7-stegern-reserve: en annen skrivemåte av et sted på lista er det samme stedet", () => {
  for (const [a, b] of [["Oldervik", "Oldervika"], ["Nakholmen", "Nakkholmen"], ["Trøym", "Trøim"], ["Kverneland", "Kvernaland"], ["Vågslid", "Vågsli"], ["Møvik", "Møvig"], ["Vengsøya", "Vengsøy"]]) assert.equal(stedsform(L.normaliser(a)), stedsform(L.normaliser(b)), `${a} og ${b}`)
  for (const [a, b] of [["Haga", "Hagan"], ["Sand", "Sande"], ["Berg", "Berge"], ["Strøm", "Strømmen"], ["Moen", "Mo"], ["Nes", "Neset"]]) assert.notEqual(stedsform(L.normaliser(a)), stedsform(L.normaliser(b)), `${a} og ${b}`)
  const s = prompter("sted-tromso")[0]
  assert.equal(L.finnTreff(s, "Oldervika")?.vis, "Oldervik")
})

test("6/7-stegern-reserve: et reservenavn for et svar på lista får aldri egne poeng", () => {
  // Every reserve name that shares a key with a list answer is that answer.
  const feil: string[] = []
  const perSlag = SLAG.map((x) => prompter(x.id))
  for (const [k, poster] of L.reserve()) {
    for (const [slag, vis, , lista] of poster) {
      if (!lista) continue
      for (const s of perSlag[slag]) {
        if (!lista.split(" ").some((x) => L.oppgave(s, "no").indeks.has(x))) continue
        if (dom(s, k)?.i === null) feil.push(`${s.tekst}: ${k} (${vis})`)
      }
    }
  }
  assert.deepEqual(feil, [])
})

test("6/7-stegern-reserve: ord lista har som gale (nei), avvises fortsatt, også med et annet navn", () => {
  const nei = (x?: string) => (x ?? "").split(",").map((n) => n.trim()).filter(Boolean)
  let andreNavn = 0
  // The reserve's other names for something a list says itself, by kind: [name, what the list calls it].
  const perSlag = new Map<number, [string, string[]][]>()
  for (const [k, poster] of L.reserve()) for (const [slag, , , lista] of poster) if (lista) perSlag.set(slag, [...(perSlag.get(slag) ?? []), [k, lista.split(" ")]])
  for (const s of alle.filter((x) => slagFor(x.tekst) >= 0)) {
    const sperret = new Set([...nei(s.nei), ...nei(L.engelskFor(s)?.nei)].map(L.normaliser))
    for (const n of nei(s.nei)) assert.equal(dom(s, n), null, `${s.tekst}: ${n}`)
    for (const [k, lista] of perSlag.get(slagFor(s.tekst)) ?? []) {
      if (!lista.some((x) => sperret.has(x)) || L.finnSvar(s, k) !== null) continue
      andreNavn++
      assert.equal(dom(s, k), null, `${s.tekst}: ${k}`)
    }
  }
  assert.ok(andreNavn > 0)
})

test("6/7-stegern-reserve: tydelig gale svar avvises", () => {
  for (const sprak of SPRAK) {
    for (const s of prompter("norsk-selskap")) for (const t of ["Toyota", "Coca-Cola", "IKEA", "Volvo", "Reuters", "DHL"]) assert.equal(dom(s, t, sprak), null, `${s.tekst}: ${t}`)
    for (const s of prompter("stadion")) for (const t of ["Stortinget", "tribune", "Oslo"]) assert.equal(dom(s, t, sprak), null, `${s.tekst}: ${t}`)
    for (const s of prompter("flyplass")) for (const t of ["Norge", "Monaco", "terminal"]) assert.equal(dom(s, t, sprak), null, `${s.tekst}: ${t}`)
  }
  for (const s of alle.filter((x) => /fiske|hull|stranda/.test(x.tekst))) assert.notEqual(dom(s, "hav")?.vis, "håv", s.tekst)
  assert.ok(alle.some((s) => dom(s, "håv")?.vis === "håv"))
})

test("6/7-stegern-reserve: bare lite kjente navn banken ikke nevner ellers, er Unikum", () => {
  const slag = SLAG.find((x) => x.id === "stadion")!
  assert.equal(nivaaFor(slag, slag.nivaa.snedig, false), 3)
  assert.equal(nivaaFor(slag, slag.nivaa.sjelden!, false), 4)
  assert.equal(nivaaFor(slag, 0, false), 5)
  assert.equal(nivaaFor(slag, 0, true), 4)
  // Wikipedia does not say how known a valley or a firm is in Norway.
  for (const id of ["norsk-dal", "norsk-selskap", "sted-fosen", "etternavn"]) assert.equal(nivaaFor(SLAG.find((x) => x.id === id)!, 0, false), 4, id)
})

test("6/7-stegern-reserve: dagens spill, duellen, rettelser og «Mente du» er enige", () => {
  const { dato, nr } = runde("bilmodell")
  assert.ok(nr < 5)
  for (const sprak of SPRAK) {
    const v = L.vurderSvar(dato, nr, "Chrysler PT Cruiser", sprak)
    assert.ok(v.nivaa > 0)
    assert.deepEqual(L.forslagFor(dato, nr, "Chrysler PT Cruiser", sprak), [])
    const duell = L.stegernDuellDom({ kode: "BCDF", runde: 0, i: 0, dato, nr, id: "a", svar: "Chrysler PT Cruiser", sprak }).vurdering
    assert.equal(duell.nivaa, v.nivaa)
    assert.equal(duell.treff, v.treff)
    // An answer turned away before the reserve came gets its jump.
    const dm = { [String(nr)]: hoppDm(0) }
    const lagret = { nr, svar: "Polo", kvittering: L.kvittering(dato, nr, "Polo") }
    const polo = L.vurderSvar(dato, nr, "Polo", sprak).nivaa
    assert.ok(polo > 0)
    assert.equal(L.rettHopp(dato, dm, [lagret], sprak).dm[String(nr)], hoppDm(polo))
    assert.equal(L.rettAvviste(dato, dm, { [String(nr)]: ["motor", "Polo"] }, sprak).dm[String(nr)], hoppDm(polo))
  }
})

test("6/7-stegern-reserve: finalen bruker den også", () => {
  const { dato, s } = [...stegernDager.entries()].filter(([, d]) => slagFor(d.finale.tekst) >= 0).map(([i, d]) => ({ dato: leggTilDager(STEGERN_START, i), s: d.finale }))[0]
  const slag = slagFor(s.tekst)
  const [k] = [...L.reserve()].find(([k, p]) => p.some((x) => x[0] === slag && !x[3]) && dom(s, k)?.i === null)!
  assert.ok(L.vurderSvar(dato, 6, k).nivaa >= 3)
  assert.equal(L.rettAvviste(dato, { 6: hoppDm(0, true) }, { 6: [k] }).endret.length, 1)
})

test("6/7-stegern: en sammensetning av et rimord på lista rimer også, men er aldri Unikum", () => {
  const sp = (rim: string) => stegernDager.flatMap((d) => [...d.sporsmal, d.finale]).find((s) => s.tekst === `Nevn et ord som rimer på «${rim}»`)!
  const katt = sp("katt")
  const sno = sp("snø")
  for (const [s, svar] of [[katt, "trikkerabatt"], [katt, "Aftenskatt"], [sno, "kjøttkø"]] as const) {
    const t = dom(s, svar)
    assert.equal(t?.vis, svar.toLowerCase())
    assert.equal(t?.nivaa, 4)
  }
  // Not a known first part, another ending, another letter, or a word the prompt has as wrong.
  for (const [s, svar] of [[katt, "blablanatt"], [katt, "moderat"], [katt, "katten"], [sno, "disko"], [sno, "nysnø"]] as const) assert.equal(dom(s, svar), null, svar)
  assert.equal(dom(katt, "hatt")?.nivaa, 1)
})
