"use client";

import { useState } from "react";

export default function HelpTip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="help-tip-wrap" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        className="help-tip-trigger"
        aria-label={"Help: " + text}
        aria-expanded={open}
        onClick={(event) => { event.preventDefault(); event.stopPropagation(); setOpen(value => !value); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        !
      </button>
      {open ? <span className="help-tip-popup" role="tooltip">{text}</span> : null}
    </span>
  );
}
