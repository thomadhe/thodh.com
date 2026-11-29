import { dyr } from "./dyr"
import { historie } from "./historie"
import { hverdag } from "./hverdag"
import { kropp } from "./kropp"
import { kultur } from "./kultur"
import { natur } from "./natur"
import { norge } from "./norge"
import { okonomi } from "./okonomi"
import { rekorder } from "./rekorder"
import { rommet } from "./rommet"
import { sport } from "./sport"
import { teknologi } from "./teknologi"
import type { GjSporsmal } from "../typer"
import { verden } from "./verden"

/**
 * The second round of the bank, written for the days after the first plan ran out (spring and summer 2027). The ids
 * are new; none of these questions repeats one from the first round or from the duel bank.
 */
export const gjettelosDel2: GjSporsmal[] = [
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
]
