"use client";

import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";

// Lista de paradas que se reordena arrastrando desde la manija (mouse, dedo o teclado).
export function SortableStops<T extends { id: number }>({ items, onReorder, onDragStart, onDragCancel, children }: {
  items: T[];
  onReorder: (items: T[]) => void;
  onDragStart: () => void;
  onDragCancel: () => void;
  children: React.ReactNode;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function end({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return onDragCancel();
    const from = items.findIndex((item) => item.id === active.id);
    const to = items.findIndex((item) => item.id === over.id);
    onReorder(arrayMove(items, from, to));
  }

  return (
    <DndContext
      id="paradas"
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={onDragStart}
      onDragEnd={end}
      onDragCancel={onDragCancel}
      accessibility={{ screenReaderInstructions: { draggable: "Para mover una parada: Espacio, flechas y Espacio para soltar." } }}
    >
      <SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  );
}

export function SortableStop({ id, enabled, className, children }: { id: number; enabled: boolean; className?: string; children: React.ReactNode }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id, disabled: !enabled });

  return (
    <article
      ref={setNodeRef}
      // Solo se mueve en vertical.
      style={{ transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined, transition }}
      className={cn(className, isDragging && "relative z-10 border-brand bg-panel-2 shadow-2xl")}
    >
      {enabled && (
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          className="-my-1 -ml-1 flex cursor-grab touch-none items-center self-stretch rounded-md px-1.5 text-muted hover:bg-panel-2 hover:text-ink active:cursor-grabbing"
          aria-label="Arrastrar para cambiar el orden"
          title="Arrastrar para cambiar el orden"
        >
          <GripVertical size={18} />
        </button>
      )}
      {children}
    </article>
  );
}
