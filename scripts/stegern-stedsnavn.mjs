// Kartverket's place names (SSR, CC BY 4.0) as one line per place, for scripts/stegern-reserve-hent.mjs:
// municipality number, municipality, type, importance (A–M), latitude, longitude, names ("|" between), by tabs.
// Under half a minute for the whole country.
//
//   node scripts/stegern-stedsnavn.mjs <Basisdata_0000_Norge_4258_Stedsnavn_GML.zip> <out.tsv>
//
// The file is at https://nedlasting.geonorge.no/geonorge/Basisdata/Stedsnavn/GML/. Neither file belongs in git.

import { createReadStream, createWriteStream, openSync, readSync } from "node:fs"
import { createInflateRaw } from "node:zlib"

const [zip, ut] = process.argv.slice(2)
if (!ut) throw new Error("Bruk: node scripts/stegern-stedsnavn.mjs <zip> <ut.tsv>")

// The archive holds one deflated file: its data starts after the local header, whose two last fields are the lengths of
// the name and the extra field.
const hode = Buffer.alloc(30)
readSync(openSync(zip, "r"), hode, 0, 30, 0)
if (hode.readUInt32LE(0) !== 0x04034b50 || hode.readUInt16LE(8) !== 8) throw new Error("Ukjent zip-fil")
const start = 30 + hode.readUInt16LE(26) + hode.readUInt16LE(28)

const tekst = (s) => s.replace(/&amp;/g, "&").replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim()
const felt = (s, navn) => {
  const a = s.indexOf(`<app:${navn}>`)
  return a < 0 ? "" : s.slice(a + navn.length + 6, s.indexOf("<", a + navn.length + 6))
}
// Streets are most of the file; only the towns that have a street prompt need them.
const GATEBYER = new Set(["0301", "4601", "5001", "1103", "4204"])

function linje(s) {
  const type = felt(s, "navneobjekttype")
  const knr = felt(s, "kommunenummer")
  if (type === "adressenavn" && !GATEBYER.has(knr)) return ""
  const navn = new Set()
  for (const m of s.matchAll(/<app:komplettskrivemåte>([^<]+)<\/app:komplettskrivemåte>\s*<app:skrivemåtestatus>([^<]+)</g)) {
    if (!/avslått|feilført|historisk/i.test(m[2])) navn.add(tekst(m[1]))
  }
  if (!navn.size) return ""
  const p = s.match(/<gml:pos(?:List)?[^>]*>([\d.-]+) ([\d.-]+)/)
  return [knr, felt(s, "kommunenavn"), type, felt(s, "sortering").replace("viktighet", ""), p?.[1] ?? "", p?.[2] ?? "", [...navn].join("|")].join("\t") + "\n"
}

const inn = createReadStream(zip, { start, highWaterMark: 1 << 20 }).pipe(createInflateRaw({ chunkSize: 1 << 20 }))
const fil = createWriteStream(ut)
const dekod = new TextDecoder()
let rest = ""
let n = 0
for await (const bit of inn) {
  const deler = (rest + dekod.decode(bit, { stream: true })).split("</app:Sted>")
  rest = deler.pop()
  const l = deler.map(linje).filter(Boolean)
  n += l.length
  if (l.length && !fil.write(l.join(""))) await new Promise((ok) => fil.once("drain", ok))
}
await new Promise((ok) => fil.end(ok))
console.log(`${n} steder`)
