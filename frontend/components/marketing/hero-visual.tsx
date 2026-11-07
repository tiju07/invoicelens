import Image from "next/image";

import hero from "@/public/hero-invoice.webp";

// Where the validators' checks land on this synthetic invoice, as % of the image (left edge of the
// tick just right of the checked value, vertically centred on its line).
const TICKS: { x: number; y: number; label: string }[] = [
  { x: 55.3, y: 22.9, label: "Supplier GSTIN checksum" },
  { x: 70.6, y: 26.5, label: "Invoice number" },
  { x: 64.2, y: 28.4, label: "Invoice date" },
  { x: 20.8, y: 32.5, label: "Buyer GSTIN checksum" },
  { x: 94.9, y: 66.3, label: "Taxable value adds up" },
  { x: 94.9, y: 69.4, label: "IGST for an inter-state supply" },
  { x: 94.9, y: 75.8, label: "Grand total adds up" },
];

const JSON_LINES = [
  ['"gstin"', '"06PICCA0483J1ZY"'],
  ['"invoice_number"', '"2122/3252"'],
  ['"invoice_date"', '"2021-06-20"'],
  ['"place_of_supply"', '"37-Andhra Pradesh"'],
  ['"total_igst"', '"307634.84"'],
  ['"grand_total"', '"1967103.00"'],
];

export function HeroVisual() {
  return (
    <figure className="relative mx-auto w-full max-w-xl lg:max-w-none">
      <div className="relative overflow-hidden rounded-lg border bg-white shadow-[0_1px_0_rgba(22,25,31,0.04),0_12px_32px_-12px_rgba(22,25,31,0.25)]">
        <Image
          src={hero}
          alt="A bilingual Hindi and English tax invoice from Annapurna Distributors, with checked fields marked"
          priority
          sizes="(min-width: 1024px) 560px, 100vw"
          className="h-auto w-full"
        />
        {TICKS.map((t, i) => (
          <svg
            key={t.label}
            viewBox="0 0 20 20"
            aria-hidden
            className="absolute w-[2.6%] text-[#3340a0]"
            style={{ left: `${t.x}%`, top: `${t.y}%`, transform: "translateY(-62%)" }}
          >
            <path
              d="M3.5 10.5c1.6 1.2 3 2.7 4.2 4.6 2.2-4.6 5.2-8.3 8.8-11"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength={1}
              className="hero-tick"
              style={{ animationDelay: `${300 + i * 140}ms` }}
            />
          </svg>
        ))}
      </div>
      <figcaption className="bg-card absolute right-4 -bottom-6 left-4 rounded-lg border p-3 font-mono text-[11px] leading-5 shadow-lg sm:right-auto sm:left-[-1.5rem] sm:w-80">
        <span className="text-muted-foreground block">{"{"}</span>
        {JSON_LINES.map(([k, v]) => (
          <span key={k} className="block pl-3">
            <span className="text-primary">{k}</span>: {v},
          </span>
        ))}
        <span className="text-muted-foreground block">{"  …}"}</span>
      </figcaption>
    </figure>
  );
}
