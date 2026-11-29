export type ProjectStatus = "shipped" | "building";

export type Project = {
  id: string
  name: string
  href?: string
  description: string
  category: string
  status: ProjectStatus
  startedAt: string
  progress: number
  index: string
}

export type BounceApp = {
  id: string
  label: string
  letter: string
  className: string
  logo?: string
}

export const shippedProjects: Project[] = [
  {
    id: "karrierepiloten",
    name: "Karrierepiloten.com",
    href: "https://karrierepiloten.com",
    description:
      "En AI-jobbsøker som finner jobber og skriver søknaden for deg.",
    category: "Web app · AI",
    status: "shipped",
    startedAt: "2026-08-25T09:30:00+02:00",
    progress: 100,
    index: "1",
  },
  {
    id: "sjakk",
    name: "Sjakk for 2;)",
    href: "/sjakk",
    description: "Spill sammen eller inviter en venn på nett. Egne klokker, lek og trening.",
    category: "Web app · Spill",
    status: "shipped",
    startedAt: "2026-09-16T18:18:33+02:00",
    progress: 100,
    index: "2",
  },
  {
    id: "sjakk-1",
    name: "Sjakk for 1",
    href: "/sjakk-for-1",
    description: "Sjakktrening for deg alene: åpninger med kort og en egen trener, dagens oppgave, rangerte oppgaver og Lynløp.",
    category: "Web app · Spill",
    status: "shipped",
    startedAt: "2026-11-06T12:00:00+01:00",
    progress: 100,
    index: "3",
  },
  {
    id: "spill",
    name: "Daglige spill",
    href: "/spill",
    description: "Nye små spill hver dag: Mer eller mindre, Anelsesløs, Omriss, 6/7-stegern, Gjetteløs og flere.",
    category: "Web app · Spill",
    status: "shipped",
    startedAt: "2026-10-28T13:00:00+01:00",
    progress: 100,
    index: "4",
  },
]

export const bounceApps: BounceApp[] = [
  {
    id: "karrierepiloten",
    label: "Karrierepiloten",
    letter: "K",
    className: "bg-[#f3efe6] text-neutral-900",
    logo: "/logos/karrierepiloten.jpg",
  },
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

export const CONTACT_EMAIL = "thodhel@gmail.com"
