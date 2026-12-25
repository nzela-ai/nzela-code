import { highlightTree, tagHighlighter, tags } from '@lezer/highlight'
import { parser } from '@lezer/javascript'

export type Run = { text: string; token?: string }

const JS_GRAMMARS = {
  ts: parser.configure({ dialect: 'ts' }),
  tsx: parser.configure({ dialect: 'ts jsx' }),
  js: parser,
  jsx: parser.configure({ dialect: 'jsx' }),
} as const

export type CodeLanguage =
  | keyof typeof JS_GRAMMARS
  | 'json'
  | 'py'
  | 'go'
  | 'rs'
  | 'sql'
  | 'yaml'
  | 'sh'
  | 'css'
  | 'html'
  | 'md'
  | 'text'

const HIGHLIGHTER = tagHighlighter([
  { tag: [tags.comment, tags.lineComment, tags.blockComment], class: 'comment' },
  {
    tag: [tags.keyword, tags.modifier, tags.controlKeyword, tags.operatorKeyword, tags.self],
    class: 'keyword',
  },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], class: 'string' },
  { tag: [tags.number, tags.bool, tags.null, tags.escape], class: 'number' },
])

const LANGUAGE_KEYWORDS: Partial<Record<CodeLanguage, ReadonlySet<string>>> = {
  py: new Set([
    'async', 'await', 'break', 'class', 'continue', 'def', 'del', 'elif', 'else',
    'except', 'finally', 'for', 'from', 'if', 'import', 'in', 'is', 'lambda',
    'match', 'case', 'nonlocal', 'not', 'or', 'and', 'pass', 'raise', 'return',
    'self', 'try', 'while', 'with', 'yield',
  ]),
  go: new Set([
    'break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else',
    'fallthrough', 'for', 'func', 'go', 'goto', 'if', 'import', 'interface',
    'map', 'package', 'range', 'return', 'select', 'struct', 'switch', 'type',
    'var', 'string', 'int', 'int64', 'uint64', 'bool', 'byte', 'error', 'any',
  ]),
  rs: new Set([
    'as', 'async', 'await', 'break', 'const', 'continue', 'crate', 'dyn', 'else',
    'enum', 'extern', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop', 'match',
    'mod', 'move', 'mut', 'pub', 'ref', 'return', 'self', 'Self', 'static',
    'struct', 'super', 'trait', 'type', 'unsafe', 'use', 'where', 'while',
  ]),
  sql: new Set([
    'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET',
    'DELETE', 'CREATE', 'ALTER', 'DROP', 'TABLE', 'INDEX', 'VIEW', 'TRIGGER',
    'PRIMARY', 'FOREIGN', 'KEY', 'REFERENCES', 'UNIQUE', 'NOT', 'NULL', 'DEFAULT',
    'CHECK', 'ON', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'OUTER', 'GROUP', 'BY',
    'ORDER', 'HAVING', 'LIMIT', 'OFFSET', 'AS', 'AND', 'OR', 'IN', 'EXISTS',
    'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'WITH', 'RETURNING', 'BEGIN', 'COMMIT',
    'INTEGER', 'TEXT', 'BOOLEAN', 'REAL', 'BLOB', 'TIMESTAMP', 'JSONB', 'UUID',
    'IF', 'CASCADE', ' PRAGMA', 'PRAGMA',
  ]),
  sh: new Set([
    'if', 'then', 'else', 'elif', 'fi', 'for', 'in', 'do', 'done', 'case', 'esac',
    'while', 'until', 'function', 'export', 'local', 'readonly', 'return', 'exit',
    'set', 'unset', 'cd', 'echo', 'curl',
  ]),
  css: new Set([
    '@media', '@container', '@keyframes', '@layer', '@import', '@theme', 'var',
    'calc', 'oklch', 'rgb', 'hsl', 'solid', 'none', 'auto', 'flex', 'grid',
  ]),
}

const LITERAL_WORDS = new Set([
  'true', 'false', 'null', 'nil', 'None', 'True', 'False', 'TRUE', 'FALSE', 'NULL',
])

