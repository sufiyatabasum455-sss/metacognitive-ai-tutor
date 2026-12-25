/* Reads text from the learner's own files, in the browser.
   - PDF: text layer first (pdf.js). If the PDF is a scan, each page is rendered and read with OCR.
   - Images: OCR with tesseract.js.
   - DOCX / PPTX: the XML part of the zip is unzipped and its text is kept.
   - TXT / MD / CSV / JSON / HTML: read as text.
*/
import * as pdfjs from 'pdfjs-dist/build/pdf.mjs'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { createWorker } from 'tesseract.js'

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

const TEXT_FILES = ['txt', 'md', 'csv', 'json', 'html', 'htm', 'rtf', 'log', 'text']
const IMAGE_FILES = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tif', 'tiff']
const ZIP_FILES = ['docx', 'pptx']

export const extOf = (name) => String(name).split('.').pop().toLowerCase()

/* One OCR engine is reused for every image, so a second file starts faster. */
let ocrWorker = null
let ocrLoading = null

async function engine(onProgress) {
  if (ocrWorker) return ocrWorker
  if (!ocrLoading) {
    ocrLoading = createWorker('eng', 1, {
      logger: (m) => {
        if (m.status === 'recognizing text') onProgress(Math.round(m.progress * 100))
      },
    }).then((w) => {
      ocrWorker = w
      return w
    })
  }
  return ocrLoading
}

export async function ocrImage(source, onProgress = () => {}) {
  const worker = await engine(onProgress)
  const { data } = await worker.recognize(source)
  return String(data?.text || '').replace(/[ \t]+\n/g, '\n').trim()
}

const cleanPdf = (pages) =>
  pages
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n')

async function extractPdf(file, onProgress) {
  const data = new Uint8Array(await file.arrayBuffer())
  const task = pdfjs.getDocument({
    data,
    isEvalSupported: false,
    /* Base-14 fonts live in /pdfjs/standard_fonts, so text maps without the network. */
    standardFontDataUrl: '/pdfjs/standard_fonts/',
  })
  const doc = await task.promise
  const pages = []
  let ocrPages = 0
  for (let n = 1; n <= doc.numPages; n += 1) {
    onProgress(Math.round(((n - 1) / doc.numPages) * 100))
    const page = await doc.getPage(n)
    const content = await page.getTextContent()
    const layer = content.items
      .map((i) => ('str' in i ? i.str : ' '))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (layer.replace(/[^A-Za-z0-9]/g, '').length >= 40) {
      pages.push(layer)
      continue
    }
    /* No text layer: this page is an image. Render it and read it with OCR. */
    try {
      const viewport = page.getViewport({ scale: 2 })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const canvasContext = canvas.getContext('2d')
      await page.render({ canvasContext, viewport }).promise
      const text = await ocrImage(canvas, (p) => onProgress(Math.round(((n - 1 + p / 100) / doc.numPages) * 100)))
      if (text) {
        pages.push(text)
        ocrPages += 1
      }
    } catch {
      /* a page that cannot be read is skipped, the rest still loads */
    }
    page.cleanup?.()
  }
  const pageCount = doc.numPages
  await task.destroy()
  return { text: cleanPdf(pages), pages: pageCount, ocrPages }
}

async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/* Minimal zip reader: enough for the XML inside a DOCX or PPTX file. */
async function readZipEntries(file, wanted) {
  const buffer = await file.arrayBuffer()
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  const findEocd = () => {
    for (let i = bytes.length - 22; i >= 0 && i > bytes.length - 70000; i -= 1) {
      if (view.getUint32(i, true) === 0x06054b50) return i
    }
    return -1
  }
  const eocd = findEocd()
  if (eocd < 0) return {}
  const count = view.getUint16(eocd + 10, true)
  let at = view.getUint32(eocd + 16, true)
  const out = {}
  for (let i = 0; i < count; i += 1) {
    if (view.getUint32(at, true) !== 0x02014b50) break
    const method = view.getUint16(at + 10, true)
    const compressed = view.getUint32(at + 20, true)
    const nameLen = view.getUint16(at + 28, true)
    const extraLen = view.getUint16(at + 30, true)
    const commentLen = view.getUint16(at + 32, true)
    const localAt = view.getUint32(at + 42, true)
    const name = new TextDecoder().decode(bytes.slice(at + 46, at + 46 + nameLen))
    if (wanted(name)) {
      const localNameLen = view.getUint16(localAt + 26, true)
      const localExtra = view.getUint16(localAt + 28, true)
      const start = localAt + 30 + localNameLen + localExtra
      const raw = bytes.slice(start, start + compressed)
      try {
        const data = method === 0 ? raw : await inflateRaw(raw)
        out[name] = new TextDecoder().decode(data)
      } catch {
        out[name] = ''
      }
    }
    at += 46 + nameLen + extraLen + commentLen
  }
  return out
}

const xmlText = (xml) =>
  xml
    .replace(/<w:p[ >]/g, '\n<w:p ')
    .replace(/<\/a:p>/g, '</a:p>\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim()

async function extractZipOffice(file, ext, onProgress) {
  const wanted = (name) =>
    ext === 'docx'
      ? name === 'word/document.xml'
      : /^ppt\/slides\/slide\d+\.xml$/.test(name)
  const entries = await readZipEntries(file, wanted)
  const keys = Object.keys(entries).sort((a, b) => {
    const na = Number(a.match(/(\d+)/)?.[1] || 0)
    const nb = Number(b.match(/(\d+)/)?.[1] || 0)
    return na - nb
  })
  const text = keys.map((k) => xmlText(entries[k])).filter(Boolean).join('\n\n')
  onProgress(100)
  return { text, pages: Math.max(1, keys.length), ocrPages: 0 }
}

async function readPlain(file, onProgress) {
  const text = await file.text()
  onProgress(100)
  return { text: text.slice(0, 200000), pages: 1, ocrPages: 0 }
}

/**
 * Returns { text, pages, ocrPages, method }.
 * `method` tells the UI how the text was found: 'text' | 'ocr' | 'office' | 'plain'.
 */
export async function extractText(file, onProgress = () => {}) {
  const ext = extOf(file.name)
  if (ext === 'pdf') {
    const out = await extractPdf(file, onProgress)
    return { ...out, method: out.ocrPages ? 'ocr' : 'text' }
  }
  if (IMAGE_FILES.includes(ext)) {
    const text = await ocrImage(file, onProgress)
    return { text, pages: 1, ocrPages: 1, method: 'ocr' }
  }
  if (ZIP_FILES.includes(ext)) {
    const out = await extractZipOffice(file, ext, onProgress)
    return { ...out, method: 'office' }
  }
  if (TEXT_FILES.includes(ext)) {
    const out = await readPlain(file, onProgress)
    return { ...out, method: 'plain' }
  }
  return { text: '', pages: 0, ocrPages: 0, method: 'unsupported' }
}

export const readable = (name) => {
  const ext = extOf(name)
  return ext === 'pdf' || IMAGE_FILES.includes(ext) || ZIP_FILES.includes(ext) || TEXT_FILES.includes(ext)
}
