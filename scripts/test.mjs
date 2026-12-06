import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const temporary = await mkdtemp(path.join(tmpdir(), "thodh-tests-"));
try {
  const accounts = path.join(temporary, "accounts.test.mjs");
  const chessRelay = path.join(temporary, "chess-relay.test.mjs");
  const chessPush = path.join(temporary, "chess-push.test.mjs");
  const games = path.join(temporary, "spill.test.mjs");
  const geoDirection = path.join(temporary, "geografi-retning.test.mjs");
  const gjDuelBank = path.join(temporary, "gjettelos-duellbank.test.mjs");
  const gjPlan = path.join(temporary, "gjettelos-plan.test.mjs");
  const stDuelBank = path.join(temporary, "stegern-duellbank.test.mjs");
  const stegernDays = path.join(temporary, "stegern-dager.test.mjs");
  const stegernCatch = path.join(temporary, "stegern-fangst.test.mjs");
  const anelseslos = path.join(temporary, "anelseslos.test.mjs");
  const moggern = path.join(temporary, "moggern.test.mjs");
  const poker = path.join(temporary, "poker.test.mjs");
  const spillSosial = path.join(temporary, "spill-sosial.test.mjs");
  const spillSikkerhet = path.join(temporary, "spill-sikkerhet.test.mjs");
  const resultatLegacy = path.join(temporary, "resultat-legacy.test.mjs");
  const duellTilkobling = path.join(temporary, "duell-tilkobling.test.mjs");
  const manedsvinner = path.join(temporary, "manedsvinner.test.mjs");
  const appInstallasjon = path.join(temporary, "app-installasjon.test.mjs");
  const pokerEngelsk = path.join(temporary, "poker-engelsk.test.mjs");
  const geografiEn = path.join(temporary, "geografi-en.test.mjs");
  const melEngelsk = path.join(temporary, "mer-eller-mindre-engelsk.test.mjs");
  const sosialEngelsk = path.join(temporary, "spill-sosial-engelsk.test.mjs");
  const geografiEngelsk = path.join(temporary, "geografi-engelsk.test.mjs");
  const gjettelosEn = path.join(temporary, "gjettelos-en.test.mjs");
  const engelskInnhold = path.join(temporary, "spill-engelsk-innhold.test.mjs");
  const blinkern = path.join(temporary, "blinkern.test.mjs");
  const millionaern = path.join(temporary, "millionaern.test.mjs");
  for (const [entry, outfile] of [
    ["tests/accounts.test.ts", accounts],
    ["tests/chess-relay.test.ts", chessRelay],
    ["tests/chess-push.test.ts", chessPush],
    ["tests/spill.test.ts", games],
    ["tests/geografi-retning.test.ts", geoDirection],
    ["tests/gjettelos-duellbank.test.ts", gjDuelBank],
    ["tests/gjettelos-plan.test.ts", gjPlan],
    ["tests/stegern-duellbank.test.ts", stDuelBank],
    ["tests/stegern-dager.test.ts", stegernDays],
    ["tests/stegern-fangst.test.ts", stegernCatch],
    ["tests/anelseslos.test.ts", anelseslos],
    ["tests/moggern.test.ts", moggern],
    ["tests/poker.test.ts", poker],
    ["tests/spill-sosial.test.ts", spillSosial],
    ["tests/spill-sikkerhet.test.ts", spillSikkerhet],
    ["tests/resultat-legacy.test.ts", resultatLegacy],
    ["tests/duell-tilkobling.test.ts", duellTilkobling],
    ["tests/manedsvinner.test.ts", manedsvinner],
    ["tests/app-installasjon.test.ts", appInstallasjon],
    ["tests/poker-engelsk.test.ts", pokerEngelsk],
    ["tests/geografi-en.test.ts", geografiEn],
    ["tests/mer-eller-mindre-engelsk.test.ts", melEngelsk],
    ["tests/spill-sosial-engelsk.test.ts", sosialEngelsk],
    ["tests/geografi-engelsk.test.ts", geografiEngelsk],
    ["tests/gjettelos-en.test.ts", gjettelosEn],
    ["tests/spill-engelsk-innhold.test.ts", engelskInnhold],
    ["tests/blinkern.test.ts", blinkern],
    ["tests/millionaern.test.ts", millionaern],
  ]) {
    await build({ entryPoints: [entry], outfile, bundle: true, platform: "node", format: "esm" });
  }
  const result = spawnSync(process.execPath, ["--test", accounts, chessRelay, chessPush, games, geoDirection, gjDuelBank, gjPlan, stDuelBank, stegernDays, stegernCatch, anelseslos, moggern, poker, spillSosial, spillSikkerhet, resultatLegacy, duellTilkobling, manedsvinner, appInstallasjon, pokerEngelsk, geografiEn, melEngelsk, sosialEngelsk, geografiEngelsk, gjettelosEn, engelskInnhold, blinkern, millionaern, "tests/game.test.mjs", "tests/turn-clock.test.mjs", "tests/chess-session.test.mjs", "tests/chess-online.test.mjs", "tests/sjakk-oppgaver.test.mjs", "tests/sjakk-apninger.test.mjs", "tests/sjakk-kurs.test.mjs", "tests/sjakk-for-1.test.mjs", "tests/sjakk-engelsk.test.mjs"], { stdio: "inherit" });
  process.exitCode = result.status ?? 1;
} finally {
  // Only remove the dedicated directory created for this test run.
  if (path.dirname(temporary) !== path.resolve(tmpdir()) || !path.basename(temporary).startsWith("thodh-tests-")) {
    throw new Error("Unexpected test directory");
  }
  await rm(temporary, { recursive: true, force: true });
}
