"use client";

import { useState } from "react";

export default function HelpTip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);

  return (
    <span className="help-tip">
      <button
        type="button"
        className="help-tip-trigger"
        aria-label={"Help: " + text}
        aria-expanded={open}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen(true)}
      >
        !
      </button>
      {open ? <span className="help-tip-bubble" role="tooltip">{text}</span> : null}
    </span>
  );
}
