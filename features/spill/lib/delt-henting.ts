"use client"

// The games menu and the page under it open at the same moment and both want /spill/api/venner and
// /spill/api/utfordringer. One request each is enough: a GET made within a few seconds of the same one shares its
// answer. Only for first loads; a refresh after a change fetches anew.

const FERSK_MS = 3000
const delt = new Map<string, { svar: Promise<Response>; kl: number }>()

/** fetch(url, { cache: "no-store" }), shared with any identical call made in the last few seconds. */
export async function hentDelt(url: string): Promise<Response> {
  const na = Date.now()
  let rad = delt.get(url)
  if (!rad || na - rad.kl > FERSK_MS) {
    rad = { svar: fetch(url, { cache: "no-store" }), kl: na }
    delt.set(url, rad)
    // A failed request is not shared with the next caller.
    rad.svar.catch(() => delt.delete(url))
  }
  // Every caller reads its own copy of the body.
  return (await rad.svar).clone()
}
