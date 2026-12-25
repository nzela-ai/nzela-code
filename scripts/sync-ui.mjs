import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const appRoot = path.resolve(__dirname, '..')
const uiRepo =
  process.env.TIDERT_UI_REPO ||
  path.resolve(appRoot, '..', 'tidert-ui')
const srcRoot = path.join(appRoot, 'src')

if (!fs.existsSync(uiRepo)) {
  console.error(`tidert/ui repo not found at ${uiRepo}`)
  process.exit(1)
}

const seedEntries = [
  'components/tidert/index.ts',
  'lib/tidert/index.ts',
  'components/ui/separator.tsx',
  'components/ui/label.tsx',
  'components/ui/password-input.tsx',
  'components/ui/dropdown-menu.tsx',
  'components/ui/popover.tsx',
  'components/ui/resizable.tsx',
  'components/ui/sheet.tsx',
  'components/ui/sliding-tabs.tsx',
  'components/ui/tooltip.tsx',
  'components/ui/badge.tsx',
  'components/ui/button.tsx',
  'components/ui/input.tsx',
  'components/ui/kbd.tsx',
]

function resolveLocalImport(fromDir, spec) {
  let candidate = null
  if (spec.startsWith('@/')) {
    candidate = path.join(uiRepo, spec.slice(2))
  } else if (spec.startsWith('.')) {
    candidate = path.resolve(fromDir, spec)
  } else {
    return null
  }
  for (const suffix of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
    const full = candidate + suffix
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return full
    }
  }
  return null
}

const visited = new Set()
const queue = seedEntries.map((rel) => path.join(uiRepo, rel))
const importRe = /(?:from|import)\s+['"]([^'"]+)['"]/g

while (queue.length > 0) {
  const file = queue.shift()
  if (!file || visited.has(file) || !fs.existsSync(file)) continue
  visited.add(file)
  const content = fs.readFileSync(file, 'utf8')
  for (const match of content.matchAll(importRe)) {
    const resolved = resolveLocalImport(path.dirname(file), match[1])
    if (resolved && !visited.has(resolved)) {
      queue.push(resolved)
    }
  }
}

for (const absFile of visited) {
  const rel = path.relative(uiRepo, absFile)
  const target = path.join(srcRoot, rel)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.copyFileSync(absFile, target)
}

const cssSource = path.join(uiRepo, 'app/globals.css')
const cssTarget = path.join(srcRoot, 'globals.css')
fs.mkdirSync(path.dirname(cssTarget), { recursive: true })
fs.copyFileSync(cssSource, cssTarget)

console.log(
  `Synced ${visited.size} standalone tidert/ui modules + globals.css into src/`,
)
