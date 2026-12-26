import React, { useEffect, useState } from 'react'
import { Check, Copy, Eye, EyeOff, Terminal, X } from 'lucide-react'
import { API_BASE, getStoredToken } from '../api'

interface Props {
  onClose: () => void
}

const MASKED_TOKEN = '•••••••• (masked — click Copy JSON to copy full config)'

export default function McpModal({ onClose }: Props) {
  const [copied, setCopied] = useState<string | null>(null)
  const [showToken, setShowToken] = useState(false)
  const rawToken = getStoredToken()
  const tokenForCopy = rawToken || '<YOUR_BEARER_TOKEN>'
  const tokenForDisplay = !rawToken ? '<YOUR_BEARER_TOKEN>' : showToken ? rawToken : MASKED_TOKEN
  const mcpUrl = `${API_BASE || window.location.origin}/mcp`

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const makeConfig = (token: string) =>
    JSON.stringify(
      {
        mcpServers: {
          'twiggy-genie': {
            url: mcpUrl,
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        },
      },
      null,
      2,
    )

  const displaySnippet = makeConfig(tokenForDisplay)
  const copySnippet = makeConfig(tokenForCopy)

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text)
    setCopied(key)
    setTimeout(() => setCopied(null), 1500)
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="mcp-modal-title"
        className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div id="mcp-modal-title" className="flex items-center gap-2 font-bold text-slate-900">
            <Terminal className="w-4 h-4 text-orange-600" />
            Connect Any MCP Client
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close MCP dialog"
            className="p-1 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <p className="text-slate-600 leading-relaxed">
            Twiggy Genie exposes all <strong>9 typed MCP tools</strong> over remote Streamable HTTP at{' '}
            <code className="px-1.5 py-0.5 bg-slate-100 rounded font-mono">{mcpUrl}</code> with your per-user Bearer JWT.
          </p>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1 font-semibold text-slate-700">
              <span>Cursor / MCP Client Config</span>
              <div className="flex items-center gap-3 shrink-0">
                {rawToken && (
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    aria-label={showToken ? 'Hide token' : 'Show token'}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-700"
                  >
                    {showToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {showToken ? 'Hide token' : 'Show token'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => copyText('cfg', copySnippet)}
                  className="inline-flex items-center gap-1 text-orange-600 hover:text-orange-700"
                >
                  {copied === 'cfg' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied === 'cfg' ? 'Copied' : 'Copy JSON'}
                </button>
              </div>
            </div>
            <pre className="bg-slate-950 text-emerald-300 p-3 rounded-xl overflow-x-auto font-mono text-[11px] leading-relaxed">
              {displaySnippet}
            </pre>
            {rawToken && !showToken && (
              <p className="mt-1 text-[11px] text-slate-500">
                Token is masked to prevent accidental screen-share exposure. Copy JSON includes your full Bearer JWT.
              </p>
            )}
          </div>

          <div className="bg-orange-50 border border-orange-200 rounded-xl p-3 text-slate-700">
            <div className="font-semibold text-orange-900 mb-1">Test with MCP Inspector</div>
            <code className="font-mono text-[11px] block">npx @modelcontextprotocol/inspector</code>
            <div className="mt-1 text-slate-600">
              Transport: <strong>Streamable HTTP</strong> · Header: <code>Authorization: Bearer &lt;token&gt;</code>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
