"use client";
import React, { useRef, useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";

// A small (i) icon that explains how a number is calculated. Shows on hover
// (desktop), keyboard focus, or tap (phone). Positioned with `fixed` so it is
// never clipped by a card or a horizontally scrolling row.
export default function InfoTip({ text, className = "" }) {
  const btn = useRef(null);
  const [pos, setPos] = useState(null);

  const open = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.min(260, window.innerWidth - 24);
    const left = Math.max(12, Math.min(r.left + r.width / 2 - width / 2, window.innerWidth - width - 12));
    const below = r.bottom + 8 + 120 < window.innerHeight;
    setPos({ left, width, top: below ? r.bottom + 8 : undefined, bottom: below ? undefined : window.innerHeight - r.top + 8 });
  };
  const close = () => setPos(null);

  useEffect(() => {
    if (!pos) return;
    const off = () => setPos(null);
    const away = (e) => { if (!btn.current?.contains(e.target)) setPos(null); };
    document.addEventListener("pointerdown", away);
    window.addEventListener("scroll", off, true);
    window.addEventListener("resize", off);
    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("scroll", off, true);
      window.removeEventListener("resize", off);
    };
  }, [pos]);

  if (!text) return null;
  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label="How is this calculated?"
        onPointerEnter={(e) => { if (e.pointerType === "mouse") open(); }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse") close(); }}
        onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) open(); }}
        onBlur={close}
        onClick={(e) => { e.stopPropagation(); pos ? close() : open(); }}
        className={`inline-flex shrink-0 items-center justify-center rounded-full text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${className}`}
      >
        <Info className="h-3.5 w-3.5" />
      </button>
      {pos && typeof document !== "undefined" && createPortal(
        <div
          role="tooltip"
          style={{ position: "fixed", left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width, zIndex: 80 }}
          className="pointer-events-none rounded-lg border border-gray-200 bg-white p-3 text-xs font-normal normal-case leading-relaxed tracking-normal text-gray-700 shadow-xl dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
        >
          {text}
        </div>,
        document.body
      )}
    </>
  );
}