function tokenizeLineGeneric(line: string, lang: CodeLanguage): Run[] {
  if (!line || lang === 'text') return line ? [{ text: line }] : []

  if (lang === 'md') {
    if (/^#{1,6}\s/.test(line)) return [{ text: line, token: 'keyword' }]
    if (/^\s*[-*+>]\s/.test(line)) {
      const m = /^(\s*(?:[-*+>]|\d+\.)\s)(.*)$/.exec(line)
      if (m) return [{ text: m[1]!, token: 'keyword' }, { text: m[2]! }]
    }
  }

  const runs: Run[] = []
  const push = (text: string, token?: string) => {
    if (!text) return
    const prev = runs.at(-1)
    if (prev && prev.token === token) {
      prev.text += text
    } else {
      runs.push({ text, token })
    }
  }

  const keywords = LANGUAGE_KEYWORDS[lang]
  const hashComment = lang === 'py' || lang === 'yaml' || lang === 'sh'
  const slashComment = lang === 'go' || lang === 'rs' || lang === 'css' || lang === 'json'
  const sqlComment = lang === 'sql'

  let i = 0
  if (lang === 'yaml') {
    const keyMatch = /^(\s*[\w.-]+)(\s*:)/.exec(line)
    if (keyMatch) {
      push(keyMatch[1]!, 'keyword')
      push(keyMatch[2]!)
      i = keyMatch[0].length
    }
  }

  while (i < line.length) {
    const ch = line[i]!
    const next = line[i + 1]

    if ((hashComment && ch === '#') || (slashComment && ch === '/' && next === '/') || (sqlComment && ch === '-' && next === '-')) {
      push(line.slice(i), 'comment')
      break
    }

    if (lang === 'html' && ch === '<') {
      const end = line.indexOf('>', i)
      if (end !== -1) {
        push(line.slice(i, end + 1), 'keyword')
        i = end + 1
        continue
      }
    }

    if (ch === '"' || ch === "'" || (ch === '`' && lang !== 'md')) {
      const quote = ch
      let j = i + 1
      while (j < line.length) {
        if (line[j] === '\\') {
          j += 2
          continue
        }
        if (line[j] === quote) {
          j += 1
          break
        }
        j += 1
      }
      const slice = line.slice(i, j)
      if (lang === 'json' && /^\s*:/.test(line.slice(j))) {
        push(slice, 'keyword')
      } else {
        push(slice, 'string')
      }
      i = j
      continue
    }

    if (lang === 'sh' && ch === '$' && /[A-Za-z_{]/.test(next ?? '')) {
      let j = i + 1
      if (line[j] === '{') {
        const close = line.indexOf('}', j)
        j = close === -1 ? line.length : close + 1
      } else {
        while (j < line.length && /\w/.test(line[j]!)) j += 1
      }
      push(line.slice(i, j), 'keyword')
      i = j
      continue
    }

    if (/\d/.test(ch) && (i === 0 || !/[A-Za-z_]/.test(line[i - 1]!))) {
      let j = i + 1
      while (j < line.length && /[\d._xXa-fA-FeE+-]/.test(line[j]!)) j += 1
      push(line.slice(i, j), 'number')
      i = j
      continue
    }

    if (/[A-Za-z_@]/.test(ch)) {
      let j = i + 1
      while (j < line.length && /[\w-]/.test(line[j]!)) j += 1
      const word = line.slice(i, j)
      const lookup = lang === 'sql' ? word.toUpperCase() : word
      if (LITERAL_WORDS.has(word)) {
        push(word, 'number')
      } else if (keywords?.has(lookup)) {
        push(word, 'keyword')
      } else {
        push(word)
      }
      i = j
      continue
    }

    push(ch)
    i += 1
  }

  return runs
}

export function normalizeCodeLanguage(lang?: string): CodeLanguage {
  const lower = (lang ?? '').trim().toLowerCase()
  if (lower === 'tsx') return 'tsx'
  if (lower === 'jsx') return 'jsx'
  if (lower === 'ts' || lower === 'typescript') return 'ts'
  if (lower === 'js' || lower === 'javascript' || lower === 'mjs' || lower === 'cjs') return 'js'
  if (lower === 'json' || lower === 'jsonc' || lower === 'jsonl') return 'json'
  if (lower === 'py' || lower === 'python') return 'py'
  if (lower === 'go' || lower === 'golang') return 'go'
  if (lower === 'rs' || lower === 'rust') return 'rs'
  if (lower === 'sql' || lower === 'sqlite' || lower === 'postgres' || lower === 'postgresql') return 'sql'
  if (lower === 'yaml' || lower === 'yml' || lower === 'toml') return 'yaml'
  if (lower === 'sh' || lower === 'bash' || lower === 'zsh' || lower === 'shell' || lower === 'console') return 'sh'
  if (lower === 'css' || lower === 'scss') return 'css'
  if (lower === 'html' || lower === 'xml' || lower === 'svg') return 'html'
  if (lower === 'md' || lower === 'markdown') return 'md'
  if (lower === 'txt' || lower === 'text' || lower === 'plain') return 'text'
  return 'ts'
}

export function highlightCode(code: string, language: CodeLanguage): Run[][] {
  if (language in JS_GRAMMARS) {
    const grammar = JS_GRAMMARS[language as keyof typeof JS_GRAMMARS]
    const tree = grammar.parse(code)

    const runs: Run[] = []
    let at = 0
    highlightTree(tree, HIGHLIGHTER, (from, to, token) => {
      if (from > at) runs.push({ text: code.slice(at, from) })
      runs.push({ text: code.slice(from, to), token })
      at = to
    })
    if (at < code.length) runs.push({ text: code.slice(at) })

    return lineUp(runs)
  }

  return code.split('\n').map((line) => tokenizeLineGeneric(line, language))
}

function lineUp(runs: ReadonlyArray<Run>): Run[][] {
  const lines: Run[][] = [[]]
  for (const run of runs) {
    const pieces = run.text.split('\n')
    for (const [index, piece] of pieces.entries()) {
      if (index > 0) lines.push([])
      if (piece !== '') lines.at(-1)!.push({ text: piece, token: run.token })
    }
  }
  return lines
}
