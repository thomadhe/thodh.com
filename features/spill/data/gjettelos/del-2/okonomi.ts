import { lag } from "../typer"

// Økonomi, andre runde. Norske tall fra Norges Bank, NBIM og Skatteetaten; selskapstall fra årsrapportene;
// internasjonale tall fra BIS og verdens sentralbanker; historie fra Store norske leksikon og Britannica.
// "anslag" er tall man må resonnere seg fram til (hvor mange, hvor mye, hvor ofte); "fakta" er oppslag, mål og årstall.

export const okonomi = [
  ...lag("okonomi", "anslag", [
    ["walmart", 2, "Hvor mange ansatte har Walmart, verdens største private arbeidsgiver?", "ansatte", 2100000, "Walmart", { ca: true, per: "2025" }],
    ["amazon-ansatte", 2, "Hvor mange ansatte hadde Amazon ved utgangen av 2024?", "ansatte", 1556000, "Amazon", { ca: true, per: "2024" }],
    ["apple-omsetning", 2, "Hvor mange dollar omsatte Apple for i regnskapsåret 2024?", "dollar", 391000000000, "Apple", { ca: true, per: "2024", info: "Rundt halvparten kom fra iPhone." }],
    ["bitcoin-utvunnet", 2, "Det kan finnes 21 millioner bitcoin. Hvor mange var utvunnet ved utgangen av 2025?", "bitcoin", 19970000, "Bitcoin-protokollen (utregnet)", { ca: true, per: "2025", info: "Den siste bitcoinen ventes rundt år 2140." }],
    ["ikea-katalog", 2, "Hvor mange eksemplarer ble IKEA-katalogen trykket i da opplaget var størst, i 2016?", "eksemplarer", 200000000, "IKEA", { ca: true, info: "Den siste katalogen kom i 2021." }],
    ["rolex", 2, "Hvor mange klokker lager Rolex i løpet av et år?", "klokker", 1200000, "Morgan Stanley og LuxeConsult", { ca: true, per: "2023", info: "Rolex oppgir ikke tallet selv." }],
    ["fort-knox", 2, "Hvor mange tonn gull ligger lagret i Fort Knox i USA?", "tonn", 4580, "U.S. Mint", { ca: true, info: "Omtrent halvparten av USAs gullbeholdning." }],
    ["oljefondet-selskaper", 3, "I hvor mange selskaper eide oljefondet aksjer ved utgangen av 2024?", "selskaper", 8659, "NBIM", { per: "2024" }],
    ["oljefondet-land", 3, "I hvor mange land eide oljefondet aksjer ved utgangen av 2024?", "land", 70, "NBIM", { per: "2024" }],
    ["valutaer", 2, "Hvor mange ulike valutaer er i bruk i verden?", "valutaer", 180, "ISO 4217", { ca: true }],
    ["dollar-andel", 2, "I hvor mange prosent av all valutahandel i verden er amerikanske dollar på den ene siden?", "prosent", 89, "BIS", { ca: true, per: "2025" }],
    ["valutahandel", 2, "Hvor mange dollar handles det for i valutamarkedet i hele verden på en gjennomsnittlig dag?", "dollar", 9.6e12, "BIS", { omfang: "verden", ca: true, per: "2025" }],
    ["kina-eksport", 2, "Hvor mange dollar eksporterte Kina varer for i 2024, mest av alle land?", "dollar", 3.58e12, "Kinas tolletat", { ca: true, per: "2024" }],
    ["black-monday", 3, "Hvor mange prosent falt Dow Jones-indeksen på «svarte mandag» 19. oktober 1987, det største fallet på én dag?", "prosent", 22.6, "Britannica"],
    ["zimbabwe", 3, "Zimbabwe trykket i 2008 en seddel med svært mange nuller. Hvor mange dollar sto det på den?", "dollar", 1e14, "Reserve Bank of Zimbabwe", { info: "Hundre billioner dollar. Pengene var nesten verdiløse på grunn av hyperinflasjon." }],
  ]),
  ...lag("okonomi", "fakta", [
    ["krone-innfort", 2, "Hvilket år fikk Norge kronen som myntenhet?", "årstall", 1875, "Norges Bank", { info: "Den avløste speciedaleren, gjennom Den skandinaviske myntunion." }],
    ["euro-kontanter", 1, "Hvilket år kom eurosedlene og -myntene i bruk?", "årstall", 2002, "Den europeiske sentralbanken"],
    ["krakket", 1, "Hvilket år var krakket på Wall Street som innledet den store depresjonen?", "årstall", 1929, "Britannica"],
    ["nvidia-5000", 2, "Hvilket år ble Nvidia det første selskapet som var verdt 5 billioner dollar på børsen?", "årstall", 2025, "Nasdaq"],
    ["apple-start", 2, "Hvilket år ble Apple grunnlagt?", "årstall", 1976, "Apple"],
    ["inflasjonsmal", 2, "Hvor mange prosent inflasjon i året sikter Norges Bank mot over tid?", "prosent", 2, "Norges Bank"],
    ["matmoms", 2, "Hvor mange prosent moms var det på mat i butikken i Norge i 2025?", "prosent", 15, "Skatteetaten", { per: "2025" }],
    ["sedler-norge", 2, "Hvor mange ulike sedler har Norge?", "sedler", 5, "Norges Bank", { info: "50, 100, 200, 500 og 1000 kroner." }],
    ["mynter-norge", 1, "Hvor mange kroner er den største norske mynten verdt?", "kroner", 20, "Norges Bank"],
    ["satoshi", 3, "Den minste enheten av en bitcoin heter en satoshi. Hvor mange satoshi er én bitcoin?", "satoshi", 100000000, "Bitcoin-protokollen"],
    ["halvering", 3, "Belønningen for å utvinne bitcoin halveres jevnlig. Hvor mange blokker går det mellom hver halvering?", "blokker", 210000, "Bitcoin-protokollen", { info: "Det tilsvarer rundt fire år." }],
    ["dow-jones", 2, "Hvor mange selskaper er med i Dow Jones-indeksen?", "selskaper", 30, "S&P Dow Jones Indices"],
    ["obx", 3, "Hvor mange av de mest omsatte aksjene på Oslo Børs er med i OBX-indeksen?", "aksjer", 25, "Euronext"],
  ]),
  ...lag("okonomi", "anslag", [
    ["milliard-bruke", 2, "Du bruker 10 000 kroner hver dag. Hvor mange år tar det å bruke opp én milliard kroner?", "år", 274, "Utregnet"],
    ["nhs", 2, "Hvor mange ansatte har det offentlige helsevesenet NHS i England?", "ansatte", 1500000, "NHS England", { ca: true }],
    ["iphone-ar", 2, "Hvor mange iPhoner leverte Apple i løpet av 2024?", "iPhoner", 232000000, "IDC", { ca: true, per: "2024" }],
    ["tesla-2024", 3, "Hvor mange biler leverte Tesla i 2024?", "biler", 1789226, "Tesla", { per: "2024", info: "Første gang på rundt ti år at tallet gikk ned." }],
    ["toyota-2024", 2, "Hvor mange biler solgte Toyota-konsernet i 2024, mest av alle bilprodusenter?", "biler", 10800000, "Toyota", { ca: true, per: "2024" }],
    ["nybil-norge", 2, "Hvor mange nye personbiler ble registrert i Norge i 2024?", "personbiler", 128691, "OFV", { per: "2024", info: "Ni av ti var elbiler." }],
    ["fat-bensin", 3, "Hvor mange liter bensin blir det omtrent av ett fat råolje?", "liter", 72, "U.S. Energy Information Administration", { ca: true, info: "Resten blir blant annet diesel, flydrivstoff og asfalt." }],
    ["aramco", 3, "Hvor mange dollar hentet Saudi Aramco inn da selskapet gikk på børs i 2019, verdens største børsnotering?", "dollar", 29400000000, "Saudi Aramco", { ca: true }],
  ]),
  ...lag("okonomi", "fakta", [
    ["oljefat", 2, "Hvor mange liter er ett fat (barrel) olje?", "liter", 159, "U.S. Energy Information Administration", { ca: true }],
  ]),
  ...lag("okonomi", "anslag", [
    ["ikea-varehus", 2, "Hvor mange IKEA-varehus finnes i verden?", "varehus", 480, "Inter IKEA", { ca: true, per: "2024" }],
    ["kaffe-verden", 2, "Hvor mange tonn kaffe produseres i verden i løpet av et år?", "tonn", 10000000, "International Coffee Organization", { ca: true }],
    ["ris-verden", 2, "Hvor mange tonn ris høstes i verden i løpet av et år?", "tonn", 800000000, "FAO", { ca: true }],
    ["stal-verden", 2, "Hvor mange tonn stål ble produsert i verden i 2024?", "tonn", 1880000000, "worldsteel", { ca: true, per: "2024", info: "Over halvparten i Kina." }],
    ["sement-verden", 3, "Hvor mange tonn sement produseres i verden i løpet av et år?", "tonn", 4000000000, "U.S. Geological Survey", { ca: true }],
    ["aluminium-verden", 3, "Hvor mange tonn aluminium ble produsert i verden i 2024?", "tonn", 72000000, "International Aluminium Institute", { ca: true, per: "2024" }],
  ]),
  ...lag("okonomi", "anslag", [
    ["kakao-verden", 2, "Hvor mange tonn kakaobønner høstes i verden i løpet av et år?", "tonn", 4800000, "International Cocoa Organization", { ca: true, info: "Rundt to tredeler kommer fra Vest-Afrika." }],
    ["sukker-verden", 2, "Hvor mange tonn sukker produseres i verden i løpet av et år?", "tonn", 180000000, "FAO", { ca: true }],
    ["hvete-verden", 2, "Hvor mange tonn hvete høstes i verden i løpet av et år?", "tonn", 790000000, "FAO", { ca: true }],
    ["kobber-verden", 3, "Hvor mange tonn kobber ble utvunnet fra gruvene i verden i 2024?", "tonn", 23000000, "U.S. Geological Survey", { ca: true, per: "2024" }],
    ["solv-verden", 3, "Hvor mange tonn sølv utvinnes fra gruvene i verden i løpet av et år?", "tonn", 26000, "The Silver Institute", { ca: true }],
    ["litium-verden", 3, "Hvor mange tonn litium ble utvunnet i verden i 2024?", "tonn", 240000, "U.S. Geological Survey", { ca: true, per: "2024", info: "Det meste brukes i batterier." }],
  ]),
]
