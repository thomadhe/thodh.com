import { sp } from "../stegern/typer"

// Nature and animals, the body, science and technology.
export const naturOgVitenskap = [
  sp(
    "Nevn et dyr som lever vilt i Afrika",
    "løve, elefant, sjiraff, sebra, flodhest, neshorn, gepard | leopard, krokodille, gorilla, sjimpanse, gnu, hyene, antilope, gaselle, struts, bavian, flamingo, vortesvin, bøffel/kafferbøffel, impala, okapi, lemur, surikat, villhund/afrikansk villhund, kobra | mamba/svart mamba, pytonslange/pyton, kameleon, sjakal, serval, karakal, oryks/oryx, kudu, springbok, eland/elandantilope, dikdik, gerenuk, vannbukk, bongo, nyala, bonobo, mandrill, colobusape, galago, jordsvin, jordulv, honninggrevling, skjelldyr/pangolin, hulepiggsvin/piggsvin, springhare, nakenrotte, klippegrevling, ørkenrev/fennek, marabustork, gribb, hornravn, sekretærfugl, perlehøne, ibis, pelikan, tsetseflue, termitt, skorpion, skarabé/tordivel, nilvaran/varan, skilpadde, brillepingvin/afrikansk pingvin, dromedar/kamel, fossa, aye-aye, sifaka, indri, tenrek | sitatunga, topi, kongoni, sabelantilope, hesteantilope, blesbok, bontebok, addax, berberape/magot, vervetape, mangust/mungo, genette, civette, klippespringer, duiker, sunni, rødbøffel, kapphare, puffotter, boomslang, nilkrokodille, gaboonhoggorm/gabonhoggorm, goliatfrosk, afrikansk fiskeørn/fiskeørn, kronetrane, skjeggribb, gulnebbtoko/toko | ",
    { nei: "tiger, panda, kenguru, isbjørn, jaguar, koala, orangutang, lama, elg" },
  ),
  sp(
    "Nevn et dyr med striper eller flekker",
    "sebra, tiger, leopard, gepard, sjiraff, marihøne, dalmatiner | jaguar, hyene/flekkhyene, okapi, stinkdyr, grevling, vaskebjørn, jordekorn, ku, rådyrkalv/bambi, dåhjort, axishjort, veps, bie, humle, ildsalamander/salamander, ørret, makrell, sebrafisk, klovnefisk, tigerhai, hvalhai, ocelot, serval, gaupe, snøleopard | bongo, nyala, kudu, villsvinunge, korallslange, pilgiftfrosk/giftfrosk, leopardgekko, numbat, pungulv/tasmansk tiger, quagga, appaloosa, hjortekalv, perlehøne, påfugl, påfugløye, flaggspett, genette, sebrafink, tigerreke, leopardsel, flekket ørneskate/ørneskate, steinbit, rødspette| leopardfrosk, sebramusling | ",
    { nei: "elefant, isbjørn, flodhest, ekorn, elg, sau" },
  ),
  sp(
    "Nevn et dyr som legger egg (ikke en fugl)",
    "krokodille, skilpadde, slange, frosk, fisk, nebbdyr | øgle, maur, edderkopp, sommerfugl, bie, flue, mygg, laks, sild, torsk, padde, salamander, maurpiggsvin/echidna, kameleon, gekko, leguan/iguan, komodovaran, alligator, blekksprut, snegl, sjøstjerne, krabbe, hummer, reke, marihøne, gresshoppe, kakerlakk | kråkebolle, bille, termitt, veps, humle, møll, lus, flått, blåskjell, østers, meitemark, igle, manet, dinosaur, pytonslange/pyton, kobra, gullfisk, ørret, makrell, ål, sjøhest, tunfisk, aksolotl, tusenbein, skolopender, rødhai/småflekket rødhai, skate, sjøskilpadde, havskilpadde, kongekobra | øyenstikker, døgnflue, bladlus, sikade | ",
    { nei: "hoggorm, firfisle, stålorm, skorpion, guppy, hval, delfin, kenguru, flaggermus, høne, struts, pingvin, and, ugle" },
  ),
  sp(
    "Nevn noe du finner i en norsk skog",
    "trær, gran/grantre/granskog/grana, furu/furutre/furuskog, mose, blåbær, sopp, kongle, maurtue/maur | bjørk/bjørketre/bjørkeskog, lyng, tyttebær, stein, stubbe, røtter, bekk, sti, elg, rådyr, ekorn, rev, hare, fugler, kantarell, einer, bregne, lav, barnåler/barnål, kvister/pinner, blader/løv, multer, tjern, myr, hytte, gapahuk, lysløype, skiløype, bålplass, mygg, flått | hogstfelt, tømmer, vedstabel, skogsbilvei, jakttårn/jaktpost, gaupe, ulv, bjørn, grevling, mår, hakkespett, tiur, orrfugl, ugle, kråke, skjære, hoggorm, edderkopp, snegler/snegl, frosk, padde, rognebær, bringebær, markjordbær/skogsjordbær, krekling, steinsopp, fluesopp, traktkantarell, piggsopp, hvitveis, blåveis, liljekonvall, skogstjerne, linnea, gaukesyre, smørtelg, orienteringspost, skilt, hogstmaskin, turgåere, hund, kvae, bark, osp, rogn, selje, or/older, hassel, lønn, eik, kjøttmeis/meis, rødstrupe, gjøk, vepsebol, kjuke, torvmose | huldra/hulder, troll, skogsarbeider, reinlav, skrubbær, hengeving, røsslyng, skjegglav | ",
    { nei: "palme, kaktus, kenguru, papegøye, ape" },
  ),
  sp(
    "Nevn noe du finner i fjæra",
    "skjell, tang, krabbe/strandkrabbe, sand, stein, sjøstjerne | tare, blåskjell, strandsnegl, manet, måke, rur, kråkebolle/sjøpinnsvin, drivved, tau, plast/søppel, reker, småfisk/fisk, tangloppe, blæretang, sagtang, grisetang, albueskjell, hjerteskjell, østers, sandskjell, flaskepost/flaske, garn/fiskegarn, bøye/isopor, sjøglass/glass, fjærepytter/vannpytter, sneglehus, krabbeskall, fjær | strandkål, tjeld, ærfugl, terne, gråmåke, svartbak, hegre, oter, mink, eremittkreps, sjøanemone/sjørose, sjøpølse, børstemark/fjæremark, kutling, tangsprell, båt, brygge, naust, sjøsprøyte, sukkertare, fingertare, tarmgrønske/grønske| | ",
    { nei: "kongle, mose, blåbær, elg, gran" },
  ),
  sp(
    "Nevn et vanlig kjæledyr",
    "hund, katt, kanin, hamster, marsvin, undulat | gullfisk, akvariefisk/fisk, papegøye, skilpadde, mus, rotte, hest, kanarifugl, ørkenrotte, chinchilla, ilder/fritte, slange, gekko, skjeggagam, øgle, frosk, tarantell/edderkopp, høner/høne, guppy | dvergpinnsvin/pinnsvin, degu, dvergkanin, minigris/gris, geit, sau, ponni, esel, and, leguan/iguan, kornslange, kongepyton/pyton, kameleon, aksolotl, pinnedyr/vandrende pinne, eremittkreps, kjempesnegl/afrikansk kjempesnegl, sukkerglider, nymfeparakitt/nymfe, dvergpapegøye/agapornis, sebrafink, kakadue, ara, gråpapegøye, kampfisk/betta, molly, platy, sverddrager, skalar, koi, skorpion | diskosfisk/diskos, neontetra | ",
    { nei: "løve, tiger, elefant, isbjørn, ulv, elg" },
  ),
  sp("Nevn et dyr med tre bokstaver", "elg, ulv, rev, sau, mus, ape, hai, and | ørn, gås, sel, lam, due, bie, lus, emu, orm, gnu | mår, kje, sik, sei, boa, jak/yak, ara, lom, røy | lyr, uer, ulk, kea, rur | moa", {
    streng: true,
    nei: "ku, ål, okse, katt, hund, hest, ugle, bjørn, elgen, ulven",
  }),
  sp(
    "Nevn et tre som ikke vokser vilt i Norge",
    "palme, eukalyptus, baobab, kokospalme, oliventre/oliven | daddelpalme, sitrontre, appelsintre, mangotre, kakaotre, kaffetre/kaffebusk, mammuttre/kjempesequoia, redwood/kystsequoia/sequoia, mahogni, teak, balsatre/balsa, gummitre/kautsjuktre, korkeik, sypress, seder/sedertre/libanonseder, akasie, ginkgo, apetre/araukaria, edelkastanje/kastanje, magnolia, sukkerlønn, fikentre/fiken | granatepletre, mandeltre, pistasjtre, cashewtre, avokadotre, papaya, brødfrukttre, jackfrukttre, durian, muskattre, nelliktre, kaneltre, sandeltre, ibenholt, palisander/rosentre, kinatre, kapok/kapoktre, flammetre, jakaranda, sumpsypress, douglasgran, platan, tulipantre, dragetre/drageblodtre, banyantre/banyan, mangrove, oljepalme, saguaro, joshuatre, limetre, grapefrukttre, mandarintre, valnøttre/valnøtt, pekannøttre, macadamia, paranøttre, pinje, steineik | quebracho, kauri, wollemiafuru | ",
    { nei: "gran, furu, bjørk, eik, ask, lind, alm, lønn, osp, rogn, hassel, selje, einer, bøk, barlind, svartor, gråor, kirsebær" },
  ),
  sp(
    "Nevn en landskapsform eller en landskapstype",
    "fjell, dal, fjord, øy, slette, ørken, strand | halvøy, ås, kløft/juv, canyon, platå, vidde/høyfjellsvidde, myr, klippe/stup, isbre/bre, vulkan, fjelltopp/topp/tind, skar, vik, bukt, sund, skjær, holme, delta, lagune, sanddyne/dyne, oase, kyst, foss, innsjø, tundra, steppe, savanne, regnskog, jungel, våtmark, skog, elv | morene, esker, eid, nes, odde, atoll, korallrev/rev, elveslette, meander, kroksjø/oksbuesjø, jettegryte, grotte/hule, karst, ur/steinur, flomslette, terrasse, strandflate, mesa, fjellkjede, massiv, kystlinje, botn, egg, rygg, høydedrag, haug, bakke, lavland, høyland, prærie, pampas, lynghei/hei, krater, geysir, tjern, bekk, os/elveos, fjæresone/fjære, sandbanke, li/fjellside, skråning, skrent, fjellvegg, ravine | drumlin, hengende dal, U-dal, V-dal, nunatak, tepui, inselberg, butte, wadi, dolin, tombolo, skjærgård, pingo, palsmyr/pals, strandvoll | ",
    { nei: "by, vei, bro, tunnel, demning" },
  ),
  sp(
    "Nevn en sykdom",
    "influensa, forkjølelse, kreft, covid-19/korona/covid/corona/koronavirus/coronavirus, diabetes/sukkersyke/diabetes type 1/diabetes type 2/type 1-diabetes/type 2-diabetes, astma | lungebetennelse, migrene, omgangssyke/magesyke/norovirus, vannkopper, meslinger, kusma, røde hunder, malaria, tuberkulose/TBC/TB, hiv/aids, hjerteinfarkt, hjerneslag/slag, Alzheimers/Alzheimer, demens, Parkinsons/Parkinson, epilepsi, MS/multippel sklerose, ALS, leddgikt/revmatisme/artritt/revmatoid artritt, artrose, allergi, eksem, psoriasis, kolera, pest/svartedauden, kopper, polio, tyfus, hepatitt/leverbetennelse, ebola, denger, borreliose, skarlagensfeber, kikhoste, difteri, stivkrampe, rabies, lepra/spedalskhet, kyssesyke/mononukleose, halsbetennelse, ørebetennelse, bihulebetennelse, urinveisinfeksjon/blærebetennelse, blindtarmbetennelse, depresjon, angst, høyt blodtrykk/hypertensjon, leukemi, brystkreft, prostatakreft, lungekreft, hudkreft/melanom, tarmkreft, cøliaki, KOLS | urinsyregikt/gikt, anemi/blodmangel, schizofreni, bipolar lidelse, ADHD, Crohns sykdom/Crohns, ulcerøs kolitt, hjertesvikt, åreforkalkning, lymfom, beinskjørhet/osteoporose, grå stær/katarakt, grønn stær/glaukom, blødersykdom/hemofili, cystisk fibrose, sigdcelleanemi, RS-virus, mykoplasma, helvetesild, herpes/forkjølelsessår, klamydia, gonoré, syfilis, fotsopp, neglesopp, skabb, brennkopper/impetigo, zika, gulfeber, sars, mers, fugleinfluensa, svineinfluensa, kugalskap, skjørbuk, beriberi, rakitt, struma, hjernehinnebetennelse/meningitt, blodforgiftning/sepsis, endometriose, PCOS, fibromyalgi, ME/kronisk utmattelsessyndrom, lupus, Huntingtons sykdom/Huntingtons, sarkoidose, nyrestein, gallestein, blodpropp/trombose | legionella, chikungunya, kala-azar/leishmaniose, sovesyke, bilharzia/schistosomiasis, elefantsyke, denguefeber/dengue, anoreksi/spiseforstyrrelse | botulisme",
    { nei: "hodepine, feber, hoste, kvalme, vondt i magen, brukket arm" },
  ),
  sp(
    "Nevn en kjemisk forbindelse",
    "vann/H2O, karbondioksid/CO2, salt/koksalt/natriumklorid/NaCl, sukker/sukrose | ammoniakk, metan, etanol/alkohol, glukose/druesukker, saltsyre/HCl, svovelsyre, karbonmonoksid/kullos/CO, hydrogenperoksid, natriumhydroksid/lut/kaustisk soda, natron/natriumbikarbonat, eddiksyre, kalsiumkarbonat/kalk, rust/jernoksid, propan, butan, oktan, benzen, aceton, metanol, kullsyre, nitroglyserin, TNT, fruktose, laktose, stivelse, cellulose, koffein, nikotin, aspirin/acetylsalisylsyre, paracetamol, kolesterol, adrenalin, dopamin, serotonin, testosteron, østrogen, melatonin | salpetersyre, fosforsyre, flussyre, blåsyre/hydrogencyanid, hydrogensulfid/svovelhydrogen, svoveldioksid, nitrogendioksid, lystgass/dinitrogenoksid, natriumkarbonat/soda, kaliumpermanganat, sølvnitrat, kobbersulfat, kalsiumklorid, magnesiumsulfat/epsomsalt, kaliumklorid, silisiumdioksid/kvarts, glyserol/glyserin, formaldehyd, KFK/freon, PVC, polyetylen, nylon, teflon, gips/kalsiumsulfat, lesket kalk/kalsiumhydroksid, brent kalk/kalsiumoksid, aluminiumoksid, titandioksid, sinkoksid, hydrazin, kloroform, eter/dietyleter, sitronsyre, melkesyre, maursyre, askorbinsyre, urea/urinstoff, ATP, klorofyll, karoten, kitin, keratin, kollagen, morfin, penicillin, insulin, hemoglobin, DNA | | ",
    { nei: "oksygen, hydrogen, nitrogen, klor, jern, gull, karbon, ozon, helium" },
  ),
  sp(
    "Nevn en filtype eller filendelse",
    "pdf, jpg/jpeg, docx, mp3, mp4, png, exe | doc, gif, txt, xlsx, xls, pptx, ppt, zip, rar, html/htm, csv, wav, mov, avi, svg, psd, json, xml, css, js, py, tiff/tif, bmp, heic, webp, mkv, iso, apk | flac, aac, ogg, dmg, odt, rtf, epub, mobi, md/markdown, sql, ts, cpp, php, rb, rs, sh, bat, dll, msi, ini, log, cfg, yaml/yml, tar, gz, 7z, ics, vcf, eml, msg, ttf, otf, woff, ai, eps, raw, dng, wma, m4a, wmv, flv, webm, srt, torrent, bak, tmp, db, sqlite, ipynb, java, swift, kt| kml, gpx, stl, obj, fbx, blend, dwg, dxf, numbers, pages, key, odp, ods, xcf, ico, lnk, sys, bin, img, vmdk, jar, war, class, lua, pl | ",
    { nei: "Word, Excel, Windows, Google, Photoshop" },
  ),
  sp(
    "Nevn et romfartøy, en romsonde eller et romprogram",
    "Apollo, Sputnik, Den internasjonale romstasjonen/ISS/romstasjonen, Hubble/Hubble-teleskopet, Voyager, Challenger | Columbia, Discovery, Atlantis, Endeavour, romfergen/romferge/Space Shuttle, Mir, Skylab, Sojuz/Soyuz, Vostok, Gemini, Mercury, Artemis, Orion, Starship, Falcon 9, Saturn V, Crew Dragon/Dragon, Curiosity, Perseverance, Spirit, Opportunity, Ingenuity, Pathfinder, Viking, Pioneer, New Horizons, Cassini, Juno, Galileo, Rosetta, Philae, James Webb/James Webb-teleskopet/JWST, Chandrayaan, Chang'e, Tiangong, Shenzhou, Kepler | Sojourner, Hayabusa, Mariner, Luna, Venera, Lunokhod, Parker Solar Probe, Dawn, Messenger, BepiColombo, Juice, Europa Clipper, TESS, Gaia, Planck, Herschel, Spitzer, Buran, Ariane, Vega, Electron, Saljut/Salyut, Vanguard, Explorer, Telstar, Starlink, Copernicus, Sentinel, Landsat, InSight, Phoenix, Mars Express, ExoMars, Mangalyaan/Mars Orbiter Mission, Tianwen, Zhurong, Yutu, SLS, New Shepard, New Glenn, Lange marsj/Long March, Proton, Energija, N1, Delta, Atlas, Titan, Antares, Cygnus, Progress, Zarja/Zarya, Kibo, Giotto, Ulysses, SOHO, Stardust, Deep Impact, OSIRIS-REx, Lucy, Psyche, DART, Kosmos, Intelsat, NorSat, AISSat, Thor | | ",
    { nei: "Gagarin, Armstrong, Laika, NASA, ESA, SpaceX, Månen, Mars, Enterprise, Millennium Falcon" },
  ),
  sp(
    "Nevn et matematisk begrep",
    "addisjon/pluss, subtraksjon/minus, multiplikasjon/gange, divisjon/deling, brøk, prosent, likning/ligning | kvadratrot, potens, desimaltall, primtall, pi, vinkel, areal, omkrets, volum, gjennomsnitt, median, typetall, sannsynlighet, funksjon, graf, koordinatsystem/koordinat, derivasjon/derivert, integral/integrasjon, logaritme, algebra, geometri, statistikk, Pytagoras' setning/pytagoras/Pythagoras, diameter, radius, hypotenus, katet, parallell, uendelig, null, negativt tall, heltall, teller, nevner, faktor, produkt, sum, differanse, kvotient, rest, formel, variabel, konstant | matrise, vektor, mengde, delmengde, bevis, aksiom, teorem, trigonometri, sinus, cosinus, tangens, eksponent, eksponentialfunksjon, polynom, andregradslikning, tallinje, symmetri, speiling, forhold, proporsjon, målestokk, kvadrat, kubikk, promille, rasjonalt tall, irrasjonalt tall, reelt tall, komplekst tall/imaginært tall, fakultet, Fibonacci-tall/fibonacci, det gyldne snitt/gyldne snitt, grenseverdi, rekke, følge, kombinatorikk, permutasjon, standardavvik, varians, normalfordeling, regresjon, korrelasjon, primfaktor, faktorisering, fellesnevner, minste felles multiplum, største felles faktor, avrunding, overslag, ulikhet, absoluttverdi, intervall, asymptote, sekant, amplitude, enhetssirkel, radian | topologi, fraktal, Möbiusbånd/mobiusband, kongruens, modulo, induksjon, determinant, egenverdi, gradient, kvadratsetning, binomialkoeffisient, logikk | ",
    { nei: "tall, matte, lærer, kalkulator" },
  ),
  sp(
    "Nevn en kroppsdel du kan se på utsiden av kroppen",
    "hånd, fot, arm, bein/ben, hode, øye, nese, munn, øre | finger, tå, kne, albue, skulder, nakke, hals, mage, rygg, rumpe/bak, lår, legg, ankel, håndledd, hæl, panne, kinn, hake, leppe/lepper, hår, negl, tann/tenner, tunge, øyebryn/bryn, øyevippe/øyevipper, navle, bryst, hofte, midje, ansikt, hud, tommel/tommelfinger, pekefinger, lillefinger, langfinger, ringfinger, håndflate, fotsåle, vrist, tinning, øreflipp, nesebor, øyelokk | knoke, armhule, brystvorte, skinnlegg/skinnebein, akillessene, kneskål, stortå, lilletå, adamseple, kjeve, neserygg, overarm, underarm, overleppe, underleppe, tannkjøtt, pupill, iris, hårfeste, isse, bakhode, skjegg, bart, føflekk, fregne/fregner, knehase, fingertupp, korsrygg, skulderblad, kragebein, buk | | ",
    { nei: "hjerte, lever, lunge, nyre, hjerne, mage-sekk, tarm" },
  ),
  sp(
    "Nevn et dyr som kan fly (ikke en fugl)",
    "flaggermus, bie, flue, mygg, sommerfugl | øyenstikker, marihøne, veps, humle, møll, gresshoppe, bille, flyvehund, maur, termitt, klegg | kakerlakk, tege, sikade, døgnflue, steinflue, vårflue, snylteveps, knott, sviknott, flygeøgle/pterosaur, skorpionflue, fruktflue/bananflue, husflue, stankelbein| sagveps, kamelhalsflue, myrløve, nettvinge, gulløye, svevefluer/blomsterflue, skarabé/tordivel, oldenborre, hjortebille, ildflue/lysbille | ",
    { nei: "flygefisk, flygeekorn, pingvin, struts, ørn, kråke, due, høne" },
  ),
  sp(
    "Nevn en del av en plante eller et tre",
    "rot, stamme, stilk/stengel, blad, blomst, frø, bark | kronblad, frukt, grein/gren, knopp, kvist, barnål/nål, kongle, pollen, torn, løv, krone/trekrone, bær, skall, kjerne, nøtt, ved | støvbærer, arr, griffel, fruktknute, begerblad, rothår, årringer, sevje, rotstokk, knoll, løk, nektar, kvae/harpiks, kambium, blomsterstand, aks, skudd, rakle, spalteåpning, bladnerve, bladstilk, frøskall, kimblad, fruktkjøtt | bladgrønt/klorofyll, kloroplast, xylem, floem, støvdragere, pistill, hjerteved, yteved, rotknoll, utløper, slyngtråd, klatretråd | ",
    { nei: "jord, vann, sol, gjødsel" },
  ),
]
