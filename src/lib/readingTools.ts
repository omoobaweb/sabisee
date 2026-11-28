const STOP_WORDS = new Set('a an and are as at be been but by for from had has have he her hers him his i if in into is it its me my of on or our ours she so than that the their theirs them then there these they this those to was we were what when where which who will with you your'.split(' '))

function getSentences(text: string): string[] {
  return (text.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? []).map(value => value.trim()).filter(value => value.length > 24)
}

export type ReadingInsight = { summary: string; keyPoints: string[]; note: string }

export function createReadingInsight(text: string): ReadingInsight {
  const sentences = getSentences(text)
  if (!sentences.length) return { summary: '', keyPoints: [], note: 'Add a few complete sentences to generate reading insights.' }
  const frequency = new Map<string, number>()
  const wordsBySentence = sentences.map(sentence => (sentence.toLowerCase().match(/[a-z0-9']+/g) ?? []).filter(word => word.length > 2 && !STOP_WORDS.has(word)))
  for (const words of wordsBySentence) for (const word of words) frequency.set(word, (frequency.get(word) ?? 0) + 1)
  const ranked = sentences.map((sentence, index) => {
    const words = wordsBySentence[index]
    const score = words.reduce((sum, word) => sum + (frequency.get(word) ?? 0), 0) / Math.max(words.length, 1)
    return { sentence, index, score }
  })
  const count = Math.min(3, Math.max(1, Math.ceil(sentences.length / 5)))
  const summary = [...ranked].sort((a, b) => b.score - a.score).slice(0, count).sort((a, b) => a.index - b.index).map(item => item.sentence).join(' ')
  const keyPoints = [...ranked].sort((a, b) => b.score - a.score).slice(0, Math.min(5, sentences.length)).sort((a, b) => a.index - b.index).map(item => item.sentence)
  return { summary, keyPoints, note: 'These insights are selected from the original text using a local extractive method. They may miss context or nuance; check them against the source.' }
}
