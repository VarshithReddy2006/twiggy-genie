import React, { useState } from 'react'
import { CheckCircle2, ChevronDown, ChevronRight, ShieldAlert, Wrench } from 'lucide-react'
import type { ToolTrace } from '../types'

const SENSITIVE_KEY_RE = /(token|password|secret|auth|jwt|confirmation_id|cookie)/i

function sanitizeArgs(args?: Record<string, unknown>): Array<[string, string]> {
  if (!args) return []
  return Object.entries(args)
    .filter(([k]) => !SENSITIVE_KEY_RE.test(k))
    .map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])
}

function sourceBadge(source?: ToolTrace['source']): string | null {
  if (source === 'mcp') return 'MCP'
  if (source === 'rest') return 'REST'
  if (source === 'internal') return 'Internal'
  return null
}

export default function ToolTraceCard({
  calls,
  mode,
  latencyMs,
}: {
  calls: ToolTrace[]
  mode?: string
  latencyMs?: number
}) {
  const [open, setOpen] = useState(calls.some((c) => c.blocked))
  if (!calls.length && !mode) return null

  const blockedCount = calls.filter((c) => c.blocked).length
  const label = !calls.length
    ? 'Technical details'
    : blockedCount > 0
      ? `${calls.length} tool${calls.length > 1 ? 's' : ''} · ${blockedCount} blocked`
      : `${calls.length} tool${calls.length > 1 ? 's' : ''} executed`

  return (
    <div className="mb-2 rounded-xl border border-[#E6E7E0] bg-[#F5F2EB]/70 overflow-hidden text-xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        data-testid="tool-trace-toggle"
        className="w-full px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-[#F5F2EB] transition"
      >
        <span className="flex items-center gap-2 text-[#172B23] font-medium min-w-0">
          <Wrench className="w-3.5 h-3.5 text-[#103B30] shrink-0" aria-hidden="true" />
          <span className="truncate">{label}</span>
          {blockedCount > 0 && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#FEF3F2] text-[#B42318] border border-[#B42318]/20 text-[10px] font-semibold shrink-0">
              <ShieldAlert className="w-3 h-3" aria-hidden="true" /> Blocked
            </span>
          )}
        </span>
        <span className="inline-flex items-center gap-1 text-[11px] text-[#657169] shrink-0">
          <span>{open ? 'Hide' : 'Expand'}</span>
          {open ? (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </span>
      </button>

      {open && (
        <div className="border-t border-[#E6E7E0] divide-y divide-[#E6E7E0] bg-white">
          {(mode || typeof latencyMs === 'number') && (
            <div className="px-3 py-1.5 bg-[#FAF9F5] flex items-center justify-between gap-2 text-[10.5px] font-mono text-[#657169]">
              <span className="truncate">{mode ? `engine: ${mode}` : 'execution'}</span>
              {typeof latencyMs === 'number' && <span className="tabular-nums shrink-0">{latencyMs} ms</span>}
            </div>
          )}
          {calls.map((c, idx) => {
            const safeEntries = sanitizeArgs(c.args)
            const badge = sourceBadge(c.source)
            return (
              <div key={idx} className="px-3 py-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {c.blocked ? (
                      <ShieldAlert className="w-3.5 h-3.5 text-[#B42318] shrink-0" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#237A57] shrink-0" aria-hidden="true" />
                    )}
                    <span className="font-mono text-[11.5px] font-semibold text-[#172B23] truncate">
                      {c.name}
                    </span>
                    {badge && (
                      <span className="px-1.5 py-0.5 rounded bg-[#F5F2EB] text-[#657169] text-[10px] font-semibold">
                        {badge}
                      </span>
                    )}
                    {c.blocked && (
                      <span className="px-1.5 py-0.5 rounded bg-[#FEF3F2] text-[#B42318] text-[10px] font-semibold">
                        {c.error_code || 'BLOCKED'}
                      </span>
                    )}
                  </div>
                  {typeof c.duration_ms === 'number' && (
                    <span className="text-[11px] text-[#657169] tabular-nums shrink-0">{c.duration_ms} ms</span>
                  )}
                </div>

                {c.summary && <p className="text-[11.5px] text-[#657169] pl-5 leading-snug">{c.summary}</p>}

                {safeEntries.length > 0 && (
                  <dl className="ml-5 mt-1 rounded-lg bg-[#F5F2EB]/70 px-2.5 py-1.5 space-y-0.5 text-[11px] font-mono text-[#172B23]">
                    {safeEntries.map(([k, v]) => (
                      <div key={k} className="flex gap-1.5 break-all">
                        <dt className="text-[#657169] shrink-0">{k}:</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
