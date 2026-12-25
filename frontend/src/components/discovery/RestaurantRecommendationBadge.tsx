import React from 'react'
import { Award, Clock, History, MapPin, Star, Tag } from 'lucide-react'

const STYLES: Record<string, { cls: string; Icon: React.ComponentType<{ className?: string }> }> = {
  'Best overall': { cls: 'bg-orange-50 text-orange-700 border-orange-200', Icon: Award },
  'Fastest delivery': { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', Icon: Clock },
  'Best price': { cls: 'bg-sky-50 text-sky-700 border-sky-200', Icon: Tag },
  'Highest rated': { cls: 'bg-amber-50 text-amber-800 border-amber-200', Icon: Star },
  Nearest: { cls: 'bg-indigo-50 text-indigo-700 border-indigo-200', Icon: MapPin },
  'Previously ordered': { cls: 'bg-slate-100 text-slate-700 border-slate-200', Icon: History },
}

export default function RestaurantRecommendationBadge({ label }: { label: string }) {
  const s = STYLES[label] || { cls: 'bg-slate-100 text-slate-700 border-slate-200', Icon: Award }
  const Icon = s.Icon
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${s.cls}`}
      data-testid="restaurant-badge"
    >
      <Icon className="h-2.5 w-2.5 shrink-0" />
      {label}
    </span>
  )
}
