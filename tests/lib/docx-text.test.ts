import fs from 'fs'
import path from 'path'
import { deflateRawSync } from 'zlib'
import { extractDocxText, documentXmlToText, isDocx, isPdf, plainPunctuation, readZipEntry, DocxError } from '@/lib/docx-text'

const fixture = (name: string) => fs.readFileSync(path.join(__dirname, '..', 'fixtures', name))

describe('extractDocxText', () => {
  test.each(['sample-cv.docx', 'sample-cv-stored.docx'])('reads paragraphs, tabs, breaks and table cells from %s', (name) => {
    const text = extractDocxText(fixture(name))
    expect(text).toBe([
      'Jane Sample',
      'Full\u2011stack developer & tester',
      'Skills:\tReact, C#',
      'Second line',
      'Cell one',
      'Cell two',
      'EDUCATION',
      'Diploma in IT <2023>',
    ].join('\n'))
  })

  test('rejects a file that is not a zip', () => {
    expect(() => extractDocxText(Buffer.from('%PDF-1.4 not a docx'))).toThrow(DocxError)
  })

  test('rejects a zip with no Word body', () => {
    const zip = fixture('sample-cv.docx')
    expect(readZipEntry(zip, 'word/missing.xml')).toBeNull()
  })

  test('refuses an entry larger than the limit', () => {
    expect(() => readZipEntry(fixture('sample-cv.docx'), 'word/document.xml', 10)).toThrow(DocxError)
  })

  test('caps inflated output even when the size in the header is wrong', () => {
    // A deflated body that claims to be small but expands past the limit
    const big = deflateRawSync(Buffer.alloc(200_000, 'a'))
    const name = Buffer.from('word/document.xml')
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(8, 8)
    local.writeUInt32LE(big.length, 18)
    local.writeUInt32LE(5, 22)
    local.writeUInt16LE(name.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(8, 10)
    central.writeUInt32LE(big.length, 20)
    central.writeUInt32LE(5, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(0, 42)
    const centralOffset = local.length + name.length + big.length
    const eocd = Buffer.alloc(22)
    eocd.writeUInt32LE(0x06054b50, 0)
    eocd.writeUInt16LE(1, 8)
    eocd.writeUInt16LE(1, 10)
    eocd.writeUInt32LE(central.length + name.length, 12)
    eocd.writeUInt32LE(centralOffset, 16)
    const zip = Buffer.concat([local, name, big, central, name, eocd])
    expect(() => readZipEntry(zip, 'word/document.xml', 1000)).toThrow()
  })
})

describe('documentXmlToText', () => {
  test('decodes numeric entities and ignores invalid ones', () => {
    expect(documentXmlToText('<w:p><w:t>A&#x2011;B &#99999999; &#65;</w:t></w:p>')).toBe('A\u2011B  A')
  })
})

describe('file type checks', () => {
  test('recognises Word and PDF by name or type', () => {
    expect(isDocx('cv.DOCX', '')).toBe(true)
    expect(isDocx('cv', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe(true)
    expect(isDocx('cv.doc', 'application/msword')).toBe(false)
    expect(isPdf('cv.pdf', '')).toBe(true)
    expect(isPdf('cv', 'application/pdf')).toBe(true)
  })
})

describe('plainPunctuation', () => {
  test('turns typographic hyphens, quotes and spaces into plain ones', () => {
    expect(plainPunctuation('full\u2011stack \u2013 \u201Clead\u201D dev\u2019s\u00A0role')).toBe('full-stack - "lead" dev\'s role')
  })
})
