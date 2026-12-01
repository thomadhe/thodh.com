import type { EnDag } from "../en-typer"

// English twin of ../dager-3.ts (days 11–12), same order.
export const enDager3: EnDag[] = [
  {
    sporsmal: [
      {
        tekst: "Name an edible nut or seed",
        alias: {
          "peanøtt": "peanut/peanuts/groundnut", "valnøtt": "walnut/walnuts", "hasselnøtt": "hazelnut/hazelnuts", "mandel": "almond/almonds",
          "cashewnøtt": "cashew nut/cashews", "pistasj": "pistachio/pistachios", "kokosnøtt": "coconut", "solsikkefrø": "sunflower seeds/sunflower seed",
          "paranøtt": "Brazil nut/Brazil nuts", "pekannøtt": "pecan/pecans", "macadamia": "macadamia/macadamia nut", "gresskarkjerner": "pumpkin seeds/pumpkin seed",
          "pinjekjerner": "pine nuts/pine nut", "chiafrø": "chia seeds/chia", "linfrø": "flaxseed/linseed/flax seeds", "sesamfrø": "sesame seeds/sesame seed",
          "kastanje": "chestnut/chestnuts", "hampefrø": "hemp seeds", "valmuefrø": "poppy seeds", "bokhvete": "buckwheat", "kakaobønne": "cocoa bean/cacao bean",
          "kaffebønne": "coffee bean/coffee beans", "sennepsfrø": "mustard seeds", "fennikelfrø": "fennel seeds", "karve": "caraway/caraway seeds",
          "tigernøtt": "tiger nut/tiger nuts", "kolanøtt": "kola nut/cola nut", "betelnøtt": "betel nut/areca nut", "sheanøtt": "shea nut",
          "kukuinøtt": "kukui nut", "bambaranøtt": "Bambara groundnut", "pilinøtt": "pili nut",
        },
      },
      { tekst: "Name a country that borders Italy" },
      {
        tekst: "Name a member of the deer family",
        alias: {
          "elg": "moose/elk", "rådyr": "roe deer", "hjort": "red deer", "reinsdyr": "reindeer/caribou", "dåhjort": "fallow deer", "sikahjort": "sika deer",
          "muntjak": "muntjac", "vannrådyr": "water deer/Chinese water deer", "sambarhjort": "sambar/sambar deer", "aksishjort": "chital/axis deer/spotted deer",
          "mulehjort": "mule deer", "hvithalehjort": "white-tailed deer/whitetail", "sumphjort": "marsh deer", "pampashjort": "pampas deer",
          "sørlig pudu": "southern pudu", "nordlig pudu": "northern pudu", "davidshjort": "Père David's deer", "huemul": "huemul/South Andean deer",
          "brockethjort": "brocket deer/brocket", "timorhjort": "Rusa deer/Javan rusa", "tufthjort": "tufted deer",
        },
        nei: "antelope, gazelle, gnu, wildebeest, impala, musk ox, muskox, musk deer",
      },
      {
        tekst: "Name a character from Thorbjørn Egner's stories",
        alias: {
          "Kasper": "Casper", "Jesper": "Jasper", "Jonatan": "Jonathan", "Baktus": "Bactus", "Mikkel Rev": "Mikkel Fox", "Klatremus": "Climbing Mouse",
          "Politimester Bastian": "Constable Bastian/Police Chief Bastian", "Tante Sofie": "Aunt Sofie/Aunt Sophie", "Pinnsvinet": "the Hedgehog",
          "Løven": "the Lion", "Bakermester Harepus": "Baker Hare", "Trikkefører Syversen": "Tram Driver Syversen", "Barberer Sørensen": "Barber Sørensen",
          "Fru Bastian": "Mrs Bastian/Mrs. Bastian", "Kamelen": "the Camel", "Pølsemakeren": "the Sausage Maker", "Bakeren": "the Baker", "Haremor": "Mother Hare",
        },
      },
      { tekst: "Name one of Oslo's 15 boroughs" },
    ],
    finale: { tekst: "Name an NBA team" },
  },
  {
    sporsmal: [
      {
        tekst: "Name a soup",
        alias: {
          "tomatsuppe": "tomato soup", "kyllingsuppe": "chicken soup", "fiskesuppe": "fish soup", "ertesuppe": "pea soup/split pea soup",
          "løksuppe": "French onion soup/onion soup", "grønnsakssuppe": "vegetable soup", "blomkålsuppe": "cauliflower soup", "betasuppe": "beta soup",
          "aspargessuppe": "asparagus soup", "sjampinjongsuppe": "mushroom soup/cream of mushroom", "kjøttsuppe": "meat soup/beef soup",
          "linsesuppe": "lentil soup", "gulasjsuppe": "goulash soup/goulash", "gulrotsuppe": "carrot soup", "borsjtsj": "borscht/borsch",
          "miso": "miso soup/miso", "gresskarsuppe": "pumpkin soup", "potetsuppe": "potato soup", "purreløksuppe": "leek soup/potato and leek soup",
          "brokkolisuppe": "broccoli soup", "hummersuppe": "lobster soup/lobster bisque", "hønsesuppe": "chicken broth/hen soup",
          "bergensk fiskesuppe": "Bergen fish soup", "sodd": "sodd/mutton soup", "rosinsuppe": "raisin soup", "fruktsuppe": "fruit soup",
          "wonton": "wonton soup/wonton", "buljong": "broth/bouillon/stock",
        },
      },
      {
        tekst: "Name a country that starts with S",
        svar: "#ES, #SE, #CH | #SY, #SG, #SA, #ZA, #KR | #SN, #SK, #SI, #RS, #SO, #SD | #SS, #SR, #SC, #SL, #LK, #WS, #SB | @start:S",
      },
      {
        tekst: "Name a monkey, ape or other primate",
        alias: {
          "sjimpanse": "chimpanzee/chimp", "orangutang": "orangutan/orang-utan", "bavian": "baboon", "makak": "macaque", "kapusinerape": "capuchin/capuchin monkey",
          "edderkoppape": "spider monkey", "menneske": "human/humans/human being", "brøleape": "howler monkey", "ekorn-ape": "squirrel monkey",
          "silkeape": "marmoset", "neseape": "proboscis monkey", "colobus": "colobus/colobus monkey", "galago": "galago/bushbaby/bush baby",
          "rhesusape": "rhesus macaque/rhesus monkey", "japansk makak": "Japanese macaque/snow monkey", "berberape": "Barbary macaque/Barbary ape",
          "gullsnøbbeape": "golden snub-nosed monkey", "titi": "titi monkey/titi", "nattape": "night monkey/owl monkey", "sakiape": "saki/saki monkey",
          "vervetape": "vervet monkey/vervet", "diana-ape": "Diana monkey", "hulok": "hoolock gibbon/hoolock", "gylden løveape": "golden lion tamarin",
          "pygmésilkeape": "pygmy marmoset",
        },
      },
      { tekst: "Name an actor who has played James Bond", nei: "Idris Elba, Henry Cavill, Tom Hardy" },
      {
        tekst: "Name a punctuation mark",
        alias: {
          "punktum": "full stop/period/dot", "komma": "comma", "spørsmålstegn": "question mark", "utropstegn": "exclamation mark/exclamation point",
          "kolon": "colon", "semikolon": "semicolon", "bindestrek": "hyphen", "apostrof": "apostrophe",
          "anførselstegn": "quotation marks/quotation mark/quotes/inverted commas/speech marks", "tankestrek": "dash/en dash/em dash",
          "parentes": "brackets/parentheses/parenthesis/round brackets", "skråstrek": "slash/forward slash/stroke", "tre prikker": "ellipsis/dot dot dot",
          "klammeparentes": "square brackets/square bracket", "bakstrek": "backslash", "krøllparentes": "curly brackets/braces/curly braces",
          "asterisk": "asterisk/star", "et-tegn": "ampersand/and sign", "krøllalfa": "at sign/at symbol",
        },
      },
    ],
    finale: { tekst: "Name a club that has played in the Premier League", nei: "Celtic, Rangers" },
  },
]
