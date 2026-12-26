import React, { useEffect, useRef, useState } from 'react'
import { ExternalLink, X } from 'lucide-react'
import { api } from '../../api'
import { isAllowedImageUrl } from './FoodImage'
import type { ImageCredit } from '../../types'

interface Props {
  open: boolean
  onClose: () => void
}

const SAFE_LINK_HOSTS = new Set([
  'commons.wikimedia.org',
  'creativecommons.org',
  'www.pexels.com',
  'pexels.com',
])

function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && SAFE_LINK_HOSTS.has(u.hostname.toLowerCase()) ? u.toString() : null
  } catch {
    return null
  }
}

export default function ImageCreditsModal({ open, onClose }: Props) {
  const [credits, setCredits] = useState<ImageCredit[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    closeBtnRef.current?.focus()
    setLoading(true)
    setError(null)
    api
      .discoveryCredits()
      .then((res) => setCredits(res.credits || []))
      .catch(() => setError('Could not load image credits right now.'))
      .finally(() => setLoading(false))
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="image-credits-title"
        className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
        data-testid="image-credits-modal"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="image-credits-title" className="text-lg font-extrabold text-slate-900">
              Image Credits & Licenses
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Selected hero and landing gallery dishes use original AI-generated illustrative photography (labeled accordingly).
              Other food photographs are representative images reused under Creative Commons / Public Domain licenses from Wikimedia Commons.
              Modified adaptations (cropped to 4:3, resized, converted to WebP) are credited below.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close image credits"
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading ? (
            <p className="py-8 text-center text-sm text-slate-500">Loading image credits…</p>
          ) : error ? (
            <p className="py-8 text-center text-sm text-red-700" role="alert">{error}</p>
          ) : credits.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">No external food photographs are currently active; placeholders are shown.</p>
          ) : (
            <ul className="divide-y divide-slate-100" aria-label="Photograph attributions">
              {credits.map((c) => {
                const srcLink = safeExternalUrl(c.source_url)
                const licLink = safeExternalUrl(c.license_url)
                const authorLink = safeExternalUrl(c.photographer_url)
                return (
                  <li key={c.image_category} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-start">
                    {isAllowedImageUrl(c.image_url) && (
                      <img
                        src={c.image_url}
                        alt={c.display_name}
                        loading="lazy"
                        className="aspect-[4/3] w-24 shrink-0 rounded-xl border border-slate-200 object-cover bg-orange-50"
                      />
                    )}
                    <div className="min-w-0 flex-1 text-xs leading-relaxed text-slate-600">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900">{c.display_name}</span>
                        {c.veg_type && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                            {c.veg_type}
                          </span>
                        )}
                        {c.license &&
                          (licLink ? (
                            <a
                              href={licLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 hover:underline"
                            >
                              {c.license}
                              <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                            </a>
                          ) : (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                              {c.license}
                            </span>
                          ))}
                      </div>
                      <p className="mt-1">
                        Creator:{' '}
                        {authorLink ? (
                          <a href={authorLink} target="_blank" rel="noopener noreferrer" className="font-medium text-slate-800 underline hover:text-orange-700">
                            {c.photographer}
                          </a>
                        ) : (
                          <span className="font-medium text-slate-800">{c.photographer}</span>
                        )}
                        {srcLink && (
                          <>
                            {' '}·{' '}
                            <a href={srcLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-orange-700 underline hover:text-orange-800">
                              {c.provider === 'pexels' ? 'Source on Pexels' : 'Source on Wikimedia Commons'}
                              <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                            </a>
                          </>
                        )}
                      </p>
                      {c.modifications && <p className="mt-0.5 text-[11px] text-slate-400">Modifications: {c.modifications}</p>}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
