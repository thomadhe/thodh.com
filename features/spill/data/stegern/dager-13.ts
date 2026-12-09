import { dag, sp } from "./typer"

// Days 56–60.
export const dager13 = [
  dag(
    sp(
      "Nevn noe man pynter juletreet med",
      "julekuler/kuler, stjerne/toppstjerne, lys/lysslynge/lyslenke, glitter | flagg/flaggranke, englehår, julekurver/kurver, papirlenker/lenker, engler, istapper, nisser, kongler | pyntehjerter/hjerter, glassfugler, pepperkaker, girlander, spir, kremmerhus, sukkerstenger/polkagriser, bjeller, snøkrystaller/snøflak,, trefigurer,,| popkornranker, epler, tranebærranker,, rød sløyfe/sløyfer, papirstjerner, halmpynt/halmfigurer,,| fugler med fjærhale, bomullsdotter, sjokoladekuler, marsipangris, tinnsoldater",
    ),
    sp("Nevn et land som har arrangert vinter-OL", "#NO, #US, #CN | #IT, #FR, #CA, #JP, #CH | #AT, #DE, #RU/Sovjetunionen, #KR | #BA/Jugoslavia | ", { nei: "Sverige, Finland, Spania, Hellas, Brasil" }),
    sp(
      "Nevn en tegneserie eller tegneseriestripe",
      "Donald Duck, Pondus, Nemi, Lunch | Calvin og Hobbes/Tommy og Tigern, Garfield/Pusur, Tintin, Asterix, Lucky Luke, Fantomet, Knøttene/Peanuts, Hårek/Hägar, Smurfene, Batman, Spider-Man/Spiderman, Superman | Rocky, Zits, Hjalmar, Blondie, Billy, Nr. 91 Stomperud/Stomperud, Dilbert, Pyton, M, Elg, Sprint/Sprint og Sprell, Morten, Kollektivet,, Svein og Rotta, Ernie,, Gnist,, Bestis,, Marvel, X-Men, Avengers, Watchmen, Sandman, Maus, Persepolis, One Piece, Naruto, Dragon Ball,| Knoll og Tott, Mikke Mus, Lynvingen, Tarzan, Prins Valiant, Modesty Blaise, Agent X9,, Corto Maltese, Valerian, Blueberry, Spirou, Gaston, Blake og Mortimer, Iznogood, Yoko Tsuno, Thorgal, Sølvpilen, Agent 327,, Ensomme Ulv, Larsons gale verden/The Far Side, Andy Capp,,, Frank,| Fakta om Finland,,,",
    ),
    sp(
      "Nevn et nordisk land eller selvstyrt område",
      "Norge, Sverige, Danmark | Finland, Island | Grønland, Færøyene | Åland | ",
      { nei: "Estland, Skottland, Russland, Tyskland, Baltikum, Svalbard, Jan Mayen" },
    ),
    sp(
      "Nevn en kjent bro",
      "Golden Gate/Golden Gate Bridge, Tower Bridge, Øresundsbroen/Øresundsbrua, Brooklyn Bridge | Ponte Vecchio, Karlsbroen, Rialtobroen, Sydney Harbour Bridge, Storebæltsbroen, Hålogalandsbrua, Hardangerbrua, Atlanterhavsveien/Storseisundbrua, Puddefjordsbroen, Svinesundsbrua, London Bridge | Tjeldsundbrua, Helgelandsbrua, Askøybrua, Nordhordlandsbrua, Bergsøysundbrua, Stavanger bybru, Tromsøbrua,, Millau-viadukten/Millau, Forth Bridge, Pont du Gard, Pont Neuf, Bosporusbroen, 25. april-broen, Vasco da Gama-broen, Kjedebroen/Széchenyi, Stari Most/Mostar-broen, Rainbow Bridge, Bay Bridge, Verrazzano, Manhattan Bridge, George Washington Bridge, Akashi Kaikyo, Hong Kong–Zhuhai–Macau-broen,| Mackinac Bridge, Sunshine Skyway, Seven Mile Bridge, Kapellbrücke, Ponte Sant'Angelo,, Kintai-broen, Helix Bridge, Gateshead Millennium Bridge, Millennium Bridge, Clifton Suspension Bridge, Humber Bridge, Erasmusbroen, Pont Alexandre III, Pont des Arts,,, Sotrabrua, Lysefjordbrua, Stordabrua, Osterøybrua, Bømlabrua, Kvalsundbrua, Rombaksbrua, Saltstraumbrua, Gjemnessundbrua,, Varodd-brua, Brevik bru, Grenland bru, Drammensbrua,| Ponte della Costituzione,,, Rio–Niterói-broen, Danyang–Kunshan-viadukten, Lake Pontchartrain Causeway, Confederation Bridge, Quebec Bridge, Capilano, Tsing Ma",
    ),
    sp(
      "Nevn en kjent oppdagelsesreisende",
      "Roald Amundsen/Amundsen, Fridtjof Nansen/Nansen, Christofer Columbus/Columbus, Thor Heyerdahl/Heyerdahl | Marco Polo, Magellan/Ferdinand Magellan, Vasco da Gama, Leiv Eiriksson, James Cook/Kaptein Cook, Robert Falcon Scott/Scott, Ernest Shackleton/Shackleton, Edmund Hillary/Hillary | Eirik Raude, Tenzing Norgay/Tenzing, David Livingstone/Livingstone, Henry Morton Stanley/Stanley, Hernán Cortés/Cortés, Francisco Pizarro/Pizarro, Henry Hudson/Hudson, John Cabot/Cabot, Amerigo Vespucci/Vespucci, Francis Drake/Drake, Vitus Bering/Bering, Willem Barentsz/Barents, Robert Peary/Peary, Liv Arnesen, Børge Ousland/Ousland, Cecilie Skog, Erling Kagge/Kagge, Otto Sverdrup/Sverdrup, Hjalmar Johansen, Helge Ingstad/Ingstad, Ibn Battuta, Neil Armstrong/Armstrong, Juri Gagarin/Gagarin | Carsten Borchgrevink/Borchgrevink, Anne Stine Ingstad, Zheng He, Alexander von Humboldt/Humboldt, Meriwether Lewis/Lewis, William Clark, Matthew Henson, Ann Bancroft, Abel Tasman/Tasman, Bartolomeu Dias/Dias, Jacques Cartier/Cartier, Samuel de Champlain/Champlain, Juan Ponce de León, Hernando de Soto, Francisco de Orellana, Burke, Wills, Douglas Mawson, Richard Byrd,, Jacques Cousteau/Cousteau, Alexandra David-Néel, Gertrude Bell, Isabella Bird, Ida Pfeiffer, Freya Stark, Nellie Bly, Valentina Teresjkova | Pytheas, Hanno, Xuanzang, Giovanni da Pian del Carpine, William av Rubruck, Willem Janszoon, Jean-François de La Pérouse/La Pérouse, Louis Antoine de Bougainville/Bougainville, George Vancouver/Vancouver, Alexander Mackenzie, Simon Fraser, John Franklin/Franklin, James Clark Ross, Fabian Gottlieb von Bellingshausen, Adolf Erik Nordenskiöld/Nordenskiöld, Salomon August Andrée/Andrée, Umberto Nobile/Nobile, Sven Hedin/Hedin, Knud Rasmussen/Rasmussen, Monica Kristensen, Ragnar Thorseth, Lars Monsen",
    ),
  ),
  dag(
    sp(
      "Nevn en kyllingrett",
      "kyllinggryte, kyllingsalat, butter chicken, kyllingwok | kylling tikka masala/tikka masala, kyllingnuggets/nuggets, grillet kylling/grillkylling, kyllingvinger/chicken wings/wings, kyllingburger, coq au vin, kyllingsuppe, kylling i karri/karrikylling, kyllingfilet | kylling cæsar/caesarsalat, kyllingtaco, kyllingfajitas, sursøt kylling, kung pao-kylling, general tso, sesamkylling, teriyakikylling, yakitori, karaage, kyllingklubber, kyllingkjøttboller, kylling cordon bleu/cordon bleu, kyllinglasagne, pollo alla cacciatora, kylling marsala, piccata, arroz con pollo, kyllingpai, kyllingpizza, tandoorikylling, kylling korma, kyllingbiryani, satay/kyllingspyd, kylling parmigiana/chicken parm, chicken Kiev/kyllingkiev, buffalo wings | jerk chicken, peri-peri-kylling, adobo, tinola, chicken and waffles, chicken pot pie, coronation chicken, doro wat, poulet yassa, mole poblano, pollo asado, hainankylling, khao man gai, gai yang, larb gai, oyakodon, tsukune, dakgalbi, samgyetang,, kylling stroganoff, kyllinggrateng, kyllingbryst med bacon, kyllingruller | beggar's chicken, kylling Chasseur, poussin, coq au Riesling, waterzooi, chicken à la king,",
    ),
    sp("Nevn et land som grenser til Mosambik", "#ZA, #TZ | #ZW, #MW, #ZM | #SZ | | @naboer:MZ"),
    sp(
      "Nevn en kjent statue eller et monument",
      "Frihetsgudinnen, Kristusstatuen/Cristo Redentor, Den lille havfrue/Den lille havfruen, Sfinksen | Manneken Pis, David/Michelangelos David, Tenkeren, Sinnataggen, Monolitten/Vigelandsmonolitten, Mount Rushmore, Moai/Påskeøya-statuene, Terrakottahæren | Lincoln Memorial, Washington Monument, Triumfbuen, Brandenburger Tor, Nelsonsøylen/Nelson's Column, Moderlandet kaller/The Motherland Calls, Venus fra Milo, Nike fra Samothrake/Den bevingede seier, Pietà, Hachiko-statuen/Hachiko, Wall Street-oksen/Charging Bull, Fearless Girl, Angel of the North, Sverd i fjell, Rocky-statuen, Kolossen på Rhodos, Zevsstatuen i Olympia | Statue of Unity, Spring Temple Buddha, Leshan-Buddha, Kamakura-Buddha/Den store Buddha,, Abu Simbel, Gateway Arch, Atomium,, Peter Pan-statuen, Paddington-statuen, Greyfriars Bobby, Kong Haakon VII-statuen, Christian IV-statuen, Holberg-statuen, Ole Bull-statuen, Tordenskiold-statuen,,,,, Haraldshaugen,|, Jeanneke Pis,,, Kim Il-sung-statuene, Ushiku Daibutsu, Mother Armenia, Nelson Mandela-statuen, African Renaissance Monument,, Laokoon, Discobolos/Diskoskasteren, Augustus fra Prima Porta, Marcus Aurelius-rytterstatuen, Gattamelata, Il Porcellino, Kapitolske ulvinne/Lupa Capitolina, Neptun-fontenen, Bremer Stadtmusikanten, Roland i Bremen",
    ),
    sp(
      "Nevn et skolefag",
      "matte/matematikk, norsk, engelsk, gym/kroppsøving | naturfag, samfunnsfag, KRLE/RLE/religion, musikk, kunst og håndverk/forming, mat og helse/heimkunnskap, historie, geografi | tysk, fransk, spansk, fysikk, kjemi, biologi, IT/informasjonsteknologi, programmering, valgfag, samisk, sosiologi, psykologi, filosofi, økonomi, rettslære, markedsføring, entreprenørskap, drama, dans | latin, medier og kommunikasjon, arbeidslivsfag, utdanningsvalg, friluftsliv, design, geofag, teknologi og forskningslære, sosialkunnskap, politikk og menneskerettigheter, historie og filosofi, kinesisk, russisk, italiensk, japansk, arabisk, bedriftsøkonomi, næringslivsøkonomi, fysisk aktivitet og helse, toppidrett,| gresk, norrønt, kristendomskunnskap, sløyd, håndarbeid,, regning,, tegning,",
    ),
    sp(
      "Nevn en type bil eller kjøretøy",
      "SUV, stasjonsvogn, sedan, elbil | sportsbil, varebil, lastebil, pickup, cabriolet/kabriolet, hatchback, minibuss, kombi, buss, traktor, motorsykkel | coupé, limousine, crossover, flerbruksbil/MPV, roadster, terrengbil/jeep, kassebil, tankbil, søppelbil, brannbil, ambulanse, politibil, drosje/taxi, campingbil/bobil, hybridbil/hybrid, hydrogenbil, veteranbil, rallybil, formel 1-bil, gokart, golfbil, ATV/firehjuling, snøscooter, beltebil, moped, scooter | dumper, hjullaster, gravemaskin, mobilkran, betongbil, slepebil, semitrailer/vogntog, trekkvogn, tippbil, kranbil, feiebil, brøytebil, kjølebil,,, pansret kjøretøy, stridsvogn, panservogn, amfibiekjøretøy, militærjeep, monstertruck, dragster, stock car, buggy, sandbuggy, lowrider, hot rod, muscle car, pony car, kei car, mikrobil, trehjulsbil, tuk-tuk | landau, phaeton, brougham, shooting brake, targa, fastback, notchback, spider/spyder, barchetta",
    ),
    sp(
      "Nevn en norsk nobelprisvinner",
      "Bjørnstjerne Bjørnson/Bjørnson, Knut Hamsun/Hamsun, Sigrid Undset/Undset, Fridtjof Nansen/Nansen, Jon Fosse/Fosse | May-Britt Moser, Edvard Moser, Ragnar Frisch/Frisch | Christian Lous Lange/Christian Lange/Lange, Odd Hassel/Hassel, Lars Onsager/Onsager, Ivar Giæver/Giæver/Giaever, Trygve Haavelmo/Haavelmo, Finn Kydland/Finn E. Kydland/Kydland | | ",
      { nei: "Henrik Ibsen, Ibsen, Edvard Munch, Roald Amundsen, Thor Heyerdahl, Gro Harlem Brundtland" },
    ),
  ),
  dag(
    sp(
      "Nevn noe du har i fredagstacoen",
      "kjøttdeig, lefse/tortilla/tortillalefse, ost/revet ost, salsa/tacosaus | rømme, mais, agurk, tomat, salat/isbergsalat, paprika, løk, rødløk, guacamole, avokado, tacokrydder, tacoskjell, nachos/tacochips | bønner, jalapeños/jalapeño, kylling, ananas, ris, koriander, lime, chili, cheddar, kyllingkjøttdeig, karbonadedeig, kidneybønner, bønnemos, pico de gallo, sjampinjong/sopp, vårløk, oliven, purre, kål, rødkål, cherrytomater | crème fraîche, yoghurtdressing, sriracha, hot sauce/chilisaus, syltet rødløk, sylteagurk, mango, granateple, fetaost, halloumi, reker, laks, tofu, soyafarse, quorn, linser, søtpotet, egg, bacon, pulled pork, kebabkjøtt, hvitløksdressing | queso, cotija, chipotle, chiles, tomatillo, pico,, chorizo, carnitas, al pastor, barbacoa,",
    ),
    sp("Nevn et land som grenser til Zambia", "#ZW, #CD, #TZ | #AO, #MZ, #MW | #NA, #BW | | @naboer:ZM"),
    sp(
      "Nevn en hundekommando",
      "sitt, ligg, dekk, bli | kom, plass, hit, apport, gi labb/labb, fot, rull rundt | snurr, vent, nei, slipp, søk, stå, hopp, bjeff/si fra, ut, inn, ned, opp, stopp, rolig, ta, gi, finn, spor, bra/flink | ved siden, hæl, rygge, krabb, sov/død, high five/gi fem, lukk døra, vink, buk, slalåm, over, gjennom, under, sitt pent, la være/la den ligge | hold, stille, frys, bak, mellom, rundt, tilbake, kryp",
      { nei: "mjau, voff, sitte, katt" },
    ),
    sp(
      "Nevn en litteratur- eller filmsjanger",
      "krim, thriller, komedie, drama, skrekk | romantikk, fantasy, science fiction/sci-fi, action, western, dokumentar, musikal, animasjon, eventyr, biografi | historisk roman/historisk, novelle, dikt/poesi/lyrikk, essay, satire, tragedie, farse, noir, mysterium, superhelt, dystopi, utopi, gotisk, feelgood, ungdomsroman/young adult, barnebok, grafisk roman, memoarer, selvbiografi, reiseskildring, sakprosa/faglitteratur, skjønnlitteratur, romkom/romantisk komedie, sitcom, krigsfilm | cozy crime, splatter, slasher, mockumentary, road movie, kortfilm, stumfilm, katastrofefilm, heist, spionthriller, psykologisk thriller, magisk realisme, steampunk, cyberpunk, space opera, hard science fiction, chick lit, dramedy, kammerspill, roman, fabel, myte, legende, saga, epos, ballade, sonett, haiku, limerick, aforisme | absurd teater, commedia dell'arte, wuxia, giallo, nordic noir, kitchen sink, film noir, neo-noir, found footage, body horror, folk horror, isekai, shonen, shojo, mecha",
    ),
    sp(
      "Nevn et dyr som begynner på K",
      "katt, ku, kanin, kenguru, koala | kamel, krokodille, kalkun, krabbe, kråke, kylling, kalv, kobra, kolibri, kakadue | kje, killing, kondor, kreps, kakerlakk, kameleon, kapybara, karpe, kasuar, kattugle, kea, kiwi, klapperslange, kongeørn, kongepingvin, kodiakbjørn, komodovaran, kudu, kveite, kongekrabbe, kanarifugl, kakapo, karakal, kråkebolle, kjempepanda,,, kobbe, kolje,| kaiman, kragefirfisle, kvitnos, kvitskjeving, kornkråke, kaie, kjøttmeis, krikkand, kvinand, knølhval, kaskelott, kronhjort,, kongekobra, korallslange,, kolugo, kinkajou, kakariki, kookaburra, kvagga, kvoll, kuskus, korsedderkopp,, klovnefisk, kammanet,, kamskjell, knurr, kolmule, krill, kutling,|, kjempeskilpadde, kjempeoter, kragebjørn, kanadagås, kanadagaupe, kalifornisk sjøløve, kamtsjatkakrabbe,, kapusinerape, katta,",
      { nei: "hund, gris, sau, hest, løve, tiger" },
    ),
    sp(
      "Nevn en kjent idrettsarena eller stadion",
      "Wembley, Camp Nou, Old Trafford, Anfield, Holmenkollen/Holmenkollbakken, Ullevaal/Ullevål stadion | Santiago Bernabéu/Bernabéu, San Siro, Bislett/Bislett stadion, Lerkendal, Brann stadion, Aspmyra, Allianz Arena, Signal Iduna Park/Westfalenstadion, Maracanã, Madison Square Garden, Stade de France, Stamford Bridge, Emirates/Emirates Stadium, Vikingskipet | Yankee Stadium, Fenway Park, Wrigley Field, Lambeau Field, Parc des Princes, Etihad/Etihad Stadium, Tottenham Hotspur Stadium, Villa Park, Goodison Park, St. James' Park, Celtic Park, Ibrox, Hampden Park, Croke Park, Twickenham, Murrayfield, Principality Stadium/Millennium Stadium, Lord's, Melbourne Cricket Ground/MCG, Olympiastadion | Luzhniki, Estadio Azteca/Azteca, La Bombonera/Bombonera, Rose Bowl, Superdome, Centre Court/Wimbledon, Roland-Garros, Arthur Ashe Stadium, Intility Arena, Unity Arena/Telenor Arena, Jordal Amfi, Granåsen, Lysgårdsbakkene, Vikersund/Vikersundbakken, Kristins Hall, Håkons Hall,, Viking stadion/SR-Bank Arena, Marienlyst, Color Line Stadion, Romssa Arena/Alfheim | Johan Cruijff Arena, De Kuip, Philips Stadion, Juventus Stadium/Allianz Stadium, Stadio Olimpico, Mestalla, Wanda Metropolitano/Metropolitano, Estádio da Luz/Da Luz, Estádio do Dragão, Atatürk Olympiastadion, Friends Arena/Strawberry Arena, Parken, Ullevi, Råsunda,, Olympic Stadium, Bird's Nest/Fuglereiret, Tokyo Dome, Allianz Parque, Monumental, Soccer City/FNB Stadium, Lusail, Khalifa, AT&T Stadium, SoFi Stadium, MetLife Stadium, Daytona, Indianapolis Motor Speedway, Monza, Silverstone, Spa-Francorchamps, Nürburgring, Le Mans, Augusta National, St Andrews, Lake Placid, Kitzbühel/Streif, Wengen/Lauberhorn, Planica, Oberstdorf, Bergisel, Lahti, Falun",
    ),
  ),
  dag(
    sp(
      "Nevn en nudelrett eller type nudler",
      "ramen, udon, pad thai, Mr. Lee/nudler i kopp/koppnudler/instantnudler/hurtignudler | soba, chow mein, lo mein, risnudler, glassnudler, eggnudler, pho, laksa, yakisoba, dan dan nudler, Yum Yum, woknudler, nudelsuppe, stekte nudler | japchae, mi goreng, pancit, somen, shirataki, hokkien mee, char kway teow, wontonnudler, bún bò Huế, bún chả, khao soi, naengmyeon, jajangmyeon, biang biang, lanzhou-nudler, Indomie, Nissin/Cup Noodles, Samyang/Buldak, Shin Ramyun, Mama, pad see ew, pad kee mao/drunken noodles, singapore-nudler, mee siam, mee rebus, fullkornsnudler, hvetenudler, vermicelli, kyllingnudler, biffnudler | tsukemen, hiyashi chuka, zaru soba, kitsune udon, tempura udon, champon, abura soba, mazemen, kalguksu, ramyeon, mì Quảng, cao lầu, bún riêu, khanom jeen, rad na, kway teow, mohinga, shan-nudler, thukpa, lagman, beshbarmak, reshteh | zhajiangmian, yi mein, ho fun, kishimen, inaniwa udon, tokoroten, janchi guksu, bibim guksu, kongguksu, mee goreng, lormee, ban mian, guilin-nudler",
    ),
    sp("Nevn et land som grenser til Belgia", "#FR, #NL, #DE | #LU | | | @naboer:BE"),
    sp(
      "Nevn et land som har deltatt i Eurovision",
      "#NO, #SE, #DK, #GB, #FI | #IE, #FR, #DE, #IT, #ES, #NL, #IS, #UA, #IL, #CH, #AT, #PT, #GR | #BE, #EE, #LV, #LT, #PL, #RU, #RS, #HR, #TR, #CY, #MT, #RO, #HU, #CZ, #AU, #LU, #MC | #SI, #BA, #MK, #AL, #ME, #BG, #MD, #BY, #GE, #AM, #AZ, #SK, #AD, #SM, #MA | ",
      { nei: "USA, Canada, Kina, Japan, Brasil, Kosovo" },
    ),
    sp(
      "Nevn en ting som er gul",
      "sol/sola, banan, sitron,, egg/eggeplomme | gul paprika, kylling/kyllingunge/påskekylling, ost, løvetann, solsikke, maiskolbe/mais,, skolebuss, gummiand, ananas, gul post-it/post-it,, Minions, Pikachu,|, påskelilje, smørblomst, gullregn, gull, sennep, karri, gurkemeie, safran, honning, kanari/kanarifugl, sitronsommerfugl | hveppe/veps, humle, gul trøye, gult kort,, varselskilt, refleksvest, regnjakke/sydvest, sand, kantareller, tennisball,| svovel,,, lemon curd, durumhvete, maisgrøt, polenta,,,, mango, gule erter,,",
    ),
    sp(
      "Nevn et spill der man bruker terninger",
      "Yatzy, Ludo, Monopol/Monopoly, Backgammon | Fia, Slangespillet/Stigespillet, Risk, Catan/Settlers, Trivial Pursuit, Cluedo, Mia, Craps, Dungeons & Dragons/D&D | Terningpoker/Pokerterninger, Bløff/Liar's dice/Perudo, Farkle/10 000, Kniffel, Boggle, Warhammer, Sic bo, Shut the Box | King of Tokyo, Qwixx, Zombie Dice, Can't Stop, Machi Koro, Pass the Pigs, Mensch ärgere dich nicht, Parcheesi/Pachisi | Bunco, Generala, Dice Forge, Roll for the Galaxy, Las Vegas, Heckmeck, Story Cubes, Pig, Ship Captain and Crew, Chuck-a-luck, Balut,,",
    ),
    sp(
      "Nevn noe det finnes nøyaktig sju av",
      "ukedager/dager i uka/sju dager, dverger/sju dverger/snøhvits dverger, dødssynder/sju dødssynder, verdens underverker/underverker/sju underverker | kontinenter/verdensdeler, farger i regnbuen/regnbuens farger, sju hav/hav, Harry Potter-bøker/Harry Potter, sju slag/julekaker/sju sorter, sju fjell/Bergens fjell | Narnia-bøker/Narnia, sju toner/stamtoner/toner i skalaen, Sjustjernen/Pleiadene/sju søstre, sju segl, sju bakker/Romas bakker, chakraer/chakra, sju samuraier/samuraier,, sju sakramenter/sakramenter, menoraens armer/menora |, sju mil/sjumilsstøvler,, sju dyder/dyder,, sju ravner, sju geitekillinger/geitekillinger, sju brødre/Sju brødre, sju frie kunster/frie kunster,| Sju sorger og åtte bekymringer,,, halsvirvler/nakkevirvler,,",
      { nei: "seks, åtte, ni, ti, tolv, 67" },
    ),
  ),
  dag(
    sp(
      "Nevn noe man kan lage av epler",
      "eplekake, eplemos, eplejuice/eplemost, sider/cider | eplepai, eplecrumble/smuldrepai, eplestrudel/apfelstrudel, eplesaft, bakte epler, eplegelé, eplesyltetøy, tilslørte bondepiker | tarte tatin, eplechips, eplevin, calvados, eplecidereddik/epleeddik, karamelliserte epler, eplemuffins, eplekompott, tørkede epleringer/epleringer, waldorfsalat, kjærlighetsepler/toffee apple, eplebrandy, eplesmør, eplesuppe, eplegløgg, eplesmoothie, eplesaus, epleterte, epleboller, eplebrød | apple turnover, eplesorbet, epleis, eplegrøt, eplepannekaker, eplefritter, eplechutney, eplemarmelade, eplevafler, eplesalat, eplekrem | eplelikør, eplesnaps, pommeau, apfelküchle, eplesirup, eplecurd, eplegalette, eplescones",
    ),
    sp("Nevn et land som slutter på «-ia»", "#IT, #ES, #IN, #AU, #TR, #GB | #HR, #BG, #RO, #LV, #SK, #SI, #RS, #AL, #ID, #CO, #NG, #TN, #SA, #CZ, #BO | #MY, #MN, #GE, #AM, #ET, #SO, #SY, #TZ, #NA, #ZM, #MK | #GM, #LR, #MR, #LC | #FM", { nei: "Russland, Estland, Litauen, Østerrike, Algerie, Kambodsja" }),
    sp(
      "Nevn en ting du finner på en flyplass",
      "fly, pass/passkontroll, rullebane, bagasje/koffert | sikkerhetskontroll, gate, innsjekking, tax free/taxfree, bagasjebånd, kontrolltårn/tårn | toll/tollen, avgangshall, ankomsthall, terminal, boardingkort, pilot, flyvertinne/kabinansatt, kafé, flyplasshotell, flybuss, flytog, parkering, rullebånd, lounge, informasjonsskjerm,, toalett, vekslekontor, hangar, brannbil, brøytebil, avisingsbil/avising, tankbil, trapp/flytrapp, flybro/jetbro | hjertestarter, bønnerom, røykerom, lekerom, bagasjetralle, hittegods, skranke, metalldetektor, røntgenmaskin/skanner,, vindpølse/vindsokk, radar, landingslys, taksebane, oppstillingsplass, catering-bil, push-back-traktor/slepetraktor | ATC, ILS, transfer,,,,",
    ),
    sp(
      "Nevn et ord som rimer på «sju»",
      "ku, du, bru | snu, tru, gru, fru | nu, gnu, slu, Peru, tabu | hu, Timbuktu, Kathmandu, melkeku | hengebru, steinbru, gangbru,",
      { streng: true, nei: "sju, syv, seks, sju-sju" },
    ),
    sp(
      "Nevn noe du har med på skitur",
      "ski, staver, matpakke, termos/kakao, appelsin, Kvikk Lunsj | smøring/skismøring/klister, sitteunderlag, votter/vott, lue, sekk/ryggsekk, skisko/skistøvler, sjokolade, kart, mobil, solbriller, ullundertøy/ull, skibriller | kompass, førstehjelpsskrin/førstehjelp, varmeposer, ekstra sokker, buff, hansker, solkrem, nøtter, rosiner, saft, pølser, grill/engangsgrill, primus, fyrstikker, hodelykt, vindjakke, dunjakke, vann/vannflaske, sportsdrikk,, kanelbolle/boller | skrape/smøreskrape, korke, skifeller/feller, snøspade, skredsøker,, telt, sovepose,, slalåmski, toppturutstyr, isbrodder, vaffel/vafler, lefse, kaffe,, appelsinjuice,| ",
    ),
    sp(
      "Nevn et land",
      "#NO, #SE, #DK, #US, #DE, #FR, #GB | #FI, #IS, #ES, #IT, #CN, #JP, #RU, #CA, #BR, #AU, #IN, #MX | @kontinent:Europa, #EG, #ZA, #AR, #TH, #KR, #TR, #NZ | @kontinent:Asia, @kontinent:Sør-Amerika, @kontinent:Nord-Amerika | @kontinent:Afrika, @kontinent:Oseania",
      { nei: "Europa, Afrika, Asia, Skandinavia, Norden" },
    ),
  ),
]
