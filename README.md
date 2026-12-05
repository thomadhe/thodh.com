# thodh.com

Personlig skrivebord med daglige spill, dueller og Sjakk for 2;) på samme domene.

## Adresser

| Adresse | Innhold |
| --- | --- |
| `/` | Skrivebordet (thodh.com 98) med alle spillene |
| `/kontakt` | Kontakt |
| `/links` | Kortadresse som sender videre til Linktree (https://linktr.ee/thodhyt) |
| `/konto` | Felles konto for thodh.com og Karrierepiloten |
| `/logg-inn`, `/registrer` | Innlogging, e-postlenke og registrering |
| `/sjakk` | Sjakk for to på samme skjerm eller med invitasjonslenke på nett |
| `/spill/<spill>` | Daglige spill, quizer og dueller |
| `/sjakk-for-1` | Sjakk for én: dagens økt, dagens oppgave og veien inn til åpningene (`/sjakk-for-1/apninger`) og oppgavene (`/sjakk-for-1/oppgaver`) |

Karrierepiloten åpnes via en ekstern lenke til https://karrierepiloten.com.

## Utvikling og kontroll

```sh
npm install
npm run dev
npm test
npm run lint
npm run typecheck
npm run build
npm start
```

På Windows kan `npm.cmd` brukes i stedet for `npm`. Prosjektet er koblet til Vercel-prosjektet `thodh.com`.

## Uavhengige design

`app/(site)` inneholder skrivebordet, kontoen, spillene og kontaktsiden.

Sjakkspillet ligger i `public/sjakk`. En rewrite i `next.config.ts` serverer `index.html` på `/sjakk`. Hjemmesiden til Sjakk for 1 ligger i `public/sjakk-for-1`. Åpningstreneren og oppgavene ligger fortsatt i `public/sjakk/apninger` og `public/sjakk/oppgaver`, men vises på `/sjakk-for-1/apninger` og `/sjakk-for-1/oppgaver` med rewrites, så importer, data, Stockfish og `/sjakk/api/apninger` er uendret. De gamle adressene sender videre med 308, og `#`-delen følger med. HTML-en bruker absolutte ressursbaner under `/sjakk`, slik at både direktelenker og omlasting fungerer. Lokal spilling trenger ingen spillserver. Begge spillere kan velge egen partitid, tillegg og separat trekkfrist. Leken variant og trening deler samme regler. Biblioteklisensen ligger i `public/sjakk/vendor/chess-LICENSE.txt`.

Nettspill går via den avgrensede serverruten `/sjakk/api/rooms/[[...path]]` til sjakkserveren på Sites, med D1 som varig lagring. Ingen thodh.com-innlogging kreves. Vertens spillerplass og engangsinvitasjonen har ulike tilfeldige nøkler; motspilleren får sin egen spillerplass. Serveren verifiserer trekk, klokker og revisjoner. Utløpte rom fjernes etter sju dager. Kun spillernøkkel og rom-ID lagres i nettleseren for gjenopptakelse.

Vercel må ha serverhemmelighetene `SJAKK_SITE_BYPASS` (eksisterende Sites-tilgang for serveren) og `SJAKK_GATEWAY_KEY`. Sistnevnte må også være satt på sjakkserveren i Sites. Gatewayen slipper bare gjennom spilloperasjoner, sender ingen brukerkapsler og eksponerer ikke servernøklene. En daglig HMAC av klient-IP lar serveren begrense nye rom per klient uten å lagre IP-adressen. Sites beholder sin egen tilgangsinnstilling; kun sjakk-API-et er tilgjengelig gjennom gatewayen.

`public/sjakk` i dette repoet er nå hovedkopien av klienten. Den har utviklet seg langt fra kildespillet i `Morsomme spill` / `sjakk-for-2`, som heller ikke ligger på denne PC-en. En eksport derfra (`scripts/export-thodh.mjs`) ville overskrive endringene her og skal ikke kjøres før de er overført dit. Spillserveren på Sites er fortsatt autoritativ; kjør testene og publiser begge når felles spillregler eller API-kontrakten endres. Lokalt kan serverhemmelighetene ligge i en ignorert `.env.development.local`; de skal aldri ha `NEXT_PUBLIC_`-prefiks.

6/7-stegern lagrer ingenting på serveren. For hvert vurderte svar sender ruten `/spill/api/67-stegern` en HMAC-kvittering av dato, spørsmålsnummer og normalisert svar. Spørsmål 6 sjekker bare et tidligere svar som har riktig kvittering, og et riktig svar gir en billett som finalen krever. Nøkkelen kan settes med `STEGERN_HEMMELIGHET`. Ellers avledes den fra `SJAKK_GATEWAY_KEY`, som Vercel allerede har, og selve sjakknøkkelen signerer aldri noe. Uten noen av dem (lokalt) lages en nøkkel som bare gjelder til serveren starter på nytt.

Gjetteløs (`/spill/gjettelos`) har fem tallspørsmål om dagen. Siden får bare spørsmålene; fasit, kilde og poeng kommer fra `/spill/api/gjettelos` etter at spilleren har gjettet. Poeng per spørsmål (0–100, én desimal) følger en symmetrisk logaritmisk skala: med r = største / minste av gjetning og fasit og d = log₂ r er poengene 100 · 2^(−d^0,75) · (1 − (log r / log 100)^4), og 0 fra 100× og utover. 1,25× gir 74,4, 2× 50, 5× 26,7, 10× 17 og 30× 7,1, uansett størrelsesorden. Årstall regnes som år før 2030, og forholdet kvadreres (dobbelt så bratt skala) før samme formel brukes. Formelen ligger i `poengFor` i `features/spill/lib/gjettelos.ts`. Dag 1–3 (16.–18. november 2026) er låst i `FASTE_DAGER` i `features/spill/lib/server/gjettelos-logikk.ts` med den opprinnelige rekkefølgen, siden lagrede svar er nøklet på spørsmålsnummer. Spørsmålene ligger per kategori i `features/spill/data/gjettelos/`, hver rad med fasit, kilde og gjerne `per` (året tallet gjelder), `ca` og en kort `info`. Hver kategori har to blokker: `anslag` er tall man må resonnere seg fram til (hvor mange kofferter blir borte på en dag, hvor mange søk Google får), og `fakta` er oppslag, mål og årstall. Minst 65 % av banken skal være anslag, ingen kategori over 15 % (dyr har sin egen kategori, `dyr.ts`, med arter, ville dyr, husdyr og matproduksjon), og hver fasit skal ha en ekte kilde; tall uten god kilde (urbane myter) tas ikke med. Dagsplanen i `plan.ts` lages med `node scripts/spill/lag-gjettelos-plan.mjs`: fem ulike kategorier om dagen i blandet rekkefølge, minst to anslag, høyst to årstall og tre vanskelige, valgt deterministisk ut fra dagnummeret. Skriptet beholder dagene som finnes og legger nye bakerst. `--fra N` bygger alt fra dag N på nytt og skal bare brukes med antall dager som allerede er spilt (dag 0–2 ble beholdt da banken ble skrevet om i november 2026, og dag 0–3 da dyr og flere anslag kom til).

## Otsjoba (fjernet)

Språkappen Otsjoba er tatt ut av nettstedet. Gamle `/otsjoba`-adresser sender permanent videre til `/`. Tabellen `public.otsjoba_progress` og migrasjonen `supabase/migrations/20260924214443_otsjoba_account_progress.sql` er bevisst beholdt, så dataene ligger urørt i Supabase; ingen kode leser eller skriver dem lenger.

## Felles innlogging

Supabase-prosjektet `beikvwnttqnebwuticgv` er det samme som Karrierepiloten bruker. Eksisterende e-post og passord fungerer på begge nettsteder, og nye kontoer får også Karrierepilotens eksisterende profil via prosjektets brukertrigger. Nettstedene har separate økter; dette er felles identitet, ikke automatisk innlogging på tvers av domenene. Utlogging fra thodh.com avslutter bare den lokale økten.

`lib/supabase/config.ts` inneholder offentlig prosjektadresse og publiserbar nøkkel. `SUPABASE_URL` og `SUPABASE_PUBLISHABLE_KEY` kan overstyre disse for et separat testmiljø. Ingen administrativ nøkkel brukes av appen. Økten ligger i HttpOnly-informasjonskapsler, med Secure på Vercel. Personlige svar har `Cache-Control: private, no-store`.

E-postlenker bruker PKCE og må åpnes i nettleseren der lenken ble bestilt. Supabase må tillate `https://thodh.com/auth/callback**` og `https://www.thodh.com/auth/callback**`; behold Karrierepilotens eksisterende adresser og Site URL. Standard lokal utvikling på `localhost:3000` er allerede tillatt.

Etter innlogging sendes man til `/`, eller til siden i `neste` når den er en kjent side på nettstedet (`/konto`, `/spill` og alle spill med undersider som duellrom og pokerbord, og `/sjakk*`). Regelen ligger i `safeNext` i `lib/auth/validation.ts`.
