import "server-only"

// The answer lists stay on the server; pages and routes reach them through here.
export {
  erIkkeOrd,
  bankVersjon,
  rettHopp,
  stegernSum,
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
  harFinaleBillett,
  harKvittering,
  kanSpillesStegern,
  kvittering,
  lesSprak,
  sjetteNr,
  stegernDuellDom,
  vurderSvar,
} from "./stegern-logikk"
