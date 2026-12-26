import React from 'react'
import { parseChatMarkdownBlocks, stripInternalIds } from '../utils/chatPresentation'

function renderInline(text: string): React.ReactNode[] {
  const cleaned = stripInternalIds(text)
  const tokens = cleaned.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={i} className="font-semibold text-[#172B23]">
          {tok.slice(2, -2)}
        </strong>
      )
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      const inner = tok.slice(1, -1)
      if (/^[DR]\d{3,4}$/i.test(inner)) return null
      return (
        <code key={i} className="rounded bg-[#F5F2EB] px-1 py-0.5 font-mono text-[12px] text-[#103B30]">
          {inner}
        </code>
      )
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>
  })
}

export default function ChatMarkdown({ text }: { text: string }) {
  const blocks = parseChatMarkdownBlocks(text)
  if (!blocks.length) return null

  return (
    <div className="space-y-2 min-w-0 break-words">
      {blocks.map((block, idx) => {
        if (block.type === 'table') {
          return (
            <div
              key={`tbl-${idx}`}
              className="overflow-x-auto rounded-xl border border-[#E6E7E0] bg-white"
              data-testid="chat-markdown-table"
            >
              <table className="w-full min-w-[260px] border-collapse text-left text-[12.5px]">
                <thead>
                  <tr className="border-b border-[#E6E7E0] bg-[#F5F2EB]/80 text-[#657169]">
                    {block.headers.map((h, hi) => (
                      <th key={hi} className="px-3 py-2 font-semibold whitespace-nowrap">
                        {renderInline(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E7E0]/70">
                  {block.rows.map((r, ri) => (
                    <tr key={ri} className="text-[#172B23]">
                      {block.headers.map((_h, ci) => (
                        <td key={ci} className="px-3 py-2 align-top">
                          {r[ci] ? renderInline(r[ci]) : '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
        if (block.type === 'heading') {
          const cls =
            block.level === 1
              ? 'text-[15px] font-bold text-[#172B23] pt-0.5'
              : block.level === 2
                ? 'text-[14px] font-bold text-[#172B23] pt-0.5'
                : 'text-[13px] font-bold text-[#103B30] pt-0.5'
          return (
            <div key={`h-${idx}`} className={cls}>
              {renderInline(block.text)}
            </div>
          )
        }
        if (block.type === 'ul') {
          return (
            <ul key={`ul-${idx}`} className="space-y-1 pl-4 list-disc marker:text-[#C84608]/70 text-[13.5px] leading-relaxed">
              {block.items.map((it, ii) => (
                <li key={ii} className="break-words">
                  {renderInline(it)}
                </li>
              ))}
            </ul>
          )
        }
        if (block.type === 'ol') {
          return (
            <ol key={`ol-${idx}`} className="space-y-1 pl-5 list-decimal marker:font-semibold marker:text-[#657169] text-[13.5px] leading-relaxed">
              {block.items.map((it, ii) => (
                <li key={ii} className="break-words">
                  {renderInline(it)}
                </li>
              ))}
            </ol>
          )
        }
        return (
          <p key={`p-${idx}`} className="text-[13.5px] text-[#172B23] leading-relaxed break-words">
            {block.lines.map((pl, pi) => (
              <React.Fragment key={pi}>
                {pi > 0 && <br />}
                {renderInline(pl)}
              </React.Fragment>
            ))}
          </p>
        )
      })}
    </div>
  )
}
