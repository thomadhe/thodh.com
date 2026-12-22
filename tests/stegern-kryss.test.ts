import assert from "node:assert/strict"
import { test } from "node:test"
import { stegernDager } from "../features/spill/data/stegern"
import {
  BESLEKTET,
  byggOppgave,
  finnAlternativ,
  finnBoydKjent,
  finnViaAlias,
  kanoniser,
  kjentNaer,
  kjentSammensatt,
  oppfolgerAv,
  tallIOrd,
} from "../features/spill/lib/server/stegern-logikk"

// The bank's cross checks, apart from spill.test.ts so the two slow files run at the same time.

test("6/7-stegern: svar fra andre spørsmål i banken godtas ikke ved et uhell", () => {
  // Reviewed exceptions as "day.question: key → accepted answer". Every entry below is a genuine valid
  // category-compound form matched automatically by KATEGORI_REGLER (e.g. "vaniljeis" on ice cream flavors).
  const godkjent = new Set<string>([
    // verk og figurer april til juni (C2)
    "3.1: chevreost → chèvre",
    "204.4: johanutenland → Kong John",
    // blindprøve J4 og bøyningsregelen
    "3.1: manchegoost → manchego",
    "3.1: snofriskost → snøfrisk",
    "3.1: halloumiost → halloumi",
    "3.1: danabluost → Danablu",
    "3.3: samojedhund → samojed",
    "3.3: puddelhund → puddel",
    "4.1: ripsbaer → rips",
    "11.1: kokosnotter → kokos",
    "16.1: victoriaspongecake → victoria sponge",
    "22.1: konghakonsjokolade → Kong Haakon",
    "22.3: magnoliablomst → magnolia",
    "26.1: sandefjordsmorsaus → sandefjordsmør",
    "34.1: oreokjeks → Oreo",
    "34.1: ritzkjeks → Ritz",
    "93.1: chablisvin → Chablis",
    "93.1: barolovin → Barolo",
    "200.1: fireosterpasta → pasta quattro formaggi",
    "367.5: magnoliablomst → magnolia",
    // The same bird, sauce, dish or spice
    "2.3: gjokfugl → gjøk",
    "2.3: alkefugl → alke",
    "26.1: karridressing → karrisaus",
    "104.1: eggogchips → egg and chips",
    "106.1: karrikrydder → karri",
    "465.3: dalsuppe → dal",
    // The same character
    "87.4: cutlerbeckett → Lord Cutler Beckett",
    // The same plant
    "22.3: orkideplante → orkidé",
    "367.5: orkideplante → orkidé",
    // From 11.1.2027: the listed word with its category word.
    "4.3: flyndrefisk → flyndre",
    "16.1: bienenstichkake → bienenstich",
    // From 9.1.2027: the listed word with its category word.
    "3.1: mozzarellaost → mozzarella",
    "29.1: lagerol → lager",
    // From 10.1.2027: the Taylor Swift song, one letter group from One.
    "248.7: the1 → One",
    // From the lists of 4.1 and 6.1.2027: the listed word with its category word.
    "16.1: muffinskake → muffins",
    "22.1: twistsjokolade → Twist",
    "22.1: daimsjokolade → Daim",
    "22.1: jappsjokolade → Japp",
    "22.1: troikasjokolade → Troika",
    "22.1: stratossjokolade → Stratos",
    "22.1: firkloversjokolade → Firkløver",
    "22.1: smilsjokolade → Smil",
    "33.1: lakrisis → lakris",
    "33.1: mintis → mintsjokolade",
    "33.1: bananis → banan",
    "33.1: pistasjis → pistasj",
    "33.1: karamellis → karamell",
    "33.1: paereis → pære",
    "33.1: multeis → multe",
    "33.1: saltkaramellis → salt karamell",
    "33.1: krokanis → krokan",
    "34.1: cookieskjeks → sjokoladekjeks",
    "48.1: calzonepizza → calzone",
    "48.1: bigonepizza → Big One",
    "50.1: solobrus → Solo",
    "50.1: asinabrus → Asina",
    "110.1: geitostpai → geitostterte",
    // From the lists of 5.1.2027: the listed word with its category word.
    "3.1: goudaost → gouda",
    "3.1: brieost → brie",
    "3.1: camembertost → camembert",
    "3.1: roquefortost → roquefort",
    "3.1: gorgonzolaost → gorgonzola",
    "3.1: emmentalerost → emmentaler",
    "3.1: gruyereost → gruyère",
    "3.1: edamerost → edamer",
    "3.1: stiltonost → stilton",
    "3.1: danboost → Danbo",
    "3.1: havartiost → havarti",
    "3.1: philadelphiaost → philadelphia",
    "10.1: americanokaffe → americano",
    "10.1: mokkakaffe → mocha",
    "16.1: pavlovakake → pavlova",
    "16.1: blackforestkake → schwarzwald",
    "22.1: mozartsjokolade → Mozart",
    "22.1: tobleronesjokolade → Toblerone",
    "22.1: marssjokolade → Mars",
    "26.1: bolognesesaus → bolognese",
    "26.1: alfredosaus → alfredo",
    "26.1: portvinsaus → portvinssaus",
    "26.1: saucehollandaise → hollandaise",
    "26.1: madeirasaus → Madeira sauce",
    "29.1: bayerol → bayer",
    "48.1: margaritapizza → margherita",
    "48.1: margheritapizza → margherita",
    "48.1: pizzanapoli → napoletana",
    "48.1: napolipizza → napoletana",
    "48.1: pizzanapolitana → napoletana",
    "50.1: syltebrus → Oscar Sylte",
    "93.1: madeiravin → madeira",
    "93.1: marsalavin → marsala",
    "93.1: burgundervin → Bourgogne",
    "93.1: bourgognevin → Bourgogne",
    "93.1: chiantivin → Chianti",
    "93.1: riojavin → Rioja",
    "110.1: mazarinterte → mazarin",
    "429.3: mogm → nonstop",
    // From the lists of 28.12.2026 to 2.1.2027: the listed word with its category word.
    "2.3: hakkespettfugl → hakkespett",
    "3.1: primost → prim",
    "22.1: kvikklunsjsjokolade → Kvikk Lunsj",
    "24.7: norsksprak → norsk",
    "24.7: russisksprak → russisk",
    "24.7: dansksprak → dansk",
    "34.1: safarikjeks → Safari",
    "34.1: tuckjeks → TUC",
    "34.1: tomogjerrykjeks → Tom og Jerry",
    "34.1: marylandcookies → Maryland",
    "38.1: rakostsalat → råkost",
    "62.3: duefugl → ringdue",
    "99.7: russisksprak → russisk",
    "110.1: kyllingterte → kyllingpai",
    // From the lists of 29. and 30.12.2026: the listed word with its category word.
    "3.1: norvegiaost → norvegia",
    "3.1: jarlsbergost → jarlsberg",
    "4.3: karpefisk → karpe",
    "18.3: kasuarfugl → kasuar",
    "18.3: kiwifugl → kiwi",
    "22.1: freiasjokolade → Freia",
    "22.3: solsikkeblomst → solsikke",
    "22.3: hestehovblomst → hestehov",
    "26.1: salsasaus → salsa",
    "26.1: tacosauce → tacosaus",
    "26.1: sweetchilisauce → sweet chili",
    "26.1: aiolidressing → aioli",
    "26.1: quesosaus → queso",
    "33.1: sitronis → sitron",
    "33.1: mangois → mango",
    "45.4: holmenkollenskianlegg → Holmenkollen",
    "45.4: granasenskisenter → Granåsen",
    "45.4: hafjellalpinsenter → Hafjell",
    "48.1: pizzaost → ostepizza",
    "106.1: chilikrydder → chili",
    "106.1: roktpaprikapulver → røkt paprika",
    "106.1: paprikakrydder → paprika",
    "367.5: solsikkeblomst → solsikke",
    "465.3: ramensuppe → ramen",
    "465.3: udonsuppe → udon",
    "465.3: laksasuppe → laksa",
    // From the widened lists of 22.12.2026: a fjord or island by its place or its other ending.
    "189.3: sandoya → Sandoy",
    "199.4: fugloy → Fugløya",
    "199.4: vesteroya → Vesterøy",
    "393.3: kalvoy → Kalvøya",
    "420.2: fugloy → Fugløya",
    "420.2: helgoy → Helgøya",
    "420.2: hillesoy → Hillesøya",
    "420.2: rostoy → Røst",
    "420.2: rostoya → Røst",
    "436.1: alstenoya → Alsten",
    "436.1: rostoy → Røst",
    "436.1: rostoya → Røst",
    "444.1: mosteroya → Moster",
    "444.1: sandoya → Sandøy",
    "51.3: byglandsfjord → Byglandsfjorden",
    "51.3: eikefjord → Eikefjorden",
    "51.3: eresfjord → Eresfjorden",
    "51.3: finneidfjord → Finneidfjorden",
    "51.3: flekkefjord → Flekkefjorden",
    "51.3: grotfjord → Grøtfjorden",
    "51.3: kaldfjord → Kaldfjorden",
    "51.3: kattfjord → Kattfjorden",
    "51.3: kjollefjord → Kjøllefjorden",
    "51.3: kvaefjord → Kvæfjorden",
    "51.3: leinesfjord → Leinesfjorden",
    "51.3: leirfjord → Leirfjorden",
    "51.3: sandefjord → Sandefjordsfjorden",
    "51.3: tomrefjord → Tomrefjorden",
    "51.3: valnesfjord → Valnesfjorden",
    "51.3: valsoyfjord → Valsøyfjorden",
    "51.3: vindafjord → Vindafjorden",
    "51.7: ekkeroy → Ekkerøya",
    "51.7: hansisland → Hansøya",
    // From the lists of 26.12.2026: the listed word with its category ("-blomst", "dance").
    "32.5: ballroomdance → standarddans",
    "55.3: julestjerneblomst → julestjerne",
    "55.3: kloverblomst → oxalis",
    "11.1: pistasjnotter → pistasj",
    "13.5: epletre → villeple",
    "13.5: kirsebaertre → fuglekirsebær",
    "15.3: przewalskishest → przewalskihest",
    "16.1: redvelvetcake → red velvet",
    "16.1: prinsessekake → prinsesskake",
    "16.1: napoleoncake → napoleonskake",
    "26.1: worcestersaus → worcestershiresaus",
    "26.1: worcestershiresauce → worcestershiresaus",
    "26.1: bechamelsaus → bechamel",
    "26.1: burgerdressing → hamburgerdressing",
    "26.1: ranchdressing → ranch",
    "26.1: sweetchilisaus → sweet chili",
    "26.1: rommedressing → rømmesaus",
    "26.1: amatricianasauce → amatriciana",
    "28.1: tomogjerry → Tom and Jerry",
    "29.4: mounterebus → Erebus",
    "29.4: sinaifjellet → Sinai",
    "32.5: linedans → linedance",
    "32.5: twistdans → twist",
    "33.1: eplesorbet → eple",
    "33.1: epleis → eple",
    "33.1: sjokoladeis → sjokolade",
    "33.1: vaniljeis → vanilje",
    "34.1: sjokoladecookies → sjokoladekjeks",
    "38.1: caesarsalad → cæsarsalat",
    "38.1: cobbsalad → cobbsalat",
    "38.1: capresesalat → caprese",
    "38.1: waldorfsalad → waldorfsalat",
    "38.1: pastasalad → pastasalat",
    "45.5: startil → Start",
    "48.1: pizzamargherita → margherita",
    "48.1: pizzahawaii → Hawaii",
    "48.1: hawaiipizza → Hawaii",
    "48.1: deepdishpizza → deep dish",
    "48.1: pizzaquattroformaggi → quattro formaggi",
    "48.1: pizzaquattrostagioni → quattro stagioni",
    "51.3: kongsfjord → Kongsfjorden",
    "51.7: rolvsoy → Rolvsøya",
    "55.4: klezmermusikk → klezmer",
    "56.5: brooklynbroen → Brooklyn Bridge",
    "56.5: kintaibrua → Kintai-broen",
    "56.5: kintaibridge → Kintai-broen",
    "56.5: rialtobridge → Rialtobroen",
    "59.1: biangbiangnudler → biang biang",
    "59.1: biangbiangnoodles → biang biang",
    "76.3: honefoss → Hønefossen",
    "76.4: haraldogsonja → Harald & Sonja",
    "84.7: jordanelven → Jordan",
    "106.3: lakselv → Lakselva",
    "110.1: epleterte → eplepai",
    // Split aliases of 8.12.2026: vanilla powder is vanilla in the spice prompt.
    "106.1: vaniljepulver → vanilje",
    // From the widened lists of 7.12.2026 (ekstra-svar.json): compounds and other spellings of the same thing.
    "2.3: krakefugl → kråke",
    "3.1: ridderost → ridder",
    "16.1: pannekakekake → pannekake",
    "16.1: doboskake → dobos",
    "22.7: malselv → Målselva",
    "26.1: mornaysaus → mornay",
    "26.1: bearnaisesaus → bearnaise",
    "26.1: hollandaisesaus → hollandaise",
    "26.1: sursotsauce → sursøt saus",
    "26.1: tahinisaus → tahini",
    "32.3: krakefugl → kråke",
    "33.1: neapolitanskis → neapolitansk",
    "33.1: sitronsorbet → sitron",
    "38.1: cobbsalad → Cobb",
    "38.1: oliviersalat → russisk salat",
    "38.1: shirazisalat → shirazi",
    "38.1: waldorfsalad → Waldorf",
    "48.1: pepperonipizza → pepperoni",
    "51.3: nordfjorden → Nordfjord",
    "51.3: oslofjord → Oslofjorden",
    "51.7: skjervoy → Skjervøya",
    "51.7: averoy → Averøya",
    "51.7: karlsoy → Karlsøya",
    "55.4: socamusic → soca",
    "56.5: brooklynbroen → Brooklyn",
    "56.5: khajubridge → Khaju-broen",
    "56.5: rialtobridge → Rialto",
    "56.5: sheikhzayedbridge → Sheikh Zayed-broen",
    "62.3: krakefugl → kråke",
    "84.7: tanaelva → Tana",
    "85.3: turksogcaicos → Turks and Caicos",
    "93.1: moselvin → Mosel",
    "106.3: malselv → Målselva",
    "199.4: lindoy → Lindøya",
    "201.3: rivercross → Cross",
    "100.1: donaldduckogco → Donald Duck & Co",
    "3.1: cheddarost → cheddar",
    "22.3: lotusblomst → lotus",
    "16.1: napoleoncake → napoleon",
    "16.1: schwarzwaldkake → schwarzwald",
    "16.1: lemondrizzlecake → lemon drizzle",
    "18.4: tarzanogjane → Tarzan & Jane",
    "22.7: lakselv → Lakselva",
    "26.3: bengalkatt → bengal",
    "33.1: jordbaeris → jordbær",
    "33.1: matchais → matcha",
    "33.1: mangosorbet → mango",
    "33.1: yoghurtis → yoghurt",
    "33.1: gronnteis → grønn te",
    "36.1: chaite → chai",
    "48.1: pizzanapoletana → napoletana",
    "48.1: pizzamarinara → marinara",
    "48.1: pizzadiavola → diavola",
    "48.1: pizzacapricciosa → capricciosa",
    "51.3: glomfjord → Glomfjorden",
    "110.1: bringebaerpai → bringebærterte",
    "228.3: starskyoghutch → Starsky & Hutch",
    "12.1: wontonsoup → wonton",
    "12.1: tomyumsuppe → tom yum",
    "29.4: mounterciyes → Erciyes",
    "29.4: mountmeru → Meru",
    "33.1: floteis → sweet cream",
    "33.1: marsis → Mars",
    "33.1: twixis → Twix",
    "33.1: bountyis → Bounty",
    "33.1: kvikklunsjis → Kvikk Lunsj",
    "48.3: mountfuji → Fuji",
    "50.1: colabrus → Coca-Cola",
    "59.1: wontonnoodles → wontonnudler",
    "59.1: singaporenoodles → singapore-nudler",
    "65.1: varlokpannekaker → vårløkpannekake",
    "124.2: hueydeweyoglouie → Ole, Dole og Doffen",
    "4.1: cocktailbar → cocktailbær",
    "16.1: verdensbestekake → kvæfjordkake",
    "16.1: battenbergcake → battenberg",
    "26.1: sennepsdressing → sennepssaus",
    "33.1: oreois → oreo",
    "33.1: snickersis → snickers",
    "33.1: daimis → daim",
    "34.1: chocolatechipcookies → sjokoladekjeks",
    "38.1: ambrosiasalad → ambrosia",
    "38.1: tacosalad → tacosalat",
    "45.5: skjerv → Jerv",
    "51.3: bergsfjord → Bergsfjorden",
    "51.3: repparfjord → Repparfjorden",
    "51.7: loppaoy → Loppa",
    "65.1: potetpannekaker → potetpannekake",
    "93.4: rickogmorty → Rick and Morty",
    "104.4: tommyogtigern → Tommy & Tigern",
    "106.3: borselv → Børselva",
    "189.3: rathlinisland → Rathlin",
    "189.3: onsoy → Ons",
    "199.4: sandoy → Sandøya",
    "199.4: langoy → Langøya",
    "38.1: agurkesalat → agurksalat",
    // Category compounds between related prompts, reviewed when the cross test was split up (8.12.2026).
    "16.1: schwarzwaldkake → schwarzwald",
    "26.1: honningsennepsdressing → honningsennep",
    "26.1: balsamicodressing → balsamico",
    "26.1: sesamdressing → sesamsaus",
    "26.1: soyadressing → soyasaus",
    "26.1: pestodressing → pesto",
    "26.1: sitrondressing → sitronsaus",
    "26.1: chilidressing → chilisaus",
    "26.1: tahinidressing → tahini",
    "26.1: urtedressing → urtesaus",
    "26.1: bringebaerdressing → bringebærsaus",
    "26.1: tabascosaus → tabasco",
    "26.5: arbeidsvaerelse → arbeidsrom",
    "51.3: balsfjord → Balsfjorden",
    "51.3: storfjord → Storfjorden",
    "51.7: naeroy → Nærøya i Øksnes",
    "51.7: tranoy → Tranøya",
    "51.7: austvagoya → Austvågøy",
    "51.7: bronnoy → Brønnøya",
    "51.7: sandoy → Sandøya",
    "51.7: eigeroy → Eigerøya",
    "143.1: coloradoelva → Colorado",
    "143.1: uruguayelva → Uruguay",
    "165.3: jordanelva → Jordan",
    "165.3: jordanelven → Jordan",
    "182.2: hogm → H&M",
    "189.3: princeedwardoya → Prince Edward Island",
    "201.3: nigerelva → Niger",
    "201.3: senegalelva → Senegal",
    "16.1: gorokake → goro",
    "16.1: napoleonkake → napoleon",
    "26.1: thousandislanddressing → thousand island",
    "29.4: mountpilatus → Pilatus",
    "12.1: pepperpotsoup → pepperpot",
    "13.5: eiketre → eik",
    "13.5: furutre → furu",
    "13.5: grantre → gran",
    "13.5: bjorketre → bjørk",
    "13.5: boketre → bøk",
    "45.5: lillehammerik → Lillehammer",
    "45.5: lorenskogik → Lørenskog",
    "45.5: haslelorenil → Hasle-Løren",
    "45.5: vikingik → Viking",
    "45.5: hamarik → HamKam",
    "84.7: mississippielva → Mississippi",
    "84.7: orinocoelva → Orinoco",
    "84.7: paranaelva → Paraná",
    "106.1: kanelpulver → kanel",
    // The wave of 10.12.2026 (days 258–469): the same thing by another name ("Molde FK", "Mount Kenya", "-øya", "-fjorden", "lundefugl").
    "2.3: lundefugl → lunde",
    "2.3: duefugl → due",
    "2.3: tranefugl → trane",
    "10.1: dalgonakaffe → dalgona",
    "11.1: macadamianotter → macadamia",
    "16.1: battenbergkake → battenberg",
    "26.1: saucesupreme → suprême sauce",
    "26.1: saucerobert → robert",
    "29.4: kenyafjellet → Mount Kenya",
    "29.4: mountstanley → Stanley",
    "29.4: mountelgon → Elgon",
    "29.4: mountkailash → Kailash",
    "29.4: athosfjellet → Athos",
    "29.4: mountroraima → Roraima",
    "29.4: mounttaranaki → Taranaki",
    "33.1: kaffeis → kaffe",
    "33.1: mandelis → mandel",
    "33.1: peanottis → peanøttsmør",
    "34.1: digestivekjeks → havrekjeks",
    "36.7: navassaoya → Navassa",
    "36.7: navassaisland → Navassa",
    "45.5: moldefk → Molde",
    "45.5: skbrann → Brann",
    "45.5: ikstart → Start",
    "45.5: mossfk → Moss",
    "48.3: mountontake → Ontake",
    "48.3: mountaso → Aso",
    "48.3: mounttaranaki → Taranaki",
    "50.1: sitronsoda → sitronbrus",
    "51.7: sommaroya → Sommarøy",
    "51.7: spitsbergenoya → Spitsbergen",
    "51.7: dolmoy → Dolmøya",
    "51.7: tysnesoy → Tysnes",
    "51.7: lindoy → Lindøya",
    "51.7: ellingsoy → Ellingsøya",
    "51.7: valderoy → Valderøya",
    "59.1: ramennudler → ramen",
    "76.3: iguazufalls → Iguazú",
    "76.3: kaieteurfalls → Kaieteur",
    "110.1: limepai → limeterte",
    "132.2: johannespaul → Johannes Paul II",
    "147.4: wakeisland → Wake",
    "147.4: pitcairnisland → Pitcairn",
    "147.4: clippertonoya → Clipperton",
    "147.4: clippertonisland → Clipperton",
    "147.4: wakeoya → Wake",
    "147.4: bakeroya → Baker",
    "147.4: howlandoya → Howland",
    "147.4: howlandisland → Howland",
    "147.4: jarvisoya → Jarvis",
    "165.3: kamtsjatkaelva → Kamtsjatka",
    "189.3: ascensionisland → Ascension",
    "189.3: newfoundlandoya → Newfoundland",
    "189.3: capebretonisland → Cape Breton",
    "189.3: fogoisland → Fogo",
    "189.3: hiltonheadisland → Hilton Head",
    "262.1: clippertonoya → Clipperton",
    "262.1: clippertonisland → Clipperton",
    "317.3: taysachssykdom → Tay-Sachs",
    "324.5: wpwsyndrom → Wolff-Parkinson-White",
    "367.5: lotusblomst → lotus",
    "410.2: sommaroy → Sommarøya",
    "410.2: karlsoy → Karlsøya",
    "410.2: rolvsoy → Rolvsøya",
    "411.4: ehlersdanlossyndrom → Ehlers-Danlos",
    "420.2: amundringnesisland → Amund Ringnes",
    "420.2: ellefringnesisland → Ellef Ringnes",
    "420.2: rolvsoy → Rolvsøya",
    "420.2: gimsoy → Gimsøya",
    "427.3: lakselv → Lakselva",
    "436.1: gimsoy → Gimsøya",
    "444.1: ellingsoy → Ellingsøya",
    "444.1: valderoy → Valderøya",
    "444.2: creutzfeldtjakobssykdom → kugalskap",
    "444.2: lymedisease → borreliose",
    "448.3: foldafjorden → Folda",
    "448.3: balsfjord → Balsfjorden",
    "448.3: beisfjord → Beisfjorden",
    "448.3: batsfjord → Båtsfjorden",
    // Grundigere lister for dag 258–469 (11.12.2026): the same thing written as a compound or with its suffix.
    "4.3: haifisk → hai",
    "10.3: shiitakesopp → shiitake",
    "10.3: enokisopp → enoki",
    "13.5: rognetre → rogn",
    "13.5: asketre → ask",
    "13.5: almetre → alm",
    "13.5: lerketre → lerk",
    "13.5: hestekastanjetre → hestekastanje",
    "22.3: lovetannblomst → løvetann",
    "22.7: namsenelva → Namsen",
    "26.1: choronsaus → sauce choron",
    "26.1: ponzusaus → ponzu",
    "26.1: srirachasaus → sriracha",
    "29.4: mountvesuvius → Vesuv",
    "34.1: amarettikjeks → amaretti",
    "45.5: fanail → Fana",
    "55.4: housemusic → house",
    "55.4: housemusikk → house",
    "55.4: trapmusic → trap",
    "59.1: udonnudler → udon",
    "59.1: sobanudler → soba",
    "106.1: ingefaerpulver → ingefær",
    "106.3: namsenelva → Namsen",
    "290.1: navassaoya → Navassa Island",
    "290.1: bakeroya → Baker Island",
    "290.1: howlandoya → Howland Island",
    "290.1: jarvisoya → Jarvis Island",
    "324.5: raynaudssyndrom → Raynauds fenomen",
    "393.3: naeroy → Nærøya",
    "410.2: tranoy → Tranøya",
    "411.4: raynaudssykdom → Raynauds fenomen",
    "420.2: karlsoy → Karlsøya",
    "420.2: tranoy → Tranøya",
    "420.2: sommaroy → Sommarøya",
    "436.1: fugloya → Fugløy",
    "448.3: grotfjord → Grøtfjorden",
    "448.3: kaldfjord → Kaldfjorden",
    "448.3: glomfjord → Glomfjorden",
    "448.3: sigerfjord → Sigerfjorden",
  ])
  const g = krysstest()
  // 1. Related prompts (sharing answers, see `BESLEKTET`): a hand-written answer or wrong answer of one is never
  // another's answer by accident. Every key of every related pair is tried. A compound of an answer that a close prompt
  // has with it ("vannsalamander", see `finnKjentSammensatt`) is let through on purpose; about one in eight does not
  // fit the prompt all the same, so they are counted and must stay few.
  const feil: string[] = []
  const sammensatt = new Set<string>()
  let provd = 0
  for (const [a, b] of g.par) {
    const { o, hvor } = g.alle[a]
    for (const k of [...g.kuraterte[b], ...g.alle[b].o.nei]) {
      if (o.indeks.has(k) || o.nei.has(k)) continue
      provd++
      const i = finnAlternativ(o, k)
      if (i === null || g.bevisst(o, k, i)) continue
      if (i === kjentSammensatt(o, k)) {
        sammensatt.add(`${a}|${k}`)
        continue
      }
      const linje = `${hvor}: ${k} → ${o.alternativer[i].vis}`
      if (!godkjent.has(linje) && !feil.includes(linje)) feil.push(linje)
    }
  }
  assert.ok(g.par.length > 5000, `bare ${g.par.length} beslektede par`)
  assert.deepEqual(feil, [])
  assert.ok(sammensatt.size / provd <= 0.004, `${sammensatt.size} av ${provd} sammensetninger godtatt`)
})

