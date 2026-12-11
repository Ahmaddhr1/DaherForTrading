"use client";
import { useEffect, useMemo, useState } from "react";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { useT } from "@/core/shared/i18n/LangProvider";

const KEY = "productGridCatRanks";
const chipCls = (on) =>
  `shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
    on
      ? "border-primary bg-primary text-primary-foreground"
      : "border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800/60"
  }`;

function Chip({ cat, on, onToggle }) {
  const { setNodeRef: dropRef, isOver } = useDroppable({ id: cat._id });
  const { setNodeRef: dragRef, attributes, listeners, isDragging } = useDraggable({ id: cat._id });
  return (
    <button
      type="button"
      ref={(n) => { dropRef(n); dragRef(n); }}
      {...attributes}
      {...listeners}
      onClick={onToggle}
      className={`${chipCls(on)} touch-manipulation ${isDragging ? "opacity-40" : ""} ${isOver && !isDragging ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : ""}`}
    >
      {cat.name}
    </button>
  );
}

// One horizontal, scrollable line of category chips. Drag a chip onto another
// one to swap their places; the order is remembered in this browser.
export default function SwapCategoryChips({ categories, selected, onToggle, onClear }) {
  const t = useT();
  const [ranks, setRanks] = useState({});
  const [activeId, setActiveId] = useState(null);
  useEffect(() => {
    try { setRanks(JSON.parse(localStorage.getItem(KEY) || "{}") || {}); } catch {}
  }, []);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 300, tolerance: 8 } })
  );
  const ordered = useMemo(
    () =>
      categories
        .map((c, i) => ({ c, i }))
        .sort((a, b) => (ranks[a.c._id] ?? a.i) - (ranks[b.c._id] ?? b.i) || a.i - b.i)
        .map((x) => x.c),
    [categories, ranks]
  );
  const swap = (fromId, toId) => {
    if (!toId || fromId === toId) return;
    const ids = ordered.map((c) => c._id);
    const a = ids.indexOf(fromId), b = ids.indexOf(toId);
    if (a < 0 || b < 0) return;
    [ids[a], ids[b]] = [ids[b], ids[a]];
    const next = {};
    ids.forEach((id, i) => { next[id] = i; });
    setRanks(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  };
  const active = activeId ? categories.find((c) => c._id === activeId) : null;

  return (
    <DndContext
      sensors={sensors}
      onDragStart={(e) => setActiveId(e.active.id)}
      onDragCancel={() => setActiveId(null)}
      onDragEnd={(e) => { setActiveId(null); swap(e.active.id, e.over?.id); }}
    >
      <div className="mb-4 -mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-2 [scrollbar-width:thin]">
        <button type="button" onClick={onClear} className={chipCls(selected.length === 0)}>
          {t("All Categories")}
        </button>
        {ordered.map((cat) => (
          <Chip key={cat._id} cat={cat} on={selected.includes(cat._id)} onToggle={() => onToggle(cat._id)} />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {active ? <div className={`${chipCls(true)} shadow-xl`}>{active.name}</div> : null}
      </DragOverlay>
    </DndContext>
  );
}
