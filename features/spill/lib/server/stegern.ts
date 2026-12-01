import "server-only"

// The answer lists stay on the server; pages and routes reach them through here.
export {
  dagensSporsmal,
  dagensSporsmalEn,
  duellSporsmal,
  erDuellSporsmal,
  erGjentatt,
  erRepris,
  finaleBillett,
  finaleTekst,
  finaleTekstEn,
  forslagFor,
  forslagForEn,
  harFinaleBillett,
  harKvittering,
  kanSpillesStegern,
  kvittering,
  sjetteNr,
  stegernDuellDom,
  vurderSvar,
} from "./stegern-logikk"