test("6/7-stegern: svar fra ubeslektede spørsmål godtas nesten aldri", () => {
  // 2. Unrelated prompts: a sample of every prompt against every 500th key of the bank. The game is kind here (a
  // real word may have one typo from six letters, a part of a name counts), so a few hits are fine, at most 3 ‰.
  const g = krysstest()
  const besl = new Set(g.par.map(([a, b]) => `${a}|${b}`))
  const nokler = [...g.hvor.keys()]
  const STEG = 500
  const treff: string[] = []
  let n = 0
  g.alle.forEach(({ o, hvor }, a) => {
    for (let j = a % STEG; j < nokler.length; j += STEG) {
      const k = nokler[j]
      if (o.indeks.has(k) || o.nei.has(k) || g.hvor.get(k)!.some((b) => besl.has(`${a}|${b}`))) continue
      n++
      const i = finnAlternativ(o, k)
      if (i !== null && !g.bevisst(o, k, i)) treff.push(`${hvor}: ${k} → ${o.alternativer[i].vis}`)
    }
  })
  assert.ok(n > 100000, `bare ${n} prøver`)
  assert.ok(treff.length / n <= 0.003, `${treff.length} av ${n} godtatt:\n${treff.slice(0, 60).join("\n")}`)
})

let krysstestGrunnlag: ReturnType<typeof byggKrysstest> | null = null
const krysstest = () => (krysstestGrunnlag ??= byggKrysstest())

