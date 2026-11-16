const BLOCK = 'address, article, aside, blockquote, dd, div, dl, dt, figcaption, figure, h1, h2, h3, h4, h5, h6, header, li, main, p, pre, section, td, th'
const SKIP = 'script, style, noscript, template, svg, rt, rp, [hidden], [aria-hidden="true"]'

export function getSpokenText(doc: Document, visible?: Range) {
  const start = visible?.cloneRange()
  start?.collapse(true)
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT
      const element = node as Element
      const display = doc.defaultView?.getComputedStyle(element).display
      if (element.matches(SKIP) || display === 'none') return NodeFilter.FILTER_REJECT
      return element.localName === 'br' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP
    },
  })
  const parts: string[] = []
  let previousBlock: Element | null = null
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      if (!start || start.comparePoint(node, 0) >= 0) parts.push('\n')
      continue
    }
    const text = node as Text
    if (start?.comparePoint(text, text.length) === -1) continue
    const parent = text.parentElement!
    if (doc.defaultView?.getComputedStyle(parent).visibility === 'hidden') continue
    const block = parent.closest(BLOCK)
    if (block !== previousBlock) parts.push('\n')
    previousBlock = block
    parts.push(text.data.slice(start?.startContainer === text ? start.startOffset : 0).replace(/\s+/g, ' '))
  }
  return parts.join('')
}

export function splitSpeech(text: string) {
  const sentences = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('vi', { granularity: 'sentence' }) : undefined
  return text.split(/\r\n?|\n/u).flatMap(paragraph => {
    const value = paragraph.trim()
    const segments = sentences ? Array.from(sentences.segment(value), item => item.segment)
      : value.match(/.*?[.!?…]+[”’»"')\]]*(?=\s|$)|.+$/gu) ?? []
    const parts = segments.flatMap(segment => {
      // Split at commas between phrases while keeping decimal numbers intact.
      const clauses = segment.trim().match(/.*?,[”’»"')\]]*(?=\s|\p{L})|.+$/gu) ?? []
      return clauses.flatMap((clause, index) => {
        const pause = index === clauses.length - 1 ? 500 : 300
        // Keep long clauses within the model's input limit.
        const chunks = clause.trim().match(/.{0,139}[;:](?=\s|$)|.{1,140}(?=\s|$)|.{1,140}/gu) ?? []
        return chunks.map((chunk, i) => ({
          text: chunk.trim(),
          pause: i === chunks.length - 1 ? pause : /[;:]$/u.test(chunk) ? 100 : 0,
        }))
      })
    })
    if (parts.length) parts[parts.length - 1].pause = 800
    return parts
  })
}
