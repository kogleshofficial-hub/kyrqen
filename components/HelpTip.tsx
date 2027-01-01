"use client";

import { useState } from "react";

export default function HelpTip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative ml-auto inline-flex shrink-0 items-center">
      <button
        type="button"
        className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-current/35 text-[10px] font-bold leading-none opacity-70 hover:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        aria-label={"Help: " + text}
        aria-expanded={open}
        onClick={(event) => { event.preventDefault(); event.stopPropagation(); setOpen(value => !value); }}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >!</button>
      {open ? <span role="tooltip" className="absolute right-0 top-full z-[100] mt-2 w-[220px] rounded-lg bg-slate-900 px-3 py-2 text-xs font-normal leading-relaxed text-white shadow-xl">{text}</span> : null}
    </span>
  );
}
