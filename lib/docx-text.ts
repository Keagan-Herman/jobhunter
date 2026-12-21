import { inflateRawSync } from 'zlib'

// Reads the text of a Word (.docx) file without a dependency: a .docx is a zip archive whose body is
// word/document.xml. Only what a CV needs: paragraphs, tabs and line breaks, no tables or images.

const MAX_XML_BYTES = 5 * 1024 * 1024

export class DocxError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DocxError'
  }
}

// Finds one file in a zip archive and returns its bytes, or null when it isn't there.
export function readZipEntry(zip: Buffer, wanted: string, maxBytes = MAX_XML_BYTES): Buffer | null {
  // End of central directory record: 22 bytes plus a comment of up to 64 KB, at the end of the file
  let eocd = -1
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 65_535); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new DocxError('Not a valid .docx file')

  const entries = zip.readUInt16LE(eocd + 10)
  let offset = zip.readUInt32LE(eocd + 16)
  for (let n = 0; n < entries; n++) {
    if (offset + 46 > zip.length || zip.readUInt32LE(offset) !== 0x02014b50) throw new DocxError('Not a valid .docx file')
    const method = zip.readUInt16LE(offset + 10)
    const compressedSize = zip.readUInt32LE(offset + 20)
    const size = zip.readUInt32LE(offset + 24)
    const nameLength = zip.readUInt16LE(offset + 28)
    const extraLength = zip.readUInt16LE(offset + 30)
    const commentLength = zip.readUInt16LE(offset + 32)
    const localOffset = zip.readUInt32LE(offset + 42)
    const name = zip.subarray(offset + 46, offset + 46 + nameLength).toString('utf8')
    offset += 46 + nameLength + extraLength + commentLength
    if (name !== wanted) continue

    if (size > maxBytes) throw new DocxError('This .docx is too large to read')
    if (localOffset + 30 > zip.length || zip.readUInt32LE(localOffset) !== 0x04034b50) throw new DocxError('Not a valid .docx file')
    const start = localOffset + 30 + zip.readUInt16LE(localOffset + 26) + zip.readUInt16LE(localOffset + 28)
    const data = zip.subarray(start, start + compressedSize)
    if (method === 0) return Buffer.from(data)
    if (method === 8) return inflateRawSync(data, { maxOutputLength: maxBytes })
    throw new DocxError('This .docx uses compression that cannot be read')
  }
  return null
}

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => safeCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&')
}

function safeCodePoint(code: number): string {
  return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
}

// Plain text from WordprocessingML: one line per paragraph (table cells hold paragraphs too).
export function documentXmlToText(xml: string): string {
  return decodeEntities(
    xml
      .replace(/<w:tab\/>/g, '\t')
      .replace(/<w:(br|cr)\b[^>]*\/>/g, '\n')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function extractDocxText(file: Buffer): string {
  const xml = readZipEntry(file, 'word/document.xml')
  if (!xml) throw new DocxError('Not a valid .docx file')
  return documentXmlToText(xml.toString('utf8'))
}

export function isDocx(fileName: string, mimeType: string): boolean {
  return /\.docx$/i.test(fileName) || mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
}

export function isPdf(fileName: string, mimeType: string): boolean {
  return /\.pdf$/i.test(fileName) || mimeType.includes('pdf')
}

// AI output sometimes uses typographic hyphens, quotes and spaces (for example U+2011 in
// "full-stack" with a non-breaking hyphen). Job boards match plain text, so search terms and skills are kept to plain ASCII
// punctuation.
export function plainPunctuation(text: string): string {
  return text
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201F]/g, '"')
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
}
