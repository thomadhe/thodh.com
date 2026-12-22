// Rules that find words that may be two forms of one word, for the Anelsesløs guard test. They are deliberately
// generous (they also pair hop/hopper and see/seed): a person decides, and the decision is written down in
// same-words.tsv (one word) or anelseslos-ulike-ord.txt (two words).
import { readFileSync } from "node:fs"

const VOKALER = "aeiou"

/** Every regular inflection of a word: plural/-s, -ed, -ing, -er and -est. */
export function boyninger(w: string): Set<string> {
  const ut = new Set([`${w}s`, `${w}es`])
  const siste = w[w.length - 1]
  const uten = w.slice(0, -1)
  if (siste === "y") for (const e of ["ies", "ied", "ier", "iest"]) ut.add(uten + e)
  if (siste === "f") ut.add(`${uten}ves`)
  if (w.endsWith("fe")) ut.add(`${w.slice(0, -2)}ves`)
  if (siste === "z" || siste === "s") ut.add(`${w}${siste}es`)
  if (w.endsWith("ie")) ut.add(`${w.slice(0, -2)}ying`)
  const stammer = [w]
  if (siste === "e") stammer.push(uten)
  if (!VOKALER.includes(siste)) stammer.push(w + siste)
  if (siste === "c") stammer.push(`${w}k`)
  for (const s of stammer) for (const e of ["ed", "ing", "er", "est"]) ut.add(s + e)
  return ut
}

// Irregular forms and Latin/Greek plurals, one word per group.
const UREGELMESSIGE = `awake awoke awoken;bear bore borne born;beat beaten;become became;begin began begun;bend bent;bind bound;bite bit bitten;
bleed bled;blow blew blown;break broke broken;breed bred;bring brought;build built;burn burnt;buy bought;catch caught;choose chose chosen;
cling clung;come came;creep crept;deal dealt;dig dug;dive dove;do did done does;draw drew drawn;dream dreamt;drink drank drunk drunken;
drive drove driven;eat ate eaten;fall fell fallen;feed fed;feel felt;fight fought;find found;flee fled;fling flung;fly flew flown;
forbid forbade forbidden;forget forgot forgotten;forgive forgave forgiven;freeze froze frozen;get got gotten;give gave given;go went gone;
grind ground;grow grew grown;hang hung;hear heard;hide hid hidden;hold held;keep kept;kneel knelt;know knew known;lay laid;lead led;
lean leant;leap leapt;learn learnt;leave left;lend lent;lie lay lain;light lit;lose lost;make made;mean meant;meet met;mow mown;pay paid;
prove proven;ride rode ridden;ring rang rung;rise rose risen;run ran;saw sawn;say said;see saw seen;seek sought;sell sold;send sent;
sew sewn;shake shook shaken;shave shaven;shear shorn;shine shone;shoot shot;show shown;shrink shrank shrunk shrunken;sing sang sung;
sink sank sunk sunken;sit sat;slay slew slain;sleep slept;slide slid;sling slung;smell smelt;smite smote smitten;sow sown;speak spoke spoken;
speed sped;spell spelt;spend spent;spill spilt;spin spun;spit spat;spoil spoilt;spring sprang sprung;stand stood;steal stole stolen;
stick stuck;sting stung;stink stank stunk;stride strode;strike struck stricken;string strung;strive strove striven;swear swore sworn;
sweep swept;swell swollen;swim swam swum;swing swung;take took taken;teach taught;tear tore torn;tell told;think thought;thrive throve;
throw threw thrown;tread trod trodden;undergo underwent undergone;understand understood;undo undid undone;uphold upheld;wake woke woken;
wear wore worn;weave wove woven;weep wept;win won;wind wound;withdraw withdrew withdrawn;wring wrung;write wrote written;
man men;woman women;child children;foot feet;tooth teeth;goose geese;mouse mice;louse lice;ox oxen;person people;die dice;penny pence;
brother brethren;datum data;medium media;criterion criteria;phenomenon phenomena;bacterium bacteria;alga algae;fungus fungi;cactus cacti;
nucleus nuclei;radius radii;stimulus stimuli;alumnus alumni alumna;focus foci;locus loci;genus genera;corpus corpora;opus opera;
index indices;appendix appendices;vertex vertices;matrix matrices;vortex vortices;axis axes;analysis analyses;basis bases;crisis crises;
thesis theses;hypothesis hypotheses;diagnosis diagnoses;oasis oases;larva larvae;vertebra vertebrae;formula formulae;stratum strata;
spectrum spectra;good better best;bad worse worst;far farther further farthest furthest;little less lesser least;few fewer fewest;
old elder eldest;late later latter latest last;near nearer nearest`
  .split(";")
  .map((g) => g.trim().split(/\s+/))

