"use client"

import { BookOpen, ChevronDown } from "lucide-react"
import { useState } from "react"
import { useT } from "@/lib/sprak"
import { POKERHENDER, POKERREGLER } from "../lib/poker/regler"
import { SpilleKort } from "./poker-kort"

// "Pokerhender" from royal flush down to high card, each with a mini example hand, and the rules in five short
// points. Shown only in the lobby and on the entry page, never during a hand.

export function PokerRegler({ startApen = false }: { startApen?: boolean }) {
  const [apen, setApen] = useState(startApen)
  const t = useT()
  return (
    <section className="px-panel px-hopp-inn overflow-hidden">
      <button
        type="button"
        onClick={() => setApen((a) => !a)}
        aria-expanded={apen}
        aria-controls="pokerhender-innhold"
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <span className="flex items-center gap-2.5">
          <BookOpen className="h-5 w-5 shrink-0 text-[#38e8ff]" aria-hidden="true" />
          <span>
            <span className="px-skrift block text-[20px] leading-none font-bold text-white">{t("Pokerhender og regler", "Poker hands and rules")}</span>
            <span className="mt-1 block text-[13px] leading-5 text-[#a5b4e8]">
              {t("Fra royal flush til høyt kort, og det viktigste om blinds og innsatser.", "From royal flush to high card, plus the basics of blinds and betting.")}
            </span>
          </span>
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-[#facc15] transition-transform ${apen ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      {apen ? (
        <div id="pokerhender-innhold" className="grid gap-5 border-t-[3px] border-dotted border-[#1d2757] p-4 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <p className="px-etikett">{t("Pokerhender · best øverst", "Poker hands · best first")}</p>
            <ol className="mt-2 flex flex-col gap-1.5">
              {POKERHENDER.map((h, i) => (
                <li key={h.navn} className="px-panel px-panel-dempet flex items-center gap-2.5 py-1.5 pr-2 pl-1.5">
                  <span
                    className={`px-tall flex h-7 w-7 shrink-0 items-center justify-center text-[13px] font-bold ${
                      i === 0 ? "bg-[#facc15] text-[#0b1020]" : "bg-[#263370] text-[#c7d2fe]"
                    }`}
                    aria-hidden="true"
                  >
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] leading-tight font-semibold text-white">{t(h.navn, h.navnEn)}</p>
                    <p className="text-[12px] leading-4 text-[#a5b4e8]">{t(h.tekst, h.tekstEn)}</p>
                  </div>
                  <div className="flex shrink-0 gap-[3px]" role="img" aria-label={t(`Eksempel på ${h.navn.toLowerCase()}`, `Example of ${h.navnEn.toLowerCase()}`)}>
                    {h.kort.map((k, j) => (
                      <SpilleKort key={k} kort={k} storrelse="xs" dempet={j >= h.kjerne} />
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div>
            <p className="px-etikett">{t("Reglene kort fortalt", "The rules in short")}</p>
            <dl className="mt-2 flex flex-col gap-3">
              {POKERREGLER.map((r) => (
                <div key={r.tittel} className="border-l-[3px] border-[#ff4fd8]/70 pl-3">
                  <dt className="px-skrift text-[16px] font-bold text-white">{t(r.tittel, r.tittelEn)}</dt>
                  <dd className="mt-0.5 text-[14px] leading-5 text-[#c7d2fe]">{t(r.tekst, r.tekstEn)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      ) : null}
    </section>
  )
}
