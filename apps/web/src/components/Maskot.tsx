import { cn } from "@loker/ui";

const garis = { stroke: "#3C3C3C", strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** Maskot Loker Radar: robot kecil berkepala besar dengan antena radar dan kaca pembesar. Hiasan untuk daftar kosong. */
export function Maskot({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 128" fill="none" aria-hidden="true" className={cn("shrink-0", className)}>
      {/* antena */}
      <path d="M60 24V13" {...garis} />
      <circle cx="60" cy="9" r="6" fill="#FF4B4B" {...garis} />
      <path d="M45 13c-3-4-3-8 0-11M75 13c3-4 3-8 0-11" {...garis} />
      {/* kaki dan badan */}
      <path d="M49 114v8M71 114v8" {...garis} strokeWidth={8} />
      <rect x="38" y="86" width="44" height="31" rx="14" fill="#1CB0F6" {...garis} />
      <circle cx="60" cy="102" r="6" fill="#FFC800" {...garis} />
      <path d="M39 97 27 107" {...garis} strokeWidth={7} />
      {/* kepala */}
      <rect x="6" y="46" width="14" height="22" rx="7" fill="#FFC800" {...garis} />
      <rect x="100" y="46" width="14" height="22" rx="7" fill="#FFC800" {...garis} />
      <rect x="13" y="24" width="94" height="67" rx="30" fill="#58CC02" {...garis} />
      <rect x="23" y="35" width="74" height="46" rx="21" fill="#FFFFFF" {...garis} />
      {/* wajah */}
      <circle cx="43" cy="54" r="7" fill="#3C3C3C" />
      <circle cx="77" cy="54" r="7" fill="#3C3C3C" />
      <circle cx="46" cy="51" r="2.5" fill="#FFFFFF" />
      <circle cx="80" cy="51" r="2.5" fill="#FFFFFF" />
      <circle cx="33" cy="66" r="4" fill="#FF4B4B" />
      <circle cx="87" cy="66" r="4" fill="#FF4B4B" />
      <path d="M53 71c4-5 10-5 14 0" {...garis} />
      {/* tangan kanan dan kaca pembesar */}
      <path d="M81 97 92 104" {...garis} strokeWidth={7} />
      <path d="m91 107 6-7" {...garis} strokeWidth={6} />
      <circle cx="104" cy="92" r="11" fill="#CE82FF" {...garis} />
      <path d="M99 90c1-3 3-4 6-4" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" />
    </svg>
  );
}
