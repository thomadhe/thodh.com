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
      ["mytologi-vann", ["Styx", "Okeanidene"], ["Jesus", "Donald Duck", "Tor"]],
      ["verdenssted-kypros-malta", ["Tsáda", "Khirokitia"], ["Middelhavet", "Rhodos", "Glomma"]],
      ["sted-elv-nord", ["Tenna", "Åmøya"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["idrettsutover-norsk-syklist", ["Fred Anton Maier", "Roald Aas"], ["Magnus Carlsen", "Jens Stoltenberg", "Oslo"]],
      ["mytologi-urfolk", ["First Nations", "Amerikanske urfolk og stammefolk"], ["Vikinger", "Donald Duck", "Oslo"]],
      ["sted-nordhordland", ["Auso", "Austgulfjorden"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["verdenssted-algarve", ["Estádio Algarve", "Santa Cruz"], ["Jens Stoltenberg", "Toyota", "Glomma"]],
      ["musiker-russisk-komponist", ["Valerij Leontjev", "Alla Pugatsjova"], ["Magnus Carlsen", "Henrik Ibsen", "gitar"]],
      ["verdenssted-emiratene", ["Emiratet Umm al-Qaiwain", "Abu Dhabi internasjonale lufthavn"], ["Jens Stoltenberg", "Toyota", "Glomma"]],
      ["musiker-musikal", ["Quincy Jones", "Philip Glass"], ["Magnus Carlsen", "Henrik Ibsen", "gitar"]],
      ["sted-fredrikstad-sarpsborg", ["Asbjørnåsen", "Bakke"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["verdenssted-marokko", ["Gibraltarstredet", "Alboransjøen"], ["Jens Stoltenberg", "Toyota", "Glomma"]],
      ["person-motstand", ["John Lyng", "Kjell Askildsen"], ["Donald Duck", "Magnus Carlsen", "Oslo"]],
      ["musiker-bassist", ["Prince", "Brian Wilson"], ["Magnus Carlsen", "Henrik Ibsen", "gitar"]],
      ["sted-oy-nordland", ["Sjurdøya", "Aktarøya"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["kunstner-nordisk", ["Alvar Aalto", "Camille Pissarro"], ["Edvard Munch", "Elvis Presley", "Paris"]],
      ["verdenssted-rakett", ["Wallops Flight Facility", "Palmachim Airbase"], ["Jens Stoltenberg", "Toyota", "Glomma"]],
      ["idrettsutover-manutd", ["Darron Gibson", "Ron-Robert Zieler"], ["Magnus Carlsen", "Jens Stoltenberg", "Oslo"]],
      ["mytologi-japan", ["Månekaninen", "Japanese dragon"], ["Odin", "Jesus", "Donald Duck"]],
      ["sted-helgeland", ["Råsa", "Sjuløya"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["elv-sor-europa", ["Valira", "Jalòn"], ["Rhône", "Amazonas", "Mississippi"]],
      ["idrettsutover-norsk-skiskytter", ["Einar Hedegart", "Linda Grubben"], ["Magdalena Forsberg", "Magnus Carlsen", "Oslo"]],
      ["artist-norsk-rock", ["Leaves’ Eyes", "Windir"], ["Edvard Grieg", "Metallica", "Oslo"]],
      ["verdenssted-bibliotek", ["National Library of Australia", "National Library of the Czech Republic"], ["Mandal", "Wikipedia", "Glomma"]],
      ["selskap-fransk", ["Groupe PSA", "Euronext"], ["Eiffeltårnet", "Jens Stoltenberg", "Glomma"]],
      ["verdenssted-norsk-fengsel", ["Ulven interneringsleir", "Bardufoss concentration camp"], ["Jens Stoltenberg", "Toyota", "Glomma"]],
      ["verdenssted-kanari", ["Arafo", "Valsequillo de Gran Canaria"], ["Jens Stoltenberg", "Toyota", "Glomma"]],
      ["artist-kpop", ["Sulli", "Goo Ha-ra"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["verdenssted-norsk-anlegg", ["Bryne Stadion", "AKA Arena"], ["Hamar", "Anfield", "Glomma"]],
      ["mytologi-engel", ["Munkar and Nakir", "Putana"], ["Odin", "Jesus", "Donald Duck"]],
      ["kunstner-impresjonist", ["Henri Fantin-Latour", "Zinaïda Serebriakova"], ["Edvard Munch", "Elvis Presley", "Paris"]],
      ["sted-oy-vestland", ["Agasyster", "Agasystra"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["elv-frankrike", ["Segre", "Semois"], ["Themsen", "Amazonas", "Mississippi"]],
      ["artist-fransk", ["Jeanne Moreau", "Fernandel"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["idrettsutover-dart", ["Daniel Larsson", "Robert Wagner"], ["Magnus Carlsen", "Jens Stoltenberg", "Oslo"]],
      ["sted-ofoten", ["Alpøya", "Auster-Oksøya"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["selskap-esport", ["Hangzhou Spark", "París Saint-Germain eSports"], ["Eiffeltårnet", "Jens Stoltenberg", "Glomma"]],
      ["sted-fjord-nord", ["Ánddavierddas", "Adamsfjord"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["verdenssted-severdighet-russland", ["Kertsjbroen", "Struves meridianbue"], ["Jens Stoltenberg", "Toyota", "Glomma"]],
      ["artist-finsk", ["Jukka Nevalainen", "Tomi Putaansuu"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["kunstner-nederlandsk", ["Lawrence Alma-Tadema", "Henry van de Velde"], ["Edvard Munch", "Elvis Presley", "Paris"]],
      ["idrettsutover-svensk", ["Viktor Claesson", "Albin Ekdal"], ["Magnus Carlsen", "Jens Stoltenberg", "Oslo"]],
      ["verdenssted-severdighet-san-francisco", ["Presidio of San Francisco", "555 California Street"], ["Jens Stoltenberg", "Toyota", "Glomma"]],
      ["sted-ringerike-hole", ["Høgfjellet", "Kinn"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["artist-duo", ["Ha*Ash", "LMFAO"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["mytologi-nordost", ["bogatyr", "Mavka"], ["Odin", "Jesus", "Donald Duck"]],
      ["verdenssted-norsk-museum", ["Vigelandsanlegget", "Oscarsborg festning"], ["Jens Stoltenberg", "Toyota", "Glomma"]],
      ["verdenssted-fjell-britisk", ["Grampian-fjellene", "Wicklowfjellene"], ["Mont Blanc", "Kilimanjaro", "Glomma"]],
      ["artist-islandsk", ["Ari Ólafsson", "Pollapönk"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["forfatter-dansk", ["William Heinesen", "Bjørn Lomborg"], ["Henrik Ibsen", "Ernest Hemingway", "Hamlet"]],
      ["sted-voss", ["Dalane", "Geilane"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["verdenssted-mallorca", ["Mallorca", "Son Sant Joan lufthavn"], ["Jens Stoltenberg", "Toyota", "Glomma"]],
      ["idrettsutover-snooker", ["Robert Milkins", "Martin Gould"], ["Magnus Carlsen", "Jens Stoltenberg", "Oslo"]],
      ["artist-australsk", ["Hugh Jackman", "Michael Balzary"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["forfatter-antikk", ["Hypatia", "Anaxagoras"], ["Henrik Ibsen", "Ernest Hemingway", "Hamlet"]],
      ["verdenssted-severdighet-istanbul", ["Fatih Sultan Mehmet Bridge", "Sokollu Mehmed Pasha I Mosque"], ["Jens Stoltenberg", "Toyota", "Glomma"]],
      ["artist-afrikansk", ["RedOne", "Stella Mwangi"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["verdenssted-observatorium", ["Şamaxı astrofysiske observatorium", "Amundsen-Scott"], ["Stonehenge", "Eiffeltårnet", "Glomma"]],
      ["person-roma", ["Klemens I", "Tertullianus"], ["Donald Duck", "Magnus Carlsen", "Hypatia"]],
      ["forfatter-iberisk", ["Jacinto Benavente", "Joan Fuster"], ["Henrik Ibsen", "Ernest Hemingway", "Hamlet"]],
      ["verdenssted-norsk-leir", ["Christiansholm festning", "Hegra festning"], ["Jens Stoltenberg", "Toyota", "Glomma"]],
      ["verdenssted-severdighet-venezia", ["Ca' Foscari", "Portrait of the Four Tetrarchs"], ["Jens Stoltenberg", "Toyota", "Glomma"]],
      ["verdenssted-dyrepark", ["Pombia Safari Park", "California Academy of Sciences"], ["Jens Stoltenberg", "Toyota", "Glomma"]],
      ["forfatter-dramatiker", ["Voltaire", "Miguel de Cervantes"], ["Magnus Carlsen", "Donald Duck", "Hamlet"]],
      ["idrettsutover-finsk", ["Niklas Moisander", "Petri Pasanen"], ["Nico Rosberg", "Magnus Carlsen", "Oslo"]],
      ["verdenssted-norsk-hytte", ["Lordehytta", "Vetti"], ["Jens Stoltenberg", "Toyota", "Glomma"]],
      ["verdenssted-severdighet-wien", ["Alsergrund", "Hietzing"], ["Jens Stoltenberg", "Toyota", "Glomma"]],
      ["selskap-kina-korea", ["Fila", "BBK Electronics"], ["Eiffeltårnet", "Jens Stoltenberg", "Glomma"]],
      ["artist-spansk", ["Carmen Amaya", "María Isabel López"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["oy-tysk-nederlandsk", ["Memmert", "Rottumerplaat"], ["Madagaskar", "Mallorca", "Tokyo"]],
      ["sted-mjosa", ["Kråkholmen", "Myra"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["selskap-kamera", ["JVC", "Sanyo Electric Co."], ["Eiffeltårnet", "Jens Stoltenberg", "Glomma"]],
      ["selskap-sportsutstyr", ["Decathlon", "Fitbit"], ["Eiffeltårnet", "Jens Stoltenberg", "Glomma"]],
      ["verdenssted-nasjonalpark", ["Comoé nasjonalpark", "Keoladeo nasjonalpark"], ["Rondane", "Disneyland", "Glomma"]],
      ["artist-blues", ["Mick Jagger", "Joe Cocker"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["person-spillskaper", ["Jeff Kinney", "Don Bluth"], ["Donald Duck", "Magnus Carlsen", "Oslo"]],
      ["verdenssted-tempel", ["Brihadisjvara-tempelet", "Jameh Mosque of Isfahan"], ["Santa Maria Maggiore", "Eiffeltårnet", "Glomma"]],
      ["innsjo-sverige", ["Kilpisjärvi", "Boren"], ["Mjøsa", "Gardasjøen", "Atlanterhavet"]],
      ["artist-ettnavn", ["Zendaya", "PSY"], ["Edvard Grieg", "Eiffeltårnet", "Michael Jackson"]],
      ["verdenssted-ruinby", ["Kheopspyramiden", "Rhodos"], ["Jens Stoltenberg", "Toyota", "Glomma"]],
      ["elv-britisk", ["Water of Leith", "River Poddle"], ["Rhône", "Amazonas", "Mississippi"]],
      ["kunstner-amerikansk", ["Samuel Morse", "Dr. Seuss"], ["Edvard Munch", "Elvis Presley", "Paris"]],
      ["verdenssted-fjell-amerika", ["Adirondack-fjella", "Sandia Mountains"], ["Mont Blanc", "Kilimanjaro", "Jens Stoltenberg"]],
      ["begivenhet-tennis", ["ATP 500", "ATP 250"], ["Jens Stoltenberg", "Eiffeltårnet", "Oslo"]],
      ["artist-britpop", ["Ride", "The La's"], ["Robbie Williams", "Metallica", "Elvis Presley"]],
      ["selskap-rom", ["Douglas Aircraft Company", "Lockheed Corporation"], ["Toyota", "Romforsvaret", "Jens Stoltenberg"]],
      ["forfatter-nordost", ["Tapio Rautavaara", "Pentti Linkola"], ["Henrik Ibsen", "Ernest Hemingway", "Hamlet"]],
      ["by-mellom-amerika", ["Arroyo Naranjo", "Croix-des-Bouquets"], ["Oslo", "Tokyo", "Mount Everest"]],
      ["mytologi-kina", ["Keiser Yao", "Zhong Kui"], ["Odin", "Deng Xiaoping", "Sun Yat-sen"]],
      ["oy-indiske", ["Kavaratti", "West Island"], ["Mallorca", "Tokyo", "Hitra"]],
      ["idrettsutover-fotballkvinne", ["Kozue Ando", "Rumi Utsugi"], ["Magnus Carlsen", "Jens Stoltenberg", "Oslo"]],
      ["person-gangster", ["Aslan Usojan", "Du Yuesheng"], ["Donald Duck", "Magnus Carlsen", "Oslo"]],
      ["forfatter-britisk", ["T.S. Eliot", "John Stuart Mill"], ["Henrik Ibsen", "Ernest Hemingway", "Hamlet"]],
      ["idrettsutover-realmadrid", ["Emmanuel Adebayor", "Denis Tsjerysjev"], ["Magnus Carlsen", "Jens Stoltenberg", "Oslo"]],
      ["innsjo-afrika-asia", ["Ritsa", "Malebodammen"], ["Mjøsa", "Gardasjøen", "Atlanterhavet"]],
      ["sted-baerum", ["Bærum", "Dalbo"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["selskap-gammelbil", ["Berliet", "Cisitalia"], ["Toyota", "Harley-Davidson", "Jens Stoltenberg"]],
      ["artist-synth", ["Owl City", "Roxy Music"], ["Lady Gaga", "Metallica", "Elvis Presley"]],
      ["selskap-lastebil", ["General Motors", "Opel"], ["Boeing", "Harley-Davidson", "Jens Stoltenberg"]],
      ["sted-gate-trondheim", ["Langdalen", "Bjøra"], ["Karl Johans gate", "Toyota", "Eiffeltårnet"]],
      ["kunstner-tysk", ["Günter Grass", "Maria Sibylla Merian"], ["Edvard Munch", "Elvis Presley", "Paris"]],
      ["artist-usaband", ["Ha*Ash", "Marilyn Manson"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["verdenssted-severdighet-madrid", ["Estadio Alfredo Di Stéfano", "Torre Moeve"], ["Sagrada Família", "Eiffeltårnet", "Jens Stoltenberg"]],
      ["sted-park-oslo", ["Godbekken friluftslivsområde", "Hauktjern friluftslivsområde"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["selskap-italiensk", ["Pininfarina", "Monte dei Paschi di Siena"], ["Toyota", "IKEA", "Jens Stoltenberg"]],
      ["verdenssted-rute", ["Via Appia", "Via Egnatia"], ["Suezkanalen", "Oslo", "Jens Stoltenberg"]],
      ["artist-reggae", ["Israel Kamakawiwo'ole", "Grace Jones"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["person-nobel", ["Gabriel Lippmann", "Heike Kamerlingh Onnes"], ["Donald Duck", "Magnus Carlsen", "Oslo"]],
      ["elv-russisk", ["Sejm", "Vorskla"], ["Rhône", "Amazonas", "Mississippi"]],
      ["idrettsutover-liverpool", ["Victor Moses", "Matt Busby"], ["Magnus Carlsen", "Jens Stoltenberg", "Oslo"]],
      ["sted-sandnes", ["Bjønndalen", "Brattholmen"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["by-wales-nirland", ["Briton Ferry", "Hawarden"], ["Oslo", "Tokyo", "Mount Everest"]],
      ["verdenssted-fottur", ["Wales Coast Path", "Main Beskid Trail"], ["Oslo", "Tour de France", "Jens Stoltenberg"]],
      ["person-forsteverdenskrig", ["Georg VI av Storbritannia", "Mikhail Bulgakov"], ["Donald Duck", "Magnus Carlsen", "Oslo"]],
      ["artist-soul", ["Justin Timberlake", "B.B. King"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["verdenssted-hoppbakke", ["Miyanomori-bakken", "Le Mont"], ["Bislett", "Stortinget", "Jens Stoltenberg"]],
      ["verdenssted-severdighet-sor-amerika", ["Mirante do Vale", "Aysén"], ["Chichén Itzá", "Eiffeltårnet", "Jens Stoltenberg"]],
      ["sted-vesteralen", ["Råsa", "Vatnet"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["idrettsutover-norsk-friidrett", ["Ole Ellefsæter", "Olav Sunde"], ["Heidi Weng", "Usain Bolt", "Oslo"]],
      ["musiker-operasanger", ["Boris Khristov", "Peng Liyuan"], ["Magnus Carlsen", "Henrik Ibsen", "gitar"]],
      ["mytologi-himmel", ["Aurora", "Theia"], ["Jesus", "Donald Duck", "Afrodite"]],
      ["selskap-post", ["An Post", "Hrvatska pošta"], ["Norwegian", "Toyota", "Jens Stoltenberg"]],
      ["by-normandie-bretagne", ["Saint-Étienne-du-Rouvray", "Lanester"], ["Oslo", "Tokyo", "Mount Everest"]],
      ["sted-rondane-dovrefjell", ["Blåkollen", "Bogen"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["navn-pseudonym", ["Bénédictin", "J. W. Bothwell"], ["sykkel", "Eiffeltårnet", "Toyota"]],
      ["sted-moss-rade", ["Bjerke", "Bjørnøya"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["selskap-norsk-klaer", ["Aclima", "Northern Playground"], ["Adidas", "Gucci", "Jens Stoltenberg"]],
      ["artist-punk", ["No Doubt", "Weezer"], ["R.E.M.", "Pearl Jam", "Elvis Presley"]],
      ["navn-landslag", ["DFB-Auswahl", "La Nazionale"], ["Carlo Ancelotti", "sykkel", "Zlatko Dalić"]],
      ["verdenssted-pilegrim", ["Kyoto", "Alexandria"], ["Eiffeltårnet", "Las Vegas", "Jens Stoltenberg"]],
      ["forfatter-japansk", ["Zeami Motokiyo", "Masanobu Fukuoka"], ["Henrik Ibsen", "Ernest Hemingway", "Hamlet"]],
      ["selskap-hotell", ["Starwood", "Hilton Garden Inn"], ["McDonald's", "Toyota", "Jens Stoltenberg"]],
      ["artist-motown", ["Lindsay Lohan", "Bill Cosby"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["person-hovding", ["Joe Medicine Crow", "Eagle Woman"], ["Donald Duck", "Magnus Carlsen", "Oslo"]],
      ["idrettsutover-motorsykkel", ["Jean-Pierre Beltoise", "Shoya Tomizawa"], ["Magnus Carlsen", "Jens Stoltenberg", "Oslo"]],
      ["selskap-svensk", ["Skanska", "Mojang"], ["Toyota", "Nokia", "Jens Stoltenberg"]],
      ["verdenssted-severdighet-australia-nz", ["Macquarieøya", "National Library of Australia"], ["Eiffeltårnet", "Taj Mahal", "Jens Stoltenberg"]],
      ["person-lege", ["John Locke", "Sun Yat-sen"], ["Donald Duck", "Magnus Carlsen", "Oslo"]],
      ["sted-dalane-sirdal", ["Austra Heiå", "Bjønndalen"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["musiker-dirigent", ["Ennio Morricone", "Sergej Rakhmaninov"], ["Magnus Carlsen", "Henrik Ibsen", "gitar"]],
      ["idrettsutover-turner", ["Alfred Flatow", "Albert Azarjan"], ["Mads Mikkelsen", "Magnus Carlsen", "Oslo"]],
      ["verdenssted-severdighet-washington", ["Den ubesmittede unnfangelsens nasjonalhelligdom", "Smithsonian American Art Museum"], ["Frihetsgudinnen", "Eiffeltårnet", "Jens Stoltenberg"]],
      ["sted-jotunheimen", ["Dølafjell", "Hovden"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["artist-dansk", ["Soluna Samay", "Jørgen Ingmann"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["person-sultan", ["Ulugh Bek", "Hasan ibn Ali"], ["Firdausi", "Napoleon", "Oslo"]],
      ["forfatter-tysk", ["Johann Gottlieb Fichte", "Rudolf Christoph Eucken"], ["Henrik Ibsen", "Ernest Hemingway", "Hamlet"]],
      ["sted-nord-troms", ["Råsa", "Vatnet"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["begivenhet-robot", ["Tianwen-1", "Mars Exploration Rover"], ["R2-D2", "WALL-E", "Magellan"]],
      ["idrettsutover-dommer", ["Milorad Mažić", "Sergej Karasjov"], ["Magnus Carlsen", "Jens Stoltenberg", "Oslo"]],
      ["artist-norsk-rap", ["Stargate", "Fred-René Buljo"], ["Eminem", "Edvard Grieg", "Sissel Kyrkjebø"]],
      ["mytologi-mesoamerika", ["Toci", "Huixtocihuatl"], ["Odin", "Jesus", "Donald Duck"]],
      ["sted-larvik-sandefjord", ["Arøya", "Bakke"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["verdenssted-severdighet-praha", ["Žižkov Television Tower", "Clementinum"], ["Eiffeltårnet", "Brandenburger Tor", "Jens Stoltenberg"]],
      ["artist-tysk", ["Elisabeth Schwarzkopf", "C. C. Catch"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["mytologi-afrika", ["Haumea", "Tangata manu"], ["Odin", "Jesus", "Donald Duck"]],
      ["verdenssted-sykehus", ["Oslo Hospital", "Harastølen"], ["Karolinska sjukhuset", "Holmenkollen", "Jens Stoltenberg"]],
      ["navn-guttenavn", ["Håvard", "Frank"], ["Kari", "sykkel", "Toyota"]],
      ["idrettsutover-mma", ["Dave Bautista", "CM Punk"], ["Magnus Carlsen", "Jens Stoltenberg", "Oslo"]],
      ["verdenssted-severdighet-sor-afrika", ["Moses Mabhida Stadium", "Vredefort-krateret"], ["Kilimanjaro", "Eiffeltårnet", "Jens Stoltenberg"]],
      ["selskap-forskning", ["Freedom House", "École des hautes études en sciences sociales"], ["Toyota", "Donald Duck", "Jens Stoltenberg"]],
      ["selskap-sykkel", ["Brooks England", "Rudge-Whitworth"], ["Yamaha", "Tine", "Jens Stoltenberg"]],
      ["verdenssted-kloster", ["Abu Mena", "Somapura mahavihāra"], ["Eiffeltårnet", "Oslo", "Jens Stoltenberg"]],
      ["verdenssted-orkester", ["Sankt Petersburg-filharmonien", "NBC Symphony Orchestra"], ["Metallica", "A-ha", "Jens Stoltenberg"]],
      ["selskap-verktoy", ["Stanley Black & Decker", "Wilkinson Sword"], ["Toyota", "Adidas", "Jens Stoltenberg"]],
      ["selskap-whisky", ["William Grant & Sons", "BenRiach"], ["Smirnoff", "Carlsberg", "Jens Stoltenberg"]],
      ["innsjo-nord-amerika", ["Lake Agassiz", "Lille Slavesjø"], ["Mjøsa", "Gardasjøen", "Atlanterhavet"]],
      ["idrettsutover-norsk-alpint", ["Audun Grønvold", "Sondre Norheim"], ["Magnus Carlsen", "Jens Stoltenberg", "Oslo"]],
      ["begivenhet-naturkatastrofe", ["Jordskjelvet i Italia 2016", "2025 Kamchatka earthquake"], ["Jens Stoltenberg", "Eiffeltårnet", "Toyota"]],
      ["artist-hit90", ["The Doors", "John Lennon"], ["Edvard Grieg", "Jens Stoltenberg", "Oslo"]],
      ["verdenssted-hoyskole", ["Kristiansand lærerhøgskole", "NLA Høgskolen Staffeldtsgate"], ["Harvard", "Uppsala universitet", "Jens Stoltenberg"]],
      ["begivenhet-hestelop", ["Satsuki Shō", "Asahi Hai Futurity Stakes"], ["Jens Stoltenberg", "Eiffeltårnet", "Oslo"]],
      ["kunstner-latin", ["Quino", "Pedro Américo"], ["Edvard Munch", "Elvis Presley", "Paris"]],
      ["verdenssted-konsertsal", ["Otkrytije Arena", "Moulin Rouge"], ["Eiffeltårnet", "Stortinget", "Jens Stoltenberg"]],
      ["sted-alesund", ["Akslanakken", "Borgundfjorden"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["selskap-norsk-tele", ["Telegrafverket", "Chess Communication"], ["Vodafone", "Tandberg", "Jens Stoltenberg"]],
      ["verdenssted-severdighet-mellom-amerika", ["Revillagigedoøyene", "Estadio Akron"], ["Machu Picchu", "Eiffeltårnet", "Jens Stoltenberg"]],
      ["idrettsutover-tysk", ["Roman Weidenfeller", "Robert Enke"], ["Zinédine Zidane", "Angela Merkel", "Oslo"]],
      ["person-renessanse", ["Francis Drake", "Ivan IV av Russland"], ["Zheng He", "Napoleon", "Elvis Presley"]],
      ["sted-asker", ["Bjønndalen", "Blåfjell"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["selskap-lyd", ["Oppo", "Hitachi"], ["Toyota", "Adidas", "Jens Stoltenberg"]],
      ["navn-jentenavn", ["Ann", "Anette"], ["Per", "sykkel", "Toyota"]],
      ["begivenhet-asteroide", ["15 Eunomia", "274301 Wikipedia"], ["Jens Stoltenberg", "Eiffeltårnet", "Oslo"]],
      ["by-ddr", ["Augustusburg", "Bad Düben"], ["Oslo", "Tokyo", "Mount Everest"]],
      ["sted-hardangervidda", ["Eltaren", "Eltarnuten"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["person-antikk-hellas", ["Aristippos fra Kyrene", "Eudoksos fra Knidos"], ["Julius Cæsar", "Enheduanna", "Zevs"]],
      ["artist-nordvest", ["Stuart Sutcliffe", "Robin Gibb"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["idrettsutover-argentina", ["Jonás Gutiérrez", "Emiliano Sala"], ["Javier Milei", "Zinédine Zidane", "Oslo"]],
      ["sted-oy-trondelag", ["Aldgården", "Allmenningen"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["by-sor-italia", ["Fuorigrotta", "Pianura"], ["Oslo", "Tokyo", "Mount Everest"]],
      ["artist-hit80", ["Elvis Presley", "John Lennon"], ["Edvard Grieg", "Jens Stoltenberg", "Oslo"]],
      ["idrettsutover-klatrer", ["Gertrude Bell", "Alain Robert"], ["Magnus Carlsen", "Jens Stoltenberg", "Oslo"]],
      ["forfatter-svensk", ["Nelly Sachs", "Peter Weiss"], ["Henrik Ibsen", "Ernest Hemingway", "Hamlet"]],
      ["elv-laks", ["Akerselva", "Storelva"], ["Rhône", "Amazonas", "Mississippi"]],
      ["begivenhet-funn", ["Himmeldisken fra Nebra", "The so-called “Turin King List”"], ["Jens Stoltenberg", "Eiffeltårnet", "Oslo"]],
      ["idrettsutover-nfl", ["Brock Lesnar", "Carl Weathers"], ["Magnus Carlsen", "Jens Stoltenberg", "Oslo"]],
      ["by-romania-bulgaria", ["Moineşti", "Moineşti"], ["Oslo", "Tokyo", "Mount Everest"]],
      ["sted-sunnhordland", ["Agasyster", "Agasystra"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["begivenhet-traktat", ["FNs konvensjon om sivile og politiske rettigheter", "Bernkonvensjonen om vern av litterære og kunstneriske verk"], ["Jens Stoltenberg", "Eiffeltårnet", "Oslo"]],
      ["begivenhet-idrettspris", ["FIFA Puskás Award", "Mitropa Cup"], ["Jens Stoltenberg", "Eiffeltårnet", "Oslo"]],
      ["musiker-gitarist", ["James Brown", "Sting"], ["Magnus Carlsen", "Bob Marley", "gitar"]],
      ["kunstner-fotograf", ["Leni Riefenstahl", "Eva Braun"], ["Edvard Munch", "Elvis Presley", "Paris"]],
      ["sted-tonsberg-faerder", ["Bjerkøy", "Bjørkøya"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["by-rhinen", ["Balzers", "Kleve"], ["Oslo", "Tokyo", "Mount Everest"]],
      ["begivenhet-filmpris", ["Oscar for beste kvinnelige hovedrolle", "Oscar for beste regi"], ["Jens Stoltenberg", "Eiffeltårnet", "Oslo"]],
      ["musiker-saksofonist", ["Lionel Hampton", "Woody Herman"], ["Magnus Carlsen", "Henrik Ibsen", "gitar"]],
      ["verdenssted-alpint", ["Oslo", "Sarajevo"], ["Paris", "Tokyo", "Jens Stoltenberg"]],
      ["mytologi-visdom", ["Brahma", "Isis"], ["Jesus", "Donald Duck", "Poseidon"]],
      ["verdenssted-severdighet-egypt", ["Giza nekropolis", "Abu Mena"], ["Petra", "Eiffeltårnet", "Jens Stoltenberg"]],
      ["verdenssted-norsk-konserthall", ["Blitz", "Jotron Arena"], ["Royal Albert Hall", "Holmenkollen", "Jens Stoltenberg"]],
      ["navn-toppdomene", [".aarp", ".abb"], [".kaffekopp", "internett", "Mjøsa"]],
      ["begivenhet-lop", ["Backyard ultra", "Pyongyang Marathon"], ["Vinter-OL", "Giro di Sicilia", "Oslo"]],
      ["musiker-fiolinist", ["Tomaso Albinoni", "Georges Enescu"], ["Magnus Carlsen", "Henrik Ibsen", "gitar"]],
      ["sted-midt-troms", ["Baltsfjorden", "Beardu"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["verdenssted-severdighet-skottland", ["Cairngorms nasjonalpark", "Pittodrie Stadium"], ["Stonehenge", "Johnnie Walker", "Jens Stoltenberg"]],
      ["selskap-tysk", ["Polydor Records", "Airbus Helicopters"], ["Toyota", "IKEA", "Jens Stoltenberg"]],
      ["sted-sotra", ["Algrøyna", "Alvøyna"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["mytologi-kjaerlighet", ["Ptah", "Kartikeya"], ["Jesus", "Donald Duck", "Poseidon"]],
      ["artist-irsk", ["Jessie Buckley", "Lesley Roy"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["idrettsutover-england", ["Tom Cleverley", "Joey Barton"], ["Jason Statham", "Zinédine Zidane", "Oslo"]],
      ["sted-oy-nord", ["Akkansaari", "Andammen"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["by-skaane", ["Köpingebro", "Kattarp"], ["Oslo", "Tokyo", "Mount Everest"]],
      ["begivenhet-kjentdyr", ["Blondi", "Argos"], ["Lassie", "puddel", "Bambi"]],
      ["selskap-instrument", ["EMG", "G&L Musical Instruments"], ["Toyota", "Stratocaster", "Jens Stoltenberg"]],
      ["sted-vaernes", ["Bjønndalen", "Bringen"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["selskap-fly", ["Beriev", "Pipistrel"], ["Norwegian", "SAS", "Jens Stoltenberg"]],
      ["selskap-brennevin", ["Stroh", "Kizlyar Brandy Factory"], ["Carlsberg", "Laphroaig", "Jens Stoltenberg"]],
      ["artist-samisk", ["Anfisa Agejeva", "Domna Khomjuk"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["by-middelhavet", ["Khoms", "Tarsus"], ["La Coruña", "Oslo", "Tokyo"]],
      ["selskap-traktor", ["Lindner Traktorenwerk", "Fageol"], ["Ferrari", "Boeing", "Jens Stoltenberg"]],
      ["verdenssted-kapp", ["Tanjung Piai", "Beachy Head"], ["Mount Everest", "Oslo", "Jens Stoltenberg"]],
      ["sted-strand", ["Bogen", "Buøyna"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["idrettsutover-norsk-skoyte", ["Sander Eitrem", "Laila Schou Nilsen"], ["Fridtjof Nansen", "Alexander Sørloth", "Oslo"]],
      ["selskap-parti", ["Det muslimske brorskap", "Det europeiske folkeparti"], ["Arbeiderpartiet", "Høyre", "Jens Stoltenberg"]],
      ["musiker-barokk", ["Christoph Willibald Gluck", "Leopold Mozart"], ["Magnus Carlsen", "Henrik Ibsen", "gitar"]],
      ["sted-fjellomrade", ["Alterfjellet", "Aust-Jotunheimen"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["by-hovedstad", ["München", "Edinburgh"], ["Rouen", "Ålesund", "Mount Everest"]],
      ["person-okonom", ["Bhimrao Ramji Ambedkar", "Dag Hammarskjöld"], ["Donald Duck", "Magnus Carlsen", "Oslo"]],
      ["kunstner-renessanse", ["Guido Reni", "Annibale Carracci"], ["Edvard Munch", "Elvis Presley", "Mjøsa"]],
      ["person-norsk-forsker", ["Carsten Borchgrevink", "Thekla Resvoll"], ["Albert Einstein", "Jo Nesbø", "Reodor Felgen"]],
      ["oy-polar", ["Juzjnyjøya", "Prince Charles Island"], ["Madagaskar", "Mallorca", "Tokyo"]],
      ["sted-drammen", ["Austadmarka", "Bakke"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["idrettsutover-norsk-ishockey", ["Mads Hansen", "Robin Dahlstrøm"], ["Magnus Carlsen", "Jens Stoltenberg", "Oslo"]],
      ["artist-latin", ["Hebe Camargo", "Lila Downs"], ["Edvard Grieg", "A-ha", "Oslo"]],
      ["elv-tysk", ["Saalach", "Rednitz"], ["Rhône", "Amazonas", "Mississippi"]],
      ["sted-salten", ["Vatnet", "Akterøya"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["selskap-norsk-kollektiv", ["Fred. Olsen Cruise Lines", "Hurtigruten Group AS"], ["Norwegian", "Deutsche Bahn", "Jens Stoltenberg"]],
      ["person-teolog", ["George Berkeley", "Klemens I"], ["Donald Duck", "Magnus Carlsen", "Oslo"]],
      ["idrettsutover-italia", ["Massimiliano Allegri", "Ignazio Abate"], ["Magnus Carlsen", "Jens Stoltenberg", "Oslo"]],
      ["sted-sorlandskysten", ["Andabeløya", "Andabeløyna"], ["Paris", "Toyota", "Jens Stoltenberg"]],
      ["forfatter-norsk-lyriker", ["Henrik Steffens", "Kjell Askildsen"], ["Ernest Hemingway", "Hamlet"]],
      ["verdenssted-sted-kreta", ["Gournia", "Preveli"], ["Rhodos", "Athen", "Jens Stoltenberg"]],
      ["artist-hit70", ["Jimi Hendrix", "Bing Crosby"], ["Edvard Grieg", "A-ha", "Oslo"]],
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
