/** Pure helpers for safe chat Markdown parsing, sanitization, and card gating. */

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'paragraph'; lines: string[] }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }

/** Remove internal catalogue IDs (never touching order IDs like ORD-XXXX). */
export function stripInternalIds(text: string): string {
  return text
    .replace(/\s*\((?:[DR]\d{3,4}(?:,\s*)?)+\)/g, '')
    .replace(/\b(?:dish_id|restaurant_id)\s*[:=]\s*["']?[DR]\d{3,4}["']?/gi, '')
}

export function isSeparatorRow(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed.includes('-')) return false
  return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(trimmed)
}

export function isPipeRow(line: string): boolean {
  const t = line.trim()
  return t.startsWith('|') && t.slice(1).includes('|')
}

export function splitTableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim())
}

/**
 * Detect standalone JSON payloads (`{...}` objects or `[{...}]` arrays of objects).
 * Preserves ordinary customer-facing text containing braces (e.g. "{extra spicy}")
 * and simple bracketed annotations (e.g. "[10]", "[veg]").
 */
export function isRawJsonPayloadLine(line: string): boolean {
  const t = line.trim()
  if (t.startsWith('{') && t.endsWith('}')) {
    try {
      const parsed = JSON.parse(t)
      return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
    } catch {
      return false
    }
  }
  if (t.startsWith('[') && t.endsWith(']')) {
    try {
      const parsed = JSON.parse(t)
      return (
        Array.isArray(parsed) &&
        parsed.length > 0 &&
        parsed.every((el) => typeof el === 'object' && el !== null && !Array.isArray(el))
      )
    } catch {
      return false
    }
  }
  return false
}

export function parseChatMarkdownBlocks(text: string): MarkdownBlock[] {
  if (!text) return []

  // Strip fenced ```json ... ``` blocks and raw JSON fenced blocks, preserving non-JSON code text
  const cleaned = text
    .replace(/```json[\s\S]*?```/gi, '')
    .replace(/```[\s\S]*?```/g, (m) => {
      const body = m.replace(/^```\w*\s*/, '').replace(/```$/, '').trim()
      return isRawJsonPayloadLine(body) ? '' : body
    })

  const rawLines = cleaned.split(/\r?\n/)
  const blocks: MarkdownBlock[] = []
  let i = 0

  while (i < rawLines.length) {
    const trimmed = rawLines[i].trim()
    if (!trimmed) {
      i++
      continue
    }

    if (isRawJsonPayloadLine(trimmed) || isSeparatorRow(trimmed)) {
      i++
      continue
    }

    // Valid Markdown table (non-empty header matching separator column count + 1+ body rows)
    if (isPipeRow(trimmed) && i + 1 < rawLines.length && isSeparatorRow(rawLines[i + 1])) {
      const headers = splitTableCells(trimmed)
      const sepCols = splitTableCells(rawLines[i + 1]).length
      const hasEmptyHeader = headers.some((h) => !h)
      if (headers.length >= 2 && !hasEmptyHeader && headers.length === sepCols) {
        i += 2
        const rows: string[][] = []
        while (i < rawLines.length && isPipeRow(rawLines[i]) && !isSeparatorRow(rawLines[i])) {
          rows.push(splitTableCells(rawLines[i]))
          i++
        }
        if (rows.length > 0) {
          blocks.push({ type: 'table', headers, rows })
        }
        continue
      }
      // Malformed header/separator mismatch -> fall through to orphan row cleanup
    }

    // Malformed / orphan pipe row -> readable text without raw pipes
    if (isPipeRow(trimmed)) {
      const cells = splitTableCells(trimmed).filter(Boolean)
      if (cells.length > 0) {
        blocks.push({ type: 'paragraph', lines: [cells.join(' · ')] })
      }
      i++
      continue
    }

    const hMatch = trimmed.match(/^(#{1,3})\s+(.*)$/)
    if (hMatch) {
      blocks.push({
        type: 'heading',
        level: hMatch[1].length as 1 | 2 | 3,
        text: hMatch[2],
      })
      i++
      continue
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < rawLines.length && /^[-*•]\s+/.test(rawLines[i].trim())) {
        items.push(rawLines[i].trim().replace(/^[-*•]\s+/, ''))
        i++
      }
      blocks.push({ type: 'ul', items })
      continue
    }

    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < rawLines.length && /^\d+[.)]\s+/.test(rawLines[i].trim())) {
        items.push(rawLines[i].trim().replace(/^\d+[.)]\s+/, ''))
        i++
      }
      blocks.push({ type: 'ol', items })
      continue
    }

    const paraLines: string[] = []
    while (i < rawLines.length) {
      const cur = rawLines[i].trim()
      if (
        !cur ||
        isSeparatorRow(cur) ||
        isPipeRow(cur) ||
        isRawJsonPayloadLine(cur) ||
        /^(#{1,3}\s+|[-*•]\s+|\d+[.)]\s+)/.test(cur)
      ) {
        break
      }
      paraLines.push(cur)
      i++
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', lines: paraLines })
    }
  }

  return blocks
}

export function formatDeliveryLabel(deliveryFee: number, subtotal: number): { label: string; isFree: boolean } {
  const isFree = deliveryFee === 0 && subtotal > 0
  return {
    label: isFree ? 'Free delivery' : `₹${deliveryFee}`,
    isFree,
  }
}

export function formatAllergenSummary(allergens?: string[] | null): string {
  if (Array.isArray(allergens) && allergens.length > 0) {
    return `Allergens: ${allergens.join(', ')}`
  }
  return 'Allergens not listed in catalogue — confirm with restaurant'
}

export function resolveChatCardVisibility(msg: {
  retryPrompt?: string | null
  hasFailedMutation?: boolean
  cartSummary?: { status: 'added' | 'updated' | 'removed' | 'snapshot'; restaurant_name?: string | null } | null
  mealCombo?: unknown | null
  preview?: unknown | null
}): {
  showMealCombo: boolean
  showCartSummaryCard: boolean
  showCompactMutationBadge: boolean
  mutationStatusLabel: string | null
} {
  const failed = Boolean(msg.retryPrompt) || Boolean(msg.hasFailedMutation)
  if (failed) {
    return {
      showMealCombo: false,
      showCartSummaryCard: false,
      showCompactMutationBadge: false,
      mutationStatusLabel: null,
    }
  }
  const statusMap: Record<string, string> = {
    added: 'Added to cart',
    updated: 'Quantity updated',
    removed: 'Removed from cart',
  }
  const mutationStatusLabel = msg.cartSummary ? (statusMap[msg.cartSummary.status] ?? null) : null
  const hasPreview = Boolean(msg.preview)
  const hasCartSummary = Boolean(msg.cartSummary)

  // Never render both CartSummaryCard and OrderPreviewCard pricing tables in the same bubble.
  // When OrderPreviewCard is shown, preserve mutation confirmation via a compact 1-line status badge.
  return {
    showMealCombo: Boolean(msg.mealCombo),
    showCartSummaryCard: hasCartSummary && !hasPreview,
    showCompactMutationBadge: hasCartSummary && hasPreview && Boolean(mutationStatusLabel),
    mutationStatusLabel,
  }
}
