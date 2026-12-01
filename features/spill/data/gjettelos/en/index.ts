// Every English twin in one lookup, keyed by full question id: the daily bank (both rounds) and the duel bank.
// Server code only, like the Norwegian bank: the page gets the English text of its own questions, nothing more.

import { en as duellDyr } from "../../gjettelos-duell/en/dyr"
import { en as duellHistorie } from "../../gjettelos-duell/en/historie"
import { en as duellHverdag } from "../../gjettelos-duell/en/hverdag"
import { en as duellKropp } from "../../gjettelos-duell/en/kropp"
import { en as duellKultur } from "../../gjettelos-duell/en/kultur"
import { en as duellNatur } from "../../gjettelos-duell/en/natur"
import { en as duellNorge } from "../../gjettelos-duell/en/norge"
import { en as duellOkonomi } from "../../gjettelos-duell/en/okonomi"
import { en as duellRekorder } from "../../gjettelos-duell/en/rekorder"
import { en as duellRommet } from "../../gjettelos-duell/en/rommet"
import { en as duellSport } from "../../gjettelos-duell/en/sport"
import { en as duellTeknologi } from "../../gjettelos-duell/en/teknologi"
import { en as duellVerden } from "../../gjettelos-duell/en/verden"
import type { GjEn, GjEnBank } from "../en-typer"
import { en as del2Dyr } from "./del-2/dyr"
import { en as del2Historie } from "./del-2/historie"
import { en as del2Hverdag } from "./del-2/hverdag"
import { en as del2Kropp } from "./del-2/kropp"
import { en as del2Kultur } from "./del-2/kultur"
import { en as del2Natur } from "./del-2/natur"
import { en as del2Norge } from "./del-2/norge"
import { en as del2Okonomi } from "./del-2/okonomi"
import { en as del2Rekorder } from "./del-2/rekorder"
import { en as del2Rommet } from "./del-2/rommet"
import { en as del2Sport } from "./del-2/sport"
import { en as del2Teknologi } from "./del-2/teknologi"
import { en as del2Verden } from "./del-2/verden"
import { en as dyr } from "./dyr"
import { en as historie } from "./historie"
import { en as hverdag } from "./hverdag"
import { en as kropp } from "./kropp"
import { en as kultur } from "./kultur"
import { en as natur } from "./natur"
import { en as norge } from "./norge"
import { en as okonomi } from "./okonomi"
import { en as rekorder } from "./rekorder"
import { en as rommet } from "./rommet"
import { en as sport } from "./sport"
import { en as teknologi } from "./teknologi"
import { en as verden } from "./verden"

/** Every English twin, keyed by full question id. Ids are unique across the banks, so a plain merge is safe. */
export const gjettelosEn: GjEnBank = {
  ...norge,
  ...verden,
  ...historie,
  ...sport,
  ...rommet,
  ...teknologi,
  ...kultur,
  ...okonomi,
  ...kropp,
  ...rekorder,
  ...hverdag,
  ...natur,
  ...dyr,
  ...del2Norge,
  ...del2Verden,
  ...del2Historie,
  ...del2Sport,
  ...del2Rommet,
  ...del2Teknologi,
  ...del2Kultur,
  ...del2Okonomi,
  ...del2Kropp,
  ...del2Rekorder,
  ...del2Hverdag,
  ...del2Natur,
  ...del2Dyr,
  ...duellNorge,
  ...duellVerden,
  ...duellHistorie,
  ...duellSport,
  ...duellRommet,
  ...duellTeknologi,
  ...duellKultur,
  ...duellOkonomi,
  ...duellKropp,
  ...duellRekorder,
  ...duellHverdag,
  ...duellNatur,
  ...duellDyr,
}

/** The English twin of a question, if there is one. */
export const engelskFor = (id: string): GjEn | undefined => (Object.hasOwn(gjettelosEn, id) ? gjettelosEn[id] : undefined)
