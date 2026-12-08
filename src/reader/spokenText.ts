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
  const spans: { start: number; node: Text; offset: number; length: number }[] = []
  let spoken = ''
  let previousBlock: Element | null = null
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      if (!start || start.comparePoint(node, 0) >= 0) spoken += '\n'
      continue
    }
    const text = node as Text
    if (start?.comparePoint(text, text.length) === -1) continue
    const parent = text.parentElement!
    if (doc.defaultView?.getComputedStyle(parent).visibility === 'hidden') continue
    const block = parent.closest(BLOCK)
    if (block !== previousBlock) spoken += '\n'
    previousBlock = block
    const offset = start?.startContainer === text ? start.startOffset : 0
    const value = text.data.slice(offset).replace(/\s/gu, ' ')
    if (!value) continue
    spans.push({ start: spoken.length, node: text, offset, length: value.length })
    spoken += value
  }
  return {
    text: spoken,
    sourceAt(index: number) {
      let low = 0
      let high = spans.length
      while (low < high) {
        const middle = Math.floor((low + high) / 2)
        if (spans[middle].start <= index) low = middle + 1
        else high = middle
      }
      const span = spans[low - 1]
      if (span && index < span.start + span.length) {
        return { node: span.node, offset: span.offset + index - span.start }
      }
    },
  }
}

interface SpeechPart { text: string; pause: number; start: number; end: number }

function splitPhrases(text: string, sourceOffset: number, sentences?: Intl.Segmenter): SpeechPart[] {
  const segments = sentences ? Array.from(sentences.segment(text))
    : Array.from(text.matchAll(/.*?[.!?]+[”’»"')\]]*(?=\s|$)|.+$/gu), match => ({ segment: match[0], index: match.index }))
  return segments.flatMap(({ segment, index }) => {
    // Split at commas between phrases while keeping decimal numbers intact.
    const clauses = Array.from(segment.matchAll(/.*?,[”’»"')\]]*(?=\s|\p{L})|.+$/gu))
    return clauses.flatMap((match, clauseIndex) => {
      const clause = match[0].trimStart()
      const clauseStart = sourceOffset + index + match.index + match[0].length - clause.length
      const pause = clauseIndex === clauses.length - 1 ? 500 : 300
      // Keep long clauses within the model's input limit.
      const chunks = Array.from(clause.trimEnd().matchAll(/.{0,139}[;:](?=\s|$)|.{1,140}(?=\s|$)|.{1,140}/gu))
      return chunks.flatMap((chunk, i) => {
        const firstWord = chunk[0].search(/[\p{L}\p{N}]/u)
        if (firstWord < 0) return []
        const start = clauseStart + chunk.index
        return [{
          text: chunk[0].replace(/\u00ad/gu, '').normalize('NFC').replace(/\s+/gu, ' ').trim(),
          pause: i === chunks.length - 1 ? pause : /[;:]$/u.test(chunk[0]) ? 100 : 0,
          start: start + firstWord,
          end: start + chunk[0].trimEnd().length - 1,
        }]
      })
    })
  })
}

export function splitSpeech(text: string) {
  const sentences = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('vi', { granularity: 'sentence' }) : undefined
  const parts: SpeechPart[] = []
  // Mask note markers so every speech part still points into the original text.
  const cleaned = text.replace(/\(\d+\)/gu, marker => ' '.repeat(marker.length))

  for (const line of cleaned.matchAll(/[^\r\n]+/gu)) {
    const fragments = line[0].split(/(\.{3,}|…+|(?<![\p{L}\p{N}_])o0o(?![\p{L}\p{N}_]))/giu)
    let sourceOffset = line.index
    for (const [index, fragment] of fragments.entries()) {
      const offset = sourceOffset
      sourceOffset += fragment.length
      if (index % 2 === 0) {
        parts.push(...splitPhrases(fragment.replace(/\s/gu, ' '), offset, sentences))
        continue
      }
      const pause = fragment.toLowerCase() === 'o0o' ? 2000 : 1000
      const last = parts.at(-1)
      if (last) last.pause = Math.max(last.pause, pause)
      else parts.push({ text: '', pause, start: offset, end: offset })
    }
    const last = parts.at(-1)
    if (last) last.pause = Math.max(last.pause, 800)
  }
  return parts.some(part => part.text) ? parts : []
}
