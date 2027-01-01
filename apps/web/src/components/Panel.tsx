import { cn } from "@rolecub/ui";
import { X } from "lucide-react";
import { useEffect, useId, useRef } from "react";

/** Dialog di tengah. `dialog` bawaan browser mengurus fokus, Escape, dan latar yang tidak bisa disentuh. */
export function Panel({ judul, lebar, children, onTutup }: { judul: string; lebar?: boolean; children: React.ReactNode; onTutup: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => dialog.current!.showModal(), []);
  return (
    <dialog ref={dialog} aria-labelledby={id} onCancel={(e) => (e.preventDefault(), onTutup())} onClick={(e) => e.target === dialog.current && onTutup()} className={cn("panel-bawah m-auto max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-xl bg-white outline-none", lebar ? "max-w-2xl" : "max-w-lg")}>
      <div className="flex flex-col gap-5 p-6">
        <header className="flex items-center justify-between">
          <h2 id={id} className="text-lg font-bold">{judul}</h2>
          <button type="button" aria-label="Tutup" onClick={onTutup} className="-mr-2 flex size-10 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-surface">
            <X className="size-5" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
