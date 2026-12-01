import type { MerEllerMindreEnglish } from "../../types"
import { hvaKomForstEn } from "./hva-kom-forst"
import { priserNorgeEn } from "./priser-norge"
import { toppfartEn } from "./toppfart"
import { hvaVeierMestEn } from "./hva-veier-mest"
import { matKalorierEn } from "./mat-kalorier"
import { kuriositeterEn } from "./kuriositeter"
import { overgangssummerEn } from "./overgangssummer"
import { oppkjopEn } from "./oppkjop"
import { ranEn } from "./ran"
import { faktaEn } from "./fakta"
import { dyrVektEn } from "./dyr-vekt"
import { hoydeEn } from "./hoyde"
import { levealderEn } from "./levealder"
import { landBefolkningEn } from "./land-befolkning"
import { landArealEn } from "./land-areal"
import { norskeKommunerEn } from "./norske-kommuner"
import { avstandOsloEn } from "./avstand-oslo"
import { filmerImdbEn } from "./filmer-imdb"
import { serierImdbEn } from "./serier-imdb"
import { artisterLyttereEn } from "./artister-lyttere"
import { sangerStrommerEn } from "./sanger-strommer"
import { artisterLytterNordenEn } from "./artister-lyttere-norden"
import { sangerStrommerNordenEn } from "./sanger-strommer-norden"

/** English twins of every category, by category id. */
export const engelskeKategorier: Record<string, MerEllerMindreEnglish> = {
  "hva-kom-forst": hvaKomForstEn,
  "priser-norge": priserNorgeEn,
  "toppfart": toppfartEn,
  "hva-veier-mest": hvaVeierMestEn,
  "mat-kalorier": matKalorierEn,
  "kuriositeter": kuriositeterEn,
  "overgangssummer": overgangssummerEn,
  "oppkjop": oppkjopEn,
  "ran": ranEn,
  "fakta": faktaEn,
  "dyr-vekt": dyrVektEn,
  "hoyde": hoydeEn,
  "levealder": levealderEn,
  "land-befolkning": landBefolkningEn,
  "land-areal": landArealEn,
  "norske-kommuner": norskeKommunerEn,
  "avstand-oslo": avstandOsloEn,
  "filmer-imdb": filmerImdbEn,
  "serier-imdb": serierImdbEn,
  "artister-lyttere": artisterLyttereEn,
  "sanger-strommer": sangerStrommerEn,
  "artister-lyttere-norden": artisterLytterNordenEn,
  "sanger-strommer-norden": sangerStrommerNordenEn,
}
