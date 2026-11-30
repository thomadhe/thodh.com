import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { erFeiringsuke, forrigeManed, manedsnavn } from "../features/spill/lib/manedsvinner"

test("månedsvinner: forrige måned og feiringsuka", () => {
  assert.equal(forrigeManed("2026-12-01"), "2026-11")
  assert.equal(forrigeManed("2027-01-05"), "2026-12")
  assert.ok(erFeiringsuke("2026-12-01"))
  assert.ok(erFeiringsuke("2026-12-07"))
  assert.equal(erFeiringsuke("2026-12-08"), false)
  assert.equal(manedsnavn("2026-11"), "november")
  assert.equal(manedsnavn("2026-11", "en"), "November")
})

test("månedsvinner: figurer kan bare leses av innloggede, og maks ti om gangen", () => {
  const sql = readFileSync("supabase/migrations/20261130120000_spill_profil_figur.sql", "utf8")
  assert.match(sql, /security definer set search_path = ''/)
  assert.match(sql, /auth\.uid\(\) is not null/)
  assert.match(sql, /p_brukere\[1:10\]/)
  assert.match(sql, /revoke all on function public\.spill_profil_figurer\(uuid\[\]\) from public, anon/)
})

test("månedsvinner: alle kan se ferdige måneder, men ikke måneden som pågår", () => {
  const sql = readFileSync("supabase/migrations/20261130180000_spill_manedsvinner_offentlig.sql", "utf8")
  assert.match(sql, /v_til >= \(now\(\) at time zone 'Europe\/Oslo'\)::date/)
  assert.match(sql, /grant execute on function public\.spill_manedsvinner_rader\(text, text\) to anon, authenticated/)
  assert.doesNotMatch(sql, /email/)
})
