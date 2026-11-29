// The outlines in former.json are public (practice tab, bonus round, the repository itself). If the daily page
// showed the very same path, a player could find today's answer by comparing text. So the daily page gets a copy
// with extra points put in along some edges and every point nudged by a fraction of a pixel, at random on the
// server: it looks the same, but matches no public path, and nobody can redo the same random choices.
//
// Paths are "M x y l dx dy dx dy … z", repeated per ring (that is all former.json uses).

const NYTT_PUNKT = 0.15
const SKYV = 0.18

const fmt = (v: number) => {
  const t = (Math.round(v * 100) / 100).toFixed(2).replace(/\.?0+$/, "")
  return t === "-0" ? "0" : t.replace(/^(-?)0\./, "$1.")
}

function lesRinger(form: string): [number, number][][] | null {
  const ringer: [number, number][][] = []
  for (const del of form.split("z")) {
    const tekst = del.trim()
    if (!tekst) continue
    const m = /^M\s*(-?[\d.]+)[\s,]*(-?[\d.]+)\s*l([\s\S]*)$/.exec(tekst)
    if (!m) return null
    const tall = (m[3].match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number)
    if (tall.length % 2) return null
    let x = Number(m[1])
    let y = Number(m[2])
    const ring: [number, number][] = [[x, y]]
    for (let i = 0; i < tall.length; i += 2) {
      x += tall[i]
      y += tall[i + 1]
      ring.push([x, y])
    }
    if (!ring.every(([a, b]) => Number.isFinite(a) && Number.isFinite(b))) return null
    ringer.push(ring)
  }
  return ringer.length ? ringer : null
}

/** A visually identical copy of an outline that is not textually equal to it. `r` is for tests only. */
export function forvrengForm(form: string, r: () => number = Math.random): string {
  const ringer = lesRinger(form)
  if (!ringer) return form
  return ringer
    .map((ring) => {
      // Extra points go on the edges, so no corner or tip of the outline is lost.
      const utvidet: [number, number][] = []
      ring.forEach(([x, y], i) => {
        const forrige = ring[i - 1]
        if (forrige && r() < NYTT_PUNKT) utvidet.push([(forrige[0] + x) / 2, (forrige[1] + y) / 2])
        utvidet.push([x, y])
      })
      const punkter = utvidet.map(([x, y]) => [x + (r() - 0.5) * 2 * SKYV, y + (r() - 0.5) * 2 * SKYV] as const)
      // Round the absolute points first, so the relative steps add up exactly.
      const avrundet = punkter.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100] as const)
      const [x0, y0] = avrundet[0]
      let ut = `M${fmt(x0)} ${fmt(y0)}l`
      for (let i = 1; i < avrundet.length; i++) {
        const dx = fmt(avrundet[i][0] - avrundet[i - 1][0])
        const dy = fmt(avrundet[i][1] - avrundet[i - 1][1])
        ut += `${i > 1 && !dx.startsWith("-") ? " " : ""}${dx}${dy.startsWith("-") ? "" : " "}${dy}`
      }
      return `${ut}z`
    })
    .join("")
}
