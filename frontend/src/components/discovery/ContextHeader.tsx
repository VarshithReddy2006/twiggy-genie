import React from 'react'
import { Clock, MapPin } from 'lucide-react'
import type { DiscoveryContextInfo } from '../../types'

export default function ContextHeader({ ctx }: { ctx: DiscoveryContextInfo }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-500" data-testid="discovery-context">
      <span className="inline-flex items-center gap-1">
        <MapPin className="h-3.5 w-3.5 text-orange-500" />
        {ctx.city}
      </span>
      <span className="inline-flex items-center gap-1">
        <Clock className="h-3.5 w-3.5 text-orange-500" />
        {ctx.local_time} · {ctx.meal_slot_label}
      </span>
      {ctx.weather && (
        <span className="inline-flex items-center gap-1" data-testid="discovery-weather">
          <span aria-hidden="true">{ctx.weather.icon}</span>
          {ctx.weather.temperature}°C · {ctx.weather.condition}
        </span>
      )}
    </div>
  )
}
