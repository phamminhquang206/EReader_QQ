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

interface SpeechPart { text: string; pause: number }

function splitPhrases(text: string, sentences?: Intl.Segmenter): SpeechPart[] {
  const value = text.trim()
  const segments = sentences ? Array.from(sentences.segment(value), item => item.segment)
    : value.match(/.*?[.!?]+[”’»"')\]]*(?=\s|$)|.+$/gu) ?? []
  return segments.flatMap(segment => {
    // Split at commas between phrases while keeping decimal numbers intact.
    const clauses = segment.trim().match(/.*?,[”’»"')\]]*(?=\s|\p{L})|.+$/gu) ?? []
    return clauses.flatMap((clause, index) => {
      if (!/[\p{L}\p{N}]/u.test(clause)) return []
      const pause = index === clauses.length - 1 ? 500 : 300
      // Keep long clauses within the model's input limit.
      const chunks = clause.trim().match(/.{0,139}[;:](?=\s|$)|.{1,140}(?=\s|$)|.{1,140}/gu) ?? []
      return chunks.map((chunk, i) => ({
        text: chunk.trim(),
        pause: i === chunks.length - 1 ? pause : /[;:]$/u.test(chunk) ? 100 : 0,
      }))
    })
  })
}

export function splitSpeech(text: string) {
  const sentences = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('vi', { granularity: 'sentence' }) : undefined
  const parts: SpeechPart[] = []
  const cleaned = text.replace(/\u00ad/gu, '').normalize('NFC')
    .replace(/(?<=[\p{L}\p{N}])(?:\(\d+\))+(?=[\p{L}\p{N}])/gu, ' ')
    .replace(/\(\d+\)/gu, '')

  for (const paragraph of cleaned.split(/\r\n?|\n/u)) {
    const fragments = paragraph.split(/(\.{3,}|…+|(?<![\p{L}\p{N}_])o0o(?![\p{L}\p{N}_]))/giu)
    for (const [index, fragment] of fragments.entries()) {
      if (index % 2 === 0) {
        parts.push(...splitPhrases(fragment.replace(/\s+/gu, ' '), sentences))
        continue
      }
      const pause = fragment.toLowerCase() === 'o0o' ? 2000 : 1000
      const last = parts.at(-1)
      if (last) last.pause = Math.max(last.pause, pause)
      else parts.push({ text: '', pause })
    }
    const last = parts.at(-1)
    if (last) last.pause = Math.max(last.pause, 800)
  }
  return parts.some(part => part.text) ? parts : []
}