/** The bank's prompts with their hand-written keys, which pairs of them are related, and the deliberate matches. */
function byggKrysstest() {
  const alle = stegernDager.flatMap((d, i) => [...d.sporsmal, d.finale].map((s, j) => ({ hvor: `${i + 1}.${j === 5 ? 7 : j + 1}`, o: byggOppgave(s) })))
  // Only hand-written keys are real words (see `hentKjente`); the open-data extras are read like any typed text.
  const kuraterte = alle.map(({ o }) => new Set([...o.indeks].filter(([, i]) => !o.alternativer[i].ekstra).map(([k]) => k)))
  const hvor = new Map<string, number[]>()
  kuraterte.forEach((ks, nr) => {
    for (const k of ks) {
      const l = hvor.get(k)
      if (l) l.push(nr)
      else hvor.set(k, [nr])
    }
  })
  // The same rule as the game's `erBeslektet`: enough shared answers (or one's wrong answer the other's answer).
  const beslektet = (a: number, b: number) => {
    const [A, B] = [kuraterte[a], kuraterte[b]]
    const krav = Math.max(BESLEKTET.minDelte, BESLEKTET.minAndel * Math.min(A.size, B.size))
    let n = 0
    for (const x of alle[a].o.nei) if (B.has(x)) n++
    for (const x of alle[b].o.nei) if (A.has(x)) n++
    const [liten, stor] = A.size < B.size ? [A, B] : [B, A]
    for (const x of liten) if (n >= krav || (stor.has(x) && ++n >= krav)) break
    return n >= krav
  }
  const par: [number, number][] = []
  kuraterte.forEach((ks, a) => {
    const andre = new Set<number>()
    for (const k of [...ks, ...alle[a].o.nei]) for (const b of hvor.get(k) ?? []) if (b !== a) andre.add(b)
    for (const b of andre) if (beslektet(a, b)) par.push([a, b])
  })
  // Deliberate matches, not accidents: another curated name of the same thing ("mayo" for majones), an official
  // Ordbøkene inflection of a common noun ("mandariner"), the same number written another way ("31" or "trettien"),
  // a sequel of a listed work ("toystory2"), and a real word that can only mean this answer here (`kjentNaer`: the
  // same person, a name only one answer has, the same sound or two swapped letters).
  const bevisst = (o: ReturnType<typeof byggOppgave>, k: string, i: number) =>
    i === finnViaAlias(o, k, tallIOrd(k)) ||
    i === finnBoydKjent(o, k, k) ||
    ((/\d/.test(k) || kanoniser(k) !== kanoniser(k, "ingen")) && o.kanonIndeks.get(kanoniser(k)) === i) ||
    i === oppfolgerAv(o, k) ||
    i === kjentNaer(o, k)
  return { alle, kuraterte, hvor, par, bevisst }
}
