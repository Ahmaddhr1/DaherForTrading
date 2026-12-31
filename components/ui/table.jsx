"use client"

import * as React from "react"

import { cn } from "@/core/shared/utils"

// On phones every table turns into a stack of cards (no sideways scrolling) and
// a row's action buttons fold into one "..." menu. Tables stay tables on
// computers and in print. Pass `plain` for documents (invoices, statements).
function decorate(root) {
  const table = root.querySelector("table");
  if (!table) return;
  // The page's own card around a table is dropped on phones (the rows are cards
  // already) - unless that card also holds filters or other fields.
  const card = root.closest('[data-slot="card"]');
  if (card) {
    const all = card.querySelectorAll("input, select, textarea").length;
    const mine = root.querySelectorAll("input, select, textarea").length;
    if (all === mine) card.setAttribute("data-card-wrap", ""); else card.removeAttribute("data-card-wrap");
  }
  const heads = [...table.querySelectorAll("thead th")].map((th) => th.textContent.trim());
  const last = heads.length - 1;
  table.querySelectorAll("tbody tr").forEach((tr) => {
    const cells = [...tr.children];
    if (cells.length !== heads.length || cells.length < 2) return;
    let main = null;
    cells.forEach((td, i) => {
      const text = td.textContent.trim();
      const set = (k, v) => { if (v === null) td.removeAttribute(k); else if (td.getAttribute(k) !== v) td.setAttribute(k, v); };
      set("data-label", heads[i] || "");
      set("data-check", td.querySelector('input[type="checkbox"]') && !text ? "" : null);
      set("data-long", text.length > 40 ? "" : null);
      set("data-hide", /^#?\d+$/.test(text) && /^(#|no\.?|)$/i.test(heads[i] || "") ? "" : null);
      if (!main && text && !/^#?\d+$/.test(text) && !td.querySelector('input[type="checkbox"]')) main = td;
      set("data-main", null);
    });
    if (main) main.setAttribute("data-main", "");
    const tail = cells[last];
    const items = tail.querySelectorAll("button, a[href]").length;
    tail.querySelectorAll('[data-slot="button"]').forEach((btn) => btn.setAttribute("data-keep-label", ""));
    if (items > 1) { if (!tail.hasAttribute("data-actions")) tail.setAttribute("data-actions", ""); tail.removeAttribute("data-single"); }
    else { tail.removeAttribute("data-actions"); if (items === 1 && tail.querySelector("button") && !tail.querySelector("a[href]")) tail.setAttribute("data-single", ""); else tail.removeAttribute("data-single"); }
  });
}

function useCards(ref, plain) {
  React.useEffect(() => {
    if (plain) return undefined;
    const root = ref.current;
    if (!root) return undefined;
    let raf = 0;
    const run = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => decorate(root)); };
    run();
    const mo = new MutationObserver(run);
    mo.observe(root, { childList: true, subtree: true, characterData: true });
    const closeAll = (except) => root.querySelectorAll("td[data-open]").forEach((td) => { if (td !== except) td.removeAttribute("data-open"); });
    const onClick = (e) => {
      const td = e.target.closest && e.target.closest("td[data-actions]");
      if (td && e.target === td) { // the "..." / close bar
        const open = td.hasAttribute("data-open");
        closeAll();
        if (!open) td.setAttribute("data-open", "");
      } else closeAll();
    };
    const outside = (e) => { if (!root.contains(e.target)) closeAll(); };
    root.addEventListener("click", onClick);
    document.addEventListener("click", outside);
    return () => { cancelAnimationFrame(raf); mo.disconnect(); root.removeEventListener("click", onClick); document.removeEventListener("click", outside); };
  }, [ref, plain]);
}

// Documents stay tables on phones, so let their text wrap and tighten the
// spacing to fit the screen instead of scrolling sideways.
const PLAIN_PHONE =
  "max-sm:text-xs max-sm:[&_th]:whitespace-normal max-sm:[&_td]:whitespace-normal max-sm:[&_th]:px-1.5 max-sm:[&_td]:px-1.5 max-sm:[&_td]:[overflow-wrap:break-word]";

function Table({
  className,
  plain = false,
  ...props
}) {
  const ref = React.useRef(null);
  useCards(ref, plain);
  return (
    (<div data-slot="table-container" data-cards={plain ? undefined : ""} ref={ref} className="relative w-full overflow-x-auto">
      <table
        data-slot="table"
        className={cn("w-full caption-bottom text-sm", plain && PLAIN_PHONE, className)}
        {...props} />
    </div>)
  );
}

// For a plain <table> written by hand: wrap it and it gets the same phone cards.
function PhoneCards({ children, className }) {
  const ref = React.useRef(null);
  useCards(ref, false);
  return <div ref={ref} data-cards="" className={cn("relative w-full overflow-x-auto", className)}>{children}</div>;
}

function TableHeader({
  className,
  ...props
}) {
  return (
    (<thead
      data-slot="table-header"
      className={cn("[&_tr]:border-b", className)}
      {...props} />)
  );
}

function TableBody({
  className,
  ...props
}) {
  return (
    (<tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props} />)
  );
}

function TableFooter({
  className,
  ...props
}) {
  return (
    (<tfoot
      data-slot="table-footer"
      className={cn("bg-muted/50 border-t font-medium [&>tr]:last:border-b-0", className)}
      {...props} />)
  );
}

function TableRow({
  className,
  ...props
}) {
  return (
    (<tr
      data-slot="table-row"
      className={cn(
        "hover:bg-muted/50 data-[state=selected]:bg-muted border-b transition-colors",
        className
      )}
      {...props} />)
  );
}

function TableHead({
  className,
  ...props
}) {
  return (
    (<th
      data-slot="table-head"
      className={cn(
        "text-foreground h-10 px-2 text-start align-middle font-medium whitespace-nowrap [&:has([role=checkbox])]:pe-0 [&>[role=checkbox]]:translate-y-[2px]",
        className
      )}
      {...props} />)
  );
}

function TableCell({
  className,
  ...props
}) {
  return (
    (<td
      data-slot="table-cell"
      className={cn(
        "p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pe-0 [&>[role=checkbox]]:translate-y-[2px]",
        className
      )}
      {...props} />)
  );
}

function TableCaption({
  className,
  ...props
}) {
  return (
    (<caption
      data-slot="table-caption"
      className={cn("text-muted-foreground mt-4 text-sm", className)}
      {...props} />)
  );
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
  PhoneCards,
}
