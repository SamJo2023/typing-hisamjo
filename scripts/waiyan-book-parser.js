// Parse the whole 外研社七下 textbook MD into one JSON per Unit.
//   Output: public/dicts/WaiYanChu7_2_M0{N}.json  (N = 1..6)
//
// Tolerates:
//   - entries split across multiple lines (joined until line ends with a page number)
//   - lines where the OCR mashed two entries together (multiple IPA markers split)
//
// Usage:
//   node scripts/waiyan-book-parser.js <textbook.md>

const fs = require('fs')
const path = require('path')

const [, , mdPath] = process.argv
if (!mdPath) {
  console.error('Usage: node scripts/waiyan-book-parser.js <textbook.md>')
  process.exit(1)
}

const rawLines = fs.readFileSync(mdPath, 'utf-8').split(/\r?\n/)

// --- Locate the main vocabulary section (line "# Words and expressions") ---
let startIdx = -1
for (let i = 0; i < rawLines.length; i++) {
  if (rawLines[i].trim() === '# Words and expressions') {
    startIdx = i
    break
  }
}
if (startIdx < 0) {
  console.error('Could not find "# Words and expressions" heading')
  process.exit(1)
}

// --- Collect lines until "##### Proper nouns" or "##### Vocabulary" ---
const contentLines = []
for (let i = startIdx + 1; i < rawLines.length; i++) {
  const t = rawLines[i].trim()
  if (t === '##### Proper nouns' || t === '##### Vocabulary') break
  contentLines.push(t)
}

// --- Group lines by Unit (attaching supplementary "Words and expressions" sections to the current Unit) ---
const units = new Map()
let currentUnit = null
const SUPP = '__SUPPLEMENTARY__'

for (const line of contentLines) {
  if (line.startsWith('<div') || line.startsWith('##### 外语教学')) continue

  const unitHeader = line.match(/^#####\s+Unit\s+(\d+)\s*$/)
  if (unitHeader) {
    currentUnit = parseInt(unitHeader[1], 10)
    if (!units.has(currentUnit)) units.set(currentUnit, [])
    continue
  }

  if (line === '##### Words and expressions') {
    if (currentUnit !== null) units.get(currentUnit).push(SUPP)
    continue
  }

  if (currentUnit !== null && line) units.get(currentUnit).push(line)
}

// --- Join multi-line entries. A line is "complete" when it ends with `<chinese-or-ascii> <digit>` ---
function joinMultiLines(lines) {
  const out = []
  let buf = ''
  for (const line of lines) {
    if (line === SUPP) {
      if (buf) {
        out.push(buf)
        buf = ''
      }
      out.push(line)
      continue
    }
    buf = buf ? buf + ' ' + line : line
    // matches "some-non-space-char + whitespace + digits + optional trailing ws"
    if (/[\)\u4e00-\u9fff\u3000-\u303f\uff00-\uffefa-zA-Z]\s+\d+\s*$/.test(buf)) {
      out.push(buf.trim())
      buf = ''
    }
  }
  if (buf) out.push(buf.trim())
  return out
}

// --- Parse a line that may contain 0, 1, or many IPA markers ---
function parseEntries(line) {
  const ipaRegex = /\/([^/\s]+)\//g
  const ipas = []
  let m
  while ((m = ipaRegex.exec(line)) !== null) {
    ipas.push({ start: m.index, end: m.index + m[0].length, ipa: m[1] })
  }

  if (ipas.length === 0) {
    // Try pattern: "phrase pos. meaning <page>"
    const posMatch = line.match(/^(.+?)\s+((?:adj|adv|n|v|pron|prep|conj|art|num|interj|aux)\.)\s*(.+?)\s+\d+\s*$/i)
    if (posMatch) {
      return [
        {
          name: posMatch[1].trim(),
          usphone: '',
          ukphone: '',
          trans: [`${posMatch[2]} ${posMatch[3]}`.trim()],
        },
      ]
    }
    // Try pattern: "phrase <chinese> <page>"
    const phraseMatch = line.match(/^([A-Za-z][A-Za-z\s]*?)\s+([\u4e00-\u9fff].*?)\s+\d+\s*$/)
    if (phraseMatch) {
      return [
        {
          name: phraseMatch[1].trim(),
          usphone: '',
          ukphone: '',
          trans: [phraseMatch[2].trim()],
        },
      ]
    }
    return []
  }

  const entries = []
  for (let i = 0; i < ipas.length; i++) {
    const ipa = ipas[i]
    const nextIpa = ipas[i + 1]

    // Name: last ASCII word run before the IPA
    const beforeIpa = line.slice(0, ipa.start)
    const nameMatch = beforeIpa.match(/([A-Za-z][A-Za-z\s]*?)\s*$/)
    if (!nameMatch) continue
    const name = nameMatch[1].trim()

    let afterIpa
    if (nextIpa) {
      // Cut off the next entry's name from the meaning
      const beforeNext = line.slice(0, nextIpa.start)
      const nextNameMatch = beforeNext.match(/([A-Za-z][A-Za-z\s]*?)\s*$/)
      const cutAt = nextNameMatch ? nextIpa.start - nextNameMatch[0].length : nextIpa.start
      afterIpa = line.slice(ipa.end, cutAt).trim()
    } else {
      afterIpa = line
        .slice(ipa.end)
        .replace(/\s+\d+\s*$/, '')
        .trim()
    }

    entries.push({ name, usphone: ipa.ipa, ukphone: ipa.ipa, trans: [afterIpa] })
  }
  return entries
}

// --- Process each Unit ---
const sortedUnits = [...units.entries()].sort((a, b) => a[0] - b[0])
const summary = []

for (const [unitNum, unitLines] of sortedUnits) {
  const joined = joinMultiLines(unitLines)
  const entries = []
  const seen = new Set()

  for (const line of joined) {
    if (line === SUPP) continue
    const parsed = parseEntries(line)
    if (parsed.length === 0) {
      console.warn(`[Unit ${unitNum}] skip: ${line}`)
      continue
    }
    for (const e of parsed) {
      const key = e.name.toLowerCase()
      if (seen.has(key)) {
        console.warn(`[Unit ${unitNum}] dup   : ${e.name}`)
        continue
      }
      seen.add(key)
      entries.push(e)
    }
  }

  const fileName = `WaiYanChu7_2_U0${unitNum}.json`
  const outPath = path.join('public', 'dicts', fileName)
  fs.writeFileSync(outPath, JSON.stringify(entries, null, 2) + '\n')
  summary.push({ unit: unitNum, count: entries.length, file: fileName })
}

console.log('\nDone. Summary:')
for (const s of summary) {
  console.log(`  Unit ${s.unit}: ${s.count} entries -> ${s.file}`)
}
