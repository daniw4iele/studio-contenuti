import { DndContext, DragOverlay, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core'
import { useState, type ReactNode } from 'react'
import type { Content } from '../lib/types'
import { ContentCard } from './bits'
import { cx } from '../lib/utils'

export function DnD({ children, contents, onDrop, compactOverlay }: {
  children: ReactNode; contents: Content[]; compactOverlay?: boolean
  onDrop(contentId: string, targetId: string): void
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  )
  const [active, setActive] = useState<Content | null>(null)
  const start = (e: DragStartEvent) => {
    setActive(contents.find(c => c.id === e.active.id) ?? null)
    navigator.vibrate?.(10)
  }
  const end = (e: DragEndEvent) => {
    setActive(null)
    if (e.over) onDrop(String(e.active.id), String(e.over.id))
  }
  return (
    <DndContext sensors={sensors} onDragStart={start} onDragEnd={end} onDragCancel={() => setActive(null)} autoScroll>
      {children}
      <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' }}>
        {active ? <div className="overlay-card"><ContentCard c={active} compact={compactOverlay} dragging /></div> : null}
      </DragOverlay>
    </DndContext>
  )
}

export function Draggable({ id, children }: { id: string; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id })
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} className={cx('draggable', isDragging && 'is-dragging')}>
      {children}
    </div>
  )
}

export function Droppable({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id })
  return <div ref={setNodeRef} className={cx(className, isOver && 'is-over')}>{children}</div>
}
