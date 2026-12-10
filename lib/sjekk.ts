// Request body checks for the API routes, as type guards. They replace zod there: its module costs about 12 ms of
// evaluation on every cold start of a route, more than the rest of a small route together. The rules are the ones
// the routes used with zod (strings by UTF-16 length, numbers never NaN, objects not arrays, optional = undefined).

export type Sjekk<T> = (x: unknown) => x is T
type Av<S> = S extends Sjekk<infer T> ? T : never

export const tekst =
  (maks = Infinity, min = 0): Sjekk<string> =>
  (x): x is string =>
    typeof x === "string" && x.length >= min && x.length <= maks

// The pattern zod's uuid() used.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const uuid: Sjekk<string> = (x): x is string => typeof x === "string" && UUID.test(x)

export const heltall =
  (min = -Infinity, maks = Infinity): Sjekk<number> =>
  (x): x is number =>
    Number.isInteger(x) && (x as number) >= min && (x as number) <= maks

export const en =
  <const T extends readonly (string | number)[]>(...verdier: T): Sjekk<T[number]> =>
  (x): x is T[number] =>
    verdier.includes(x as T[number])

export const valgfri =
  <T>(s: Sjekk<T>): Sjekk<T | undefined> =>
  (x): x is T | undefined =>
    x === undefined || s(x)

export const ellerNull =
  <T>(s: Sjekk<T>): Sjekk<T | null> =>
  (x): x is T | null =>
    x === null || s(x)

export const liste =
  <T>(s: Sjekk<T>, maks = Infinity, min = 0): Sjekk<T[]> =>
  (x): x is T[] =>
    Array.isArray(x) && x.length >= min && x.length <= maks && x.every(s)

/** Anything at all, for a field that is checked later by its own rules. */
export const hvaSomHelst: Sjekk<unknown> = (x): x is unknown => (void x, true)

export const erObjekt = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x)

/** An object with at least these fields (others are ignored, as zod's default). */
export const objekt =
  <F extends Record<string, Sjekk<unknown>>>(felt: F): Sjekk<{ [K in keyof F]: Av<F[K]> }> =>
  (x): x is { [K in keyof F]: Av<F[K]> } =>
    erObjekt(x) && Object.entries(felt).every(([k, s]) => s(x[k]))

/** One of several shapes, such as requests told apart by `type`. */
export const enAv =
  <S extends Sjekk<unknown>[]>(...former: S): Sjekk<Av<S[number]>> =>
  (x): x is Av<S[number]> =>
    former.some((s) => s(x))

/** A signed token or receipt as the client sends it back (`{ j, s }`), or nothing. */
export const signert = valgfri(objekt({ j: tekst(16_000), s: tekst(160) }))
