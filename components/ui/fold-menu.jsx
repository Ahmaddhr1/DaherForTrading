"use client";

import * as React from "react";

// A "..." button that opens a small panel holding whatever buttons/links you
// pass in (kept mounted so dialogs inside them survive). Used by the phone
// cards so a card's actions fold into one menu.
export default function FoldMenu({ children, label = "Menu" }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);
  React.useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [open]);
  return (
    <div ref={ref} className="m-fold">
      <button type="button" className="m-dots" aria-label={label} aria-expanded={open} onClick={() => setOpen((o) => !o)}>⋯</button>
      <div className="m-panel" hidden={!open} onClick={(e) => { if (e.target.closest("button, a")) setOpen(false); }}>{children}</div>
    </div>
  );
}
