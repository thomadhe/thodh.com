// Which "add to home screen" route this browser has. Pure, so it can be tested with plain user-agent strings.

export type Nettleser =
  | "safari-ny" // Safari on iPhone from iOS 26: Share sits behind the ⋯ button
  | "safari" // older Safari on iPhone: Share is in the bottom toolbar
  | "safari-ipad" // Safari on iPad: Share is at the top right
  | "chrome-ios"
  | "firefox-ios"
  | "ios-annen" // Edge, Opera and friends on iOS: menu, then Share
  | "inni-app" // Instagram, Snapchat, Messenger and the like cannot add to the home screen at all
  | "android"
  | "mac-safari" // Safari 17+ on a Mac: File → Add to Dock
  | "annen"

const INNI_APP = /FBAN|FBAV|FB_IAB|Instagram|Snapchat|musical_ly|TikTok|LinkedInApp|GSA\/|Line\/|Twitter/

export function finnNettleser(ua: string, beroringspunkter = 0): Nettleser {
  const ipadSomMac = ua.includes("Macintosh") && beroringspunkter > 1
  const ios = /iPhone|iPad|iPod/.test(ua) || ipadSomMac
  if (ios) {
    if (INNI_APP.test(ua)) return "inni-app"
    if (ua.includes("CriOS/")) return "chrome-ios"
    if (ua.includes("FxiOS/")) return "firefox-ios"
    if (/EdgiOS\/|OPiOS\/|OPT\/|YaBrowser\//.test(ua)) return "ios-annen"
    if (/iPad/.test(ua) || ipadSomMac) return "safari-ipad"
    const versjon = Number(/Version\/(\d+)/.exec(ua)?.[1] ?? 0)
    return versjon >= 26 ? "safari-ny" : "safari"
  }
  if (/Android/.test(ua)) return "android"
  if (ua.includes("Macintosh") && /Version\/\d+.*Safari/.test(ua) && !/Chrome|Chromium|Edg\//.test(ua)) return "mac-safari"
  return "annen"
}

export const erIos = (n: Nettleser) =>
  n === "safari-ny" || n === "safari" || n === "safari-ipad" || n === "chrome-ios" || n === "firefox-ios" || n === "ios-annen" || n === "inni-app"

/** True when thodh is already running from the home screen (or as an installed desktop app). */
export function kjorerSomApp() {
  if (typeof window === "undefined") return false
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

export type StegIkon = "mer" | "del" | "legg-til" | "meny" | "safari" | "ferdig"
export type Steg = { ikon: StegIkon; no: string; en: string }

const LEGG_TIL: Steg = {
  ikon: "legg-til",
  no: "Velg «Legg til på Hjem-skjerm». Ser du den ikke, bla ned eller trykk «Vis mer».",
  en: "Choose “Add to Home Screen”. Can't see it? Scroll down or tap “View More”.",
}
const FERDIG: Steg = { ikon: "ferdig", no: "Trykk «Legg til». Nå ligger thodh på hjemskjermen.", en: "Tap “Add”. thodh is now on your home screen." }

/** The steps to put thodh on the home screen in this browser. */
export function installasjonsSteg(n: Nettleser): Steg[] {
  switch (n) {
    case "safari-ny":
      return [
        { ikon: "mer", no: "Trykk ⋯ nede til høyre i Safari.", en: "Tap ⋯ at the bottom right in Safari." },
        { ikon: "del", no: "Trykk «Del».", en: "Tap “Share”." },
        LEGG_TIL,
        FERDIG,
      ]
    case "safari":
      return [{ ikon: "del", no: "Trykk Del-knappen nederst på skjermen.", en: "Tap the Share button at the bottom of the screen." }, LEGG_TIL, FERDIG]
    case "safari-ipad":
      return [{ ikon: "del", no: "Trykk Del-knappen øverst til høyre.", en: "Tap the Share button at the top right." }, LEGG_TIL, FERDIG]
    case "chrome-ios":
      return [{ ikon: "del", no: "Trykk Del-ikonet i adressefeltet.", en: "Tap the Share icon in the address bar." }, LEGG_TIL, FERDIG]
    case "firefox-ios":
      return [
        { ikon: "meny", no: "Trykk menyen ☰ nede til høyre.", en: "Tap the ☰ menu at the bottom right." },
        { ikon: "del", no: "Velg «Del».", en: "Choose “Share”." },
        LEGG_TIL,
        FERDIG,
      ]
    case "ios-annen":
      return [
        { ikon: "meny", no: "Åpne nettleserens meny (⋯ eller ☰).", en: "Open the browser menu (⋯ or ☰)." },
        { ikon: "del", no: "Velg «Del».", en: "Choose “Share”." },
        LEGG_TIL,
        FERDIG,
      ]
    case "inni-app":
      return [
        { ikon: "mer", no: "Du er inne i en annen app. Trykk ⋯ eller kompasset i hjørnet.", en: "You're inside another app. Tap ⋯ or the compass in the corner." },
        { ikon: "safari", no: "Velg «Åpne i Safari» (eller «Åpne i nettleser»).", en: "Choose “Open in Safari” (or “Open in browser”)." },
        { ikon: "del", no: "Åpne «Installer som app» der, så viser vi resten.", en: "Open “Install as app” there and we'll show the rest." },
      ]
    case "android":
      return [
        { ikon: "meny", no: "Åpne menyen ⋮ øverst til høyre i Chrome.", en: "Open the ⋮ menu at the top right in Chrome." },
        { ikon: "legg-til", no: "Velg «Installer app» eller «Legg til på startskjermen».", en: "Choose “Install app” or “Add to Home screen”." },
      ]
    case "mac-safari":
      return [{ ikon: "legg-til", no: "Velg Arkiv → «Legg til i Dock» i menylinjen.", en: "Choose File → “Add to Dock” in the menu bar." }]
    default:
      return [
        { ikon: "legg-til", no: "I Chrome eller Edge: klikk installer-ikonet til høyre i adressefeltet.", en: "In Chrome or Edge: click the install icon at the right of the address bar." },
        { ikon: "meny", no: "På mobil: bruk «Legg til på Hjem-skjerm» i nettleserens meny.", en: "On a phone: use “Add to Home Screen” in the browser menu." },
      ]
  }
}

/** One line for the desktop tip balloon, or null where the balloon should not appear. */
export function kortTips(n: Nettleser): { no: string; en: string } | null {
  switch (n) {
    case "safari-ny":
      return { no: "Trykk ⋯ nede til høyre, så Del → «Legg til på Hjem-skjerm».", en: "Tap ⋯ at the bottom right, then Share → “Add to Home Screen”." }
    case "safari":
      return { no: "Trykk Del-knappen nederst, så «Legg til på Hjem-skjerm».", en: "Tap Share at the bottom, then “Add to Home Screen”." }
    case "safari-ipad":
      return { no: "Trykk Del-knappen øverst, så «Legg til på Hjem-skjerm».", en: "Tap Share at the top, then “Add to Home Screen”." }
    case "chrome-ios":
      return { no: "Trykk Del-ikonet i adressefeltet, så «Legg til på Hjem-skjerm».", en: "Tap Share in the address bar, then “Add to Home Screen”." }
    case "firefox-ios":
    case "ios-annen":
      return { no: "Åpne menyen, trykk Del og velg «Legg til på Hjem-skjerm».", en: "Open the menu, tap Share and choose “Add to Home Screen”." }
    default:
      return null
  }
}
