import test from "node:test";
import assert from "node:assert/strict";
import { authInput, safeNext, STANDARD_NESTE } from "../lib/auth/validation";
import { readJson, sameOrigin } from "../lib/foresporsel";

test("authentication validates input, blocks foreign origins and external redirects", async () => {
  assert.equal(STANDARD_NESTE, "/");
  assert.equal(safeNext(undefined), "/");
  assert.equal(safeNext("https://evil.example"), "/");
  assert.equal(safeNext("//evil.example"), "/");
  assert.equal(safeNext("/\\evil.example"), "/");
  assert.equal(safeNext("/%2F%2Fevil.example"), "/");
  assert.equal(safeNext("/otsjoba"), "/");
  assert.equal(safeNext("/"), "/");
  assert.equal(safeNext("/konto"), "/konto");
  assert.equal(safeNext("/sjakk"), "/sjakk");
  assert.equal(safeNext("/sjakk-for-1"), "/sjakk-for-1");
  assert.equal(safeNext("/sjakk-for-1/apninger"), "/sjakk-for-1/apninger");
  assert.equal(safeNext("/sjakk/apninger"), "/sjakk/apninger");
  assert.equal(safeNext("/sjakk-for-1/oppgaver"), "/sjakk-for-1/oppgaver");
  assert.equal(safeNext("/sjakkevil.example"), "/");
  assert.equal(sameOrigin(new Request("https://thodh.com/api/auth", { headers: { origin: "https://evil.example" } })), false);
  assert.equal(sameOrigin(new Request("https://thodh.com/api/auth", { headers: { origin: "https://thodh.com" } })), true);
  assert.equal(authInput.parse({ action: "login", email: " Test@Example.com ", password: "oldpw6" }).email, "test@example.com");
  assert.equal(authInput.safeParse({ action: "signup", email: "bad" }).success, false);
  const request = new Request("https://thodh.com/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "å".repeat(100) }) });
  await assert.rejects(readJson(request, 100), /too-large/);
});

test("safeNext godtar alle spill, duellrom og pokerbord", () => {
  for (const sti of [
    "/spill",
    "/spill/stavebien",
    "/spill/67-stegern",
    "/spill/omriss?dato=2026-11-20",
    "/spill/verdens-land",
    "/spill/hovedsteder",
    "/spill/poker",
    "/spill/poker/K7P3",
    "/spill/gjettelos/duell/ABC123",
    "/spill/67-stegern/duell/ABC123",
    "/spill/moggern/BCDF",
    "/spill/ledertavle?liga=XQ489K",
  ]) {
    assert.equal(safeNext(sti), sti);
  }
  for (const sti of [
    "/spill/ukjent",
    "/spill/poker/a/b/c",
    "/spill/omriss?dato=i-morgen",
    "/spill/poker?dato=2026-11-20",
    "/spill/poker/K7P3?x=1",
    "/spill/moggern/BCDF/ekstra",
    "/konto?x=1",
    "/spill/ledertavle?liga=xq489k",
    "/spill/ledertavle?liga=XQ489K&x=1",
  ]) {
    assert.equal(safeNext(sti), "/", sti);
  }
});
