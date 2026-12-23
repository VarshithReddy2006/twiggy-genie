import React from 'react'
import FoodSuggestionItem from './FoodSuggestionItem'
import type { DiscoverySuggestion } from '../../types'

interface Props {
  items: DiscoverySuggestion[]
  onSelect: (item: DiscoverySuggestion) => void
  disabled?: boolean
}

/** Horizontal, snap-scrolling carousel on small screens; an even row of up to five on large screens. */
export default function FoodSuggestionStrip({ items, onSelect, disabled }: Props) {
  const cols = Math.max(1, Math.min(items.length, 5))
  return (
    <ul
      className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 scroll-px-4 [scrollbar-width:thin] lg:mx-0 lg:grid lg:overflow-visible lg:px-0"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      aria-label="Suggested dishes"
      data-testid="food-suggestion-strip"
    >
      {items.map((it) => (
        <FoodSuggestionItem key={`${it.category}-${it.dish_id}`} item={it} onSelect={onSelect} disabled={disabled} />
      ))}
    </ul>
  )
}
