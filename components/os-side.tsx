import { SprakKnapp } from "@/components/sprak-knapp"

/** A page on the thodh98 dusk desktop with one centred window (sign-in, account). */
export function OsSide({ children, bred = false }: { children: React.ReactNode; bred?: boolean }) {
  return (
    <div className="os os-skrivebord relative flex min-h-dvh flex-col items-center px-3 py-6 sm:justify-center sm:py-12">
      <p
        aria-hidden="true"
        className="os-merke pointer-events-none fixed right-[-0.04em] bottom-0 text-[clamp(6rem,22vw,20rem)] leading-none font-black"
      >
        thodh
      </p>
      <div className={`relative w-full ${bred ? "max-w-[560px]" : "max-w-[420px]"}`}>{children}</div>
      <div className="relative mt-3">
        <SprakKnapp variant="os" />
      </div>
    </div>
  )
}
