import React, { useState } from 'react'
import { ChevronDown, ChevronRight, ShieldAlert, CheckCircle2, Wrench } from 'lucide-react'
import type { ToolTrace } from '../types'

export default function ToolTraceCard({ calls }: { calls: ToolTrace[] }) {
  const [open, setOpen] = useState(calls.some((c) => c.blocked))
  if (!calls.length) return null

  const blockedCount = calls.filter((c) => c.blocked).length

  return (
    <div className="mb-2 rounded-xl border border-slate-200 bg-slate-50/90 overflow-hidden text-xs">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full px-3 py-2 flex items-center justify-between hover:bg-slate-100/80 transition"
      >
        <div className="flex items-center gap-2 text-slate-700 font-semibold">
          <Wrench className="w-3.5 h-3.5 text-orange-600" />
          <span>{calls.length} MCP tool call{calls.length > 1 ? 's' : ''}</span>
          {blockedCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-bold">
              <ShieldAlert className="w-3 h-3" /> {blockedCount} blocked
            </span>
          )}
        </div>
        {open ? <ChevronDown className="w-3.5 h-3.5 text-slate-400" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
      </button>

      {open && (
        <div className="border-t border-slate-200 divide-y divide-slate-200/70 bg-white">
          {calls.map((c, idx) => (
            <div key={idx} className="px-3 py-2 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-slate-800">
                  {c.blocked ? (
                    <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  )}
                  <span>{c.name}</span>
                  {c.blocked && (
                    <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px]">
                      {c.error_code || 'BLOCKED'}
                    </span>
                  )}
                </div>
                {typeof c.duration_ms === 'number' && (
                  <span className="text-[10px] text-slate-400 tabular-nums">{c.duration_ms}ms</span>
                )}
              </div>
              {c.summary && <div className="text-[11px] text-slate-600 pl-5">{c.summary}</div>}
              {c.args && Object.keys(c.args).length > 0 && (
                <pre className="ml-5 text-[10px] text-slate-500 bg-slate-50 rounded px-2 py-1 overflow-x-auto font-mono">
                  {JSON.stringify(c.args)}
                </pre>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
