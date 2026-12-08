import "server-only"

// The day's option order and the answers stay on the server; the route and the result sync reach them through here.
export { brukHjelp, erRepris, harSporsmal, kanSpillesStigen, lesHjelp, lesValg, oppsummer, ovelseFor, svarPa, tilstandFor } from "./stigen-logikk"
