import assert from "node:assert/strict"
import { createHmac, createPrivateKey, sign } from "node:crypto"
import { test } from "node:test"
import { LEGACY_FOR, signerResultatRad, verifiserResultatRad, type ResultatRadSignaturInput } from "../features/spill/lib/server/resultat-signatur"

// The keys are derived lazily on first use, so these must be set before any signing call.
process.env.SJAKK_GATEWAY_KEY = "gammel-gateway-nokkel"
process.env.STEGERN_HEMMELIGHET = "ny-egen-nokkel"

const PKCS8_ED25519 = Buffer.from("302e020100300506032b657004220420", "hex")

/** A row signature made the way it was before STEGERN_HEMMELIGHET existed (key from the chess gateway key). */
function legacySignatur(r: ResultatRadSignaturInput) {
  const fro = createHmac("sha256", "gammel-gateway-nokkel").update("spill-resultat:ed25519:v1").digest()
  const privat = createPrivateKey({ key: Buffer.concat([PKCS8_ED25519, fro]), format: "der", type: "pkcs8" })
  const tekst = JSON.stringify(["rad:v1", r.userId, r.spillId, r.dato, r.status, r.poeng, r.forsok, r.hintAntall, r.tidSek])
  return sign(null, Buffer.from(tekst, "utf8"), privat).toString("base64url")
}

const rad = (dato: string): ResultatRadSignaturInput => ({
  userId: "00000000-0000-0000-0000-000000000001",
  spillId: "gjettelos",
  dato,
  status: "vunnet",
  poeng: 42,
  forsok: 5,
  hintAntall: 0,
  tidSek: 90,
})

test("resultater: gammel nøkkel teller bare for dager før desember", () => {
  assert.equal(LEGACY_FOR, "2026-12-01")
  const november = rad("2026-11-29")
  const desember = rad("2026-12-01")
  assert.ok(verifiserResultatRad(november, legacySignatur(november)))
  assert.equal(verifiserResultatRad(desember, legacySignatur(desember)), false)
  // The new key signs and verifies on any day; a legacy signature for another row never verifies.
  assert.ok(verifiserResultatRad(desember, signerResultatRad(desember)))
  assert.ok(verifiserResultatRad(november, signerResultatRad(november)))
  assert.equal(verifiserResultatRad(rad("2026-11-28"), legacySignatur(november)), false)
})
