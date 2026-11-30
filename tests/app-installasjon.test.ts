import assert from "node:assert/strict"
import { test } from "node:test"
import { erIos, finnNettleser, installasjonsSteg, kortTips } from "../lib/app-installasjon"

const IPHONE_26 = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"
const IPHONE_17 = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
const CHROME_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1"
const INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.40.92 (iPhone14,5; iOS 17_5; nb_NO)"
const MAC_SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15"
const MAC_CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"

test("app-installasjon: kjenner igjen nettleseren", () => {
  assert.equal(finnNettleser(IPHONE_26), "safari-ny")
  assert.equal(finnNettleser(IPHONE_17), "safari")
  assert.equal(finnNettleser(CHROME_IOS), "chrome-ios")
  assert.equal(finnNettleser(INSTAGRAM), "inni-app")
  assert.equal(finnNettleser(MAC_SAFARI, 5), "safari-ipad")
  assert.equal(finnNettleser(MAC_SAFARI, 0), "mac-safari")
  assert.equal(finnNettleser(MAC_CHROME), "annen")
  assert.equal(finnNettleser(ANDROID), "android")
})

test("app-installasjon: Del først, så ⋯ i delingsarket, og tipsboblen bare på iOS der det går an", () => {
  assert.deepEqual(installasjonsSteg("safari-ny").map((s) => s.ikon), ["del", "mer", "legg-til", "ferdig"])
  assert.deepEqual(installasjonsSteg("chrome-ios").map((s) => s.ikon), ["del", "mer", "legg-til", "ferdig"])
  assert.equal(installasjonsSteg("safari")[0].ikon, "del")
  assert.equal(installasjonsSteg("inni-app")[1].ikon, "safari")
  assert.ok(kortTips("safari-ny")?.no.includes("⋯"))
  assert.equal(kortTips("inni-app"), null)
  assert.equal(kortTips("android"), null)
  assert.ok(erIos("chrome-ios"))
  assert.equal(erIos("mac-safari"), false)
})
