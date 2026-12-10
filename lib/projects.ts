type BounceApp = {
  id: string
  label: string
  letter: string
  className: string
  logo?: string
}

export const bounceApps: BounceApp[] = [
  {
    id: "sjakk",
    label: "Sjakk for 2;)",
    letter: "♞",
    className: "bg-[#171318] text-[#eadbbd]",
    logo: "/sjakk/favicon.svg",
  },
  {
    id: "spill",
    label: "Spill",
    letter: "⇅",
    className: "bg-emerald-700 text-white",
  },
]

export const CONTACT_EMAIL = "contact@thodh.com"