// Spelling differences: British/American and free variants. Whole-word endings or a swap anywhere in the word.
const STAVEMATER: [RegExp, string][] = [
  [/our/, "or"], [/is(e|a|i)/, "iz$1"], [/ys(e|i)/, "yz$1"], [/re$/, "er"], [/ogue$/, "og"], [/ll/, "l"], [/ence$/, "ense"], [/ae/, "e"],
  [/oe/, "e"], [/mme$/, "m"], [/grey/, "gray"], [/ph/, "f"], [/eable$/, "able"], [/dgement$/, "dgment"],
  [/ie$/, "y"], [/^en/, "in"], [/er$/, "or"], [/ant$/, "ent"], [/c$/, "k"], [/sc/, "sk"], [/ue/, "e"], [/au/, "a"], [/ough$/, "ow"],
  [/ou/, "o"], [/tive$/, "tative"], [/orient/, "orientat"], [/ie/, "y"], [/nde$/, "nd"], [/ee$/, "e"], [/ty$/, "ity"],
  [/ical$/, "ic"], [/e$/, ""], [/^aero/, "air"], [/mum/, "mom"], [/ts/, "cz"],
  [/rr/, "r"], [/mm/, "m"], [/ik$/, "ikh"], [/oeuvre$/, "euver"],
]

/** Every pair of words in the list that a rule says may be one word, alphabetically, as "a b". */
export function mistenkeligePar(ord: string[]): string[] {
  const finnes = new Set(ord)
  const par = new Set<string>()
  const legg = (a: string, b: string) => {
    if (a !== b && finnes.has(a) && finnes.has(b)) par.add(a < b ? `${a} ${b}` : `${b} ${a}`)
  }
  // Two inflections of one stem are a pair even when the stem itself is missing: horrified/horrifying.
  const stammer = new Map<string, string[]>()
  for (const o of ord) {
    for (const f of boyninger(o)) legg(o, f)
    for (const [fra, til] of STAVEMATER) legg(o, o.replace(fra, til))
    const m = /^(.{2,}?)(ies|ied|es|s|ed|ing|est)$/.exec(o)
    if (!m) continue
    let stamme = m[2].startsWith("ie") ? `${m[1]}y` : m[1]
    if (/([^aeiouls])\1$/.test(stamme)) stamme = stamme.slice(0, -1)
    const kjente = stammer.get(stamme) ?? []
    for (const k of kjente) legg(o, k)
    stammer.set(stamme, [...kjente, o])
  }
  for (const g of UREGELMESSIGE) for (const a of g) for (const b of g) legg(a, b)
  return [...par].sort()
}

const linjer = (fil: string) => readFileSync(fil, "utf8").split(/\r?\n/).filter((l) => l && !l.startsWith("#"))

/** The pairs a person has read and kept as two words. */
export const lesUlikeOrd = () => new Set(linjer("tests/fixtures/anelseslos-ulike-ord.txt"))

/** same-words.tsv as groups, the shown word first. */
export const lesSammeOrd = () => linjer("features/spill/data/anelseslos/same-words.tsv").map((l) => l.split(/[\t ]/))
