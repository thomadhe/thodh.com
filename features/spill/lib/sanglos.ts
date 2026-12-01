// Shared constants for Sangløs (safe for client and server).

export type SangKategori = "alle" | "rock" | "hiphop"

/** `navn` is Norwegian, `en` English (tabs and share text). */
export const SANG_KATEGORIER: { id: SangKategori; navn: string; en: string }[] = [
  { id: "alle", navn: "Alle", en: "All" },
  { id: "rock", navn: "Rock", en: "Rock" },
  { id: "hiphop", navn: "Hip hop", en: "Hip hop" },
]

/** Seconds of audio unlocked per attempt (same steps as Songless). */
export const TRINN = [0.13, 0.53, 2, 8, 15] as const

export function erSangKategori(x: unknown): x is SangKategori {
  return x === "alle" || x === "rock" || x === "hiphop"
}
