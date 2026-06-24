// Convert a markdown vocabulary list (外研版 format) into a Qwerty Learner dictionary JSON file.
//
// Usage:
//   node scripts/waiyan-parser.js <input.md> <output.json>
//
// Input format — one entry per line:
//   word  /ipa/  pos. meaning  page          // most common
//   phrase pos. meaning  page                 // phrase, no IPA
//   phrase meaning  page                      // phrase, no pos, no IPA
//
// Output: an array of { name, trans: string[], usphone, ukphone }

const fs = require('fs')

const [, , inputPath, outputPath] = process.argv
if (!inputPath || !outputPath) {
  console.error('Usage: node scripts/waiyan-parser.js <input.md> <output.json>')
  process.exit(1)
}

const lines = fs.readFileSync(inputPath, 'utf-8').split(/\r?\n/)
const entries = []

for (const raw of lines) {
  const line = raw.trim()
  if (!line || line.startsWith('#')) continue

  // Strip trailing page number
  const pageMatch = line.match(/\s+(\d+)\s*$/)
  if (!pageMatch) {
    console.warn(`skip (no page number): ${line}`)
    continue
  }
  const body = line.slice(0, pageMatch.index).trim()

  // Pattern A: "word /ipa/ pos. meaning"
  const ipaMatch = body.match(/^(.+?)\s+\/([^/]+)\/\s+(.+)$/)
  if (ipaMatch) {
    entries.push({
      name: ipaMatch[1].trim(),
      usphone: ipaMatch[2].trim(),
      ukphone: ipaMatch[2].trim(),
      trans: [ipaMatch[3].trim()],
    })
    continue
  }

  // Pattern B: "phrase pos. meaning" (no IPA)
  const posMatch = body.match(/^(.+?)\s+((?:adj|adv|n|v|pron|prep|conj|art|num|interj|aux)\.)\s*(.+)$/i)
  if (posMatch) {
    entries.push({
      name: posMatch[1].trim(),
      usphone: '',
      ukphone: '',
      trans: [`${posMatch[2]} ${posMatch[3]}`.trim()],
    })
    continue
  }

  // Pattern C: "phrase meaning" — split ASCII name from Chinese meaning
  const phraseMatch = body.match(/^([A-Za-z][A-Za-z\s]*?)\s+([\u4e00-\u9fff].*)$/)
  if (phraseMatch) {
    entries.push({
      name: phraseMatch[1].trim(),
      usphone: '',
      ukphone: '',
      trans: [phraseMatch[2].trim()],
    })
    continue
  }

  console.warn(`skip (could not parse): ${line}`)
}

fs.writeFileSync(outputPath, JSON.stringify(entries, null, 2) + '\n')
console.log(`wrote ${entries.length} entries to ${outputPath}`)
