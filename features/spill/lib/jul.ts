// The desktop in December: snow night and northern lights take turns day by day. The northern lights need no
// decoration; every other snow night (the 4th, 8th … 24th, 28th) gets the Christmas lights, Christmas Eve included.
// Runs as an inline script before the first paint (no flash of the normal dusk), and again on client navigation.
// Must stay self-contained: it is serialised with toString().
// Test any day with ?jul=nordlys or ?jul=sno, plus &julelys.

export function settJul() {
  try {
    const q = new URLSearchParams(location.search)
    const t = q.get("jul")
    const d = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Oslo" }).format(new Date())
    const maned = Number(d.slice(5, 7))
    const dag = Number(d.slice(8, 10))
    const r = document.documentElement
    const himmel = t === "nordlys" || t === "sno" ? t : maned === 12 ? (dag % 2 ? "nordlys" : "sno") : ""
    if (!himmel) {
      delete r.dataset.jul
      delete r.dataset.julelys
      return
    }
    r.dataset.jul = himmel
    if (q.has("julelys") || (!t && himmel === "sno" && dag % 4 === 0)) r.dataset.julelys = ""
    else delete r.dataset.julelys
    const farge = document.querySelector('meta[name="theme-color"]')
    if (farge) farge.setAttribute("content", himmel === "nordlys" ? "#050b1c" : "#0a1230")
  } catch {}
}

export const JUL_SKRIPT = `(${settJul.toString()})()`
