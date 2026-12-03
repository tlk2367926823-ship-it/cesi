import { readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const xmlPath = resolve(__dirname, '..', 'dist', 'build', 'mp-xhs', 'pages', 'index', 'index.xhsml')
const jsPath = resolve(__dirname, '..', 'dist', 'build', 'mp-xhs', 'pages', 'index', 'index.js')

const js = readFileSync(jsPath, 'utf-8')
const xml = readFileSync(xmlPath, 'utf-8')

if (!js.includes('xhs.createPage(')) {
  throw new Error('[fix-mp-xhs] Missing xhs.createPage entry point')
}

if (!xml.includes('<post-note-button')) {
  throw new Error('[fix-mp-xhs] Missing official post-note-button component')
}

console.log('[fix-mp-xhs] Verified generated Mini Program output')
