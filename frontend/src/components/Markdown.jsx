import { Fragment } from 'react'

/**
 * Tiny, safe Markdown renderer for assistant answers (no innerHTML).
 * Supports paragraphs, "-"/"1." lists, **bold**, `code` and [links](url).
 * Internal links (starting with "/") are handled by `onNavigate`.
 */
function inline(text, onNavigate, keyBase) {
  const out = []
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g
  let last = 0
  let m
  let i = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const token = m[0]
    const key = `${keyBase}-${i++}`
    if (token.startsWith('**')) {
      out.push(<strong key={key} className="font-semibold text-slate-900">{token.slice(2, -2)}</strong>)
    } else if (token.startsWith('`')) {
      out.push(<code key={key} className="rounded bg-slate-100 px-1 py-0.5 text-[0.9em]">{token.slice(1, -1)}</code>)
    } else {
      const [, label, href] = token.match(/\[([^\]]+)\]\(([^)\s]+)\)/)
      const internal = href.startsWith('/')
      const safe = internal || /^https?:\/\//i.test(href)
      out.push(
        safe ? (
          <a
            key={key}
            href={href}
            target={internal ? undefined : '_blank'}
            rel={internal ? undefined : 'noreferrer'}
            onClick={(e) => {
              if (internal && onNavigate) {
                e.preventDefault()
                onNavigate(href)
              }
            }}
            className="font-medium text-brand-600 underline decoration-brand-300 underline-offset-2 hover:decoration-brand-600"
          >
            {label}
          </a>
        ) : (
          label
        ),
      )
    }
    last = m.index + token.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

export function Markdown({ text, onNavigate }) {
  const blocks = text.replace(/\r/g, '').split(/\n{2,}/)
  return (
    <div className="space-y-2.5">
      {blocks.map((block, bi) => {
        const lines = block.split('\n').filter((l) => l.trim() !== '')
        const isList = lines.length > 0 && lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l))
        if (isList) {
          const ordered = /^\s*\d/.test(lines[0])
          const Tag = ordered ? 'ol' : 'ul'
          return (
            <Tag key={bi} className={ordered ? 'list-decimal space-y-1 pl-5' : 'list-disc space-y-1 pl-5 marker:text-slate-400'}>
              {lines.map((l, li) => (
                <li key={li}>{inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ''), onNavigate, `${bi}-${li}`)}</li>
              ))}
            </Tag>
          )
        }
        return (
          <p key={bi}>
            {lines.map((l, li) => (
              <Fragment key={li}>
                {li > 0 && <br />}
                {inline(l, onNavigate, `${bi}-${li}`)}
              </Fragment>
            ))}
          </p>
        )
      })}
    </div>
  )
}
