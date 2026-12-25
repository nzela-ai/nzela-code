import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from '@codemirror/autocomplete'
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from '@codemirror/commands'
import { css } from '@codemirror/lang-css'
import { go } from '@codemirror/lang-go'
import { html } from '@codemirror/lang-html'
import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import { markdown } from '@codemirror/lang-markdown'
import { python } from '@codemirror/lang-python'
import { rust } from '@codemirror/lang-rust'
import { yaml } from '@codemirror/lang-yaml'
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  HighlightStyle,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language'
import {
  highlightSelectionMatches,
  openSearchPanel,
  search,
  searchKeymap,
} from '@codemirror/search'
import { Compartment, EditorState, type Extension } from '@codemirror/state'
import {
  crosshairCursor,
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
} from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { MessageSquarePlus, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import type { TideCodeEditorSlotProps } from '@/components/tidert'
import { Button } from '@/components/ui/button'
import { dispatchInsertIntoChat } from '@/components/ui/code-block'
import type { CodeLanguage } from '@/lib/highlight-code'

function extensionForLanguage(language: CodeLanguage): Extension {
  switch (language) {
    case 'ts':
      return javascript({ typescript: true, jsx: false })
    case 'tsx':
      return javascript({ typescript: true, jsx: true })
    case 'js':
      return javascript({ typescript: false, jsx: false })
    case 'jsx':
      return javascript({ typescript: false, jsx: true })
    case 'json':
      return json()
    case 'py':
      return python()
    case 'rs':
      return rust()
    case 'go':
      return go()
    case 'css':
      return css()
    case 'html':
      return html()
    case 'md':
      return markdown()
    case 'yaml':
      return yaml()
    default:
      return []
  }
}

const STUDIO_HIGHLIGHT_STYLE = HighlightStyle.define([
  {
    tag: [
      tags.keyword,
      tags.controlKeyword,
      tags.operatorKeyword,
      tags.moduleKeyword,
      tags.definitionKeyword,
      tags.modifier,
      tags.self,
    ],
    color: 'var(--info)',
    fontWeight: '500',
  },
  {
    tag: [tags.string, tags.special(tags.string), tags.regexp],
    color: 'var(--success)',
  },
  {
    tag: [
      tags.number,
      tags.bool,
      tags.null,
      tags.atom,
      tags.escape,
      tags.typeName,
      tags.className,
    ],
    color: 'var(--warning)',
  },
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment, tags.meta],
    color: 'var(--muted-foreground)',
    fontStyle: 'italic',
  },
  {
    tag: [tags.heading],
    color: 'var(--info)',
    fontWeight: '600',
  },
  {
    tag: [tags.propertyName, tags.attributeName],
    color: 'var(--foreground)',
  },
])

const STUDIO_EDITOR_THEME = EditorView.theme({
  '&': {
    height: '100%',
    backgroundColor: 'var(--card)',
    color: 'var(--foreground)',
    fontSize: '0.8125rem',
    fontFamily: 'var(--font-mono)',
  },
  '&.cm-focused': {
    outline: 'none',
  },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: 'var(--font-mono)',
    lineHeight: '1.55',
  },
  '.cm-content': {
    padding: '8px 0',
    caretColor: 'var(--foreground)',
  },
  '.cm-line': {
    padding: '0 12px',
  },
  '.cm-gutters': {
    backgroundColor: 'color-mix(in oklab, var(--muted) 40%, transparent)',
    color: 'color-mix(in oklab, var(--muted-foreground) 72%, transparent)',
    borderRight: '1px solid color-mix(in oklab, var(--border) 65%, transparent)',
    userSelect: 'none',
  },
  '.cm-lineNumbers .cm-gutterElement': {
    padding: '0 8px 0 10px',
    minWidth: '2.5rem',
  },
  '.cm-activeLine': {
    backgroundColor: 'color-mix(in oklab, var(--foreground) 4%, transparent)',
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'color-mix(in oklab, var(--foreground) 6%, transparent)',
    color: 'var(--foreground)',
  },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': {
    backgroundColor: 'color-mix(in oklab, var(--info) 22%, transparent) !important',
  },
  '.cm-cursor, .cm-dropCursor': {
    borderLeftColor: 'var(--foreground)',
  },
  '.cm-matchingBracket': {
    backgroundColor: 'color-mix(in oklab, var(--info) 20%, transparent)',
    outline: '1px solid color-mix(in oklab, var(--info) 45%, transparent)',
  },
  '.cm-panels': {
    backgroundColor: 'var(--popover)',
    color: 'var(--popover-foreground)',
    borderColor: 'var(--border)',
  },
  '.cm-search': {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '6px',
    padding: '6px 10px',
    fontSize: '12px',
    fontFamily: 'var(--font-sans)',
  },
  '.cm-textfield': {
    backgroundColor: 'var(--background)',
    color: 'var(--foreground)',
    border: '1px solid var(--border)',
    borderRadius: '6px',
    padding: '2px 8px',
    fontSize: '12px',
  },
  '.cm-button': {
    backgroundImage: 'none',
    backgroundColor: 'var(--secondary)',
    color: 'var(--secondary-foreground)',
    border: '1px solid var(--border)',
    borderRadius: '6px',
    padding: '2px 8px',
    fontSize: '11px',
    cursor: 'pointer',
  },
  '.cm-tooltip': {
    backgroundColor: 'var(--popover)',
    color: 'var(--popover-foreground)',
    border: '1px solid var(--border)',
    borderRadius: '8px',
    overflow: 'hidden',
  },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
    backgroundColor: 'var(--secondary)',
    color: 'var(--foreground)',
  },
})

export function StudioCodeEditor({
  path,
  language,
  value,
  onChange,
  onSave,
  focusLine,
  locale,
}: TideCodeEditorSlotProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const viewRef = useRef<EditorView | null>(null)
  const langCompartmentRef = useRef(new Compartment())
  const onChangeRef = useRef(onChange)
  const onSaveRef = useRef(onSave)
  const pathRef = useRef(path)
  const applyingExternalRef = useRef(false)

  const [cursorPos, setCursorPos] = useState<{
    line: number
    col: number
    selStartLine: number
    selEndLine: number
  }>({ line: 1, col: 1, selStartLine: 1, selEndLine: 1 })

  useEffect(() => {
    onChangeRef.current = onChange
    onSaveRef.current = onSave
    pathRef.current = path
  }, [onChange, onSave, path])

  const sendCurrentSelectionToChat = () => {
    const view = viewRef.current
    if (!view) return
    const sel = view.state.selection.main
    const startLine = view.state.doc.lineAt(sel.from).number
    const endLine = view.state.doc.lineAt(
      sel.to > sel.from && view.state.doc.sliceString(sel.to - 1, sel.to) === '\n'
        ? sel.to - 1
        : sel.to,
    ).number
    const range =
      endLine > startLine
        ? `L${String(startLine)}-L${String(endLine)}`
        : `L${String(startLine)}`
    dispatchInsertIntoChat(`@${pathRef.current}:${range} `)
  }

  useEffect(() => {
    const container = hostRef.current
    if (!container) return

    const langCompartment = langCompartmentRef.current

    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        history(),
        foldGutter(),
        drawSelection(),
        dropCursor(),
        EditorState.allowMultipleSelections.of(true),
        indentOnInput(),
        syntaxHighlighting(STUDIO_HIGHLIGHT_STYLE),
        bracketMatching(),
        closeBrackets(),
        autocompletion(),
        rectangularSelection(),
        crosshairCursor(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        search({ top: true }),
        STUDIO_EDITOR_THEME,
        langCompartment.of(extensionForLanguage(language)),
        keymap.of([
          {
            key: 'Mod-s',
            run: () => {
              onSaveRef.current()
              return true
            },
          },
          {
            key: 'Mod-l',
            run: (view) => {
              const sel = view.state.selection.main
              const startLine = view.state.doc.lineAt(sel.from).number
              const endLine = view.state.doc.lineAt(
                sel.to > sel.from &&
                  view.state.doc.sliceString(sel.to - 1, sel.to) === '\n'
                  ? sel.to - 1
                  : sel.to,
              ).number
              const range =
                endLine > startLine
                  ? `L${String(startLine)}-L${String(endLine)}`
                  : `L${String(startLine)}`
              dispatchInsertIntoChat(`@${pathRef.current}:${range} `)
              return true
            },
          },
          indentWithTab,
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...completionKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !applyingExternalRef.current) {
            onChangeRef.current(update.state.doc.toString())
          }
          if (update.selectionSet || update.docChanged) {
            const sel = update.state.selection.main
            const headLine = update.state.doc.lineAt(sel.head)
            const startLine = update.state.doc.lineAt(sel.from).number
            const endLine = update.state.doc.lineAt(
              sel.to > sel.from &&
                update.state.doc.sliceString(sel.to - 1, sel.to) === '\n'
                ? sel.to - 1
                : sel.to,
            ).number
            setCursorPos({
              line: headLine.number,
              col: sel.head - headLine.from + 1,
              selStartLine: startLine,
              selEndLine: endLine,
            })
          }
        }),
      ],
    })

    const view = new EditorView({
      state,
      parent: container,
    })
    viewRef.current = view

    return () => {
      viewRef.current = null
      view.destroy()
    }
    // Mount once; value and language updates are dispatched incrementally below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    view.dispatch({
      effects: langCompartmentRef.current.reconfigure(extensionForLanguage(language)),
    })
  }, [language])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const currentDoc = view.state.doc.toString()
    if (currentDoc === value) return
    applyingExternalRef.current = true
    try {
      const clampedHead = Math.min(view.state.selection.main.head, value.length)
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: value },
        selection: { anchor: clampedHead },
      })
    } finally {
      applyingExternalRef.current = false
    }
  }, [value])

  useEffect(() => {
    const view = viewRef.current
    if (!view || !focusLine || focusLine < 1) return
    const targetLine = Math.min(focusLine, view.state.doc.lines)
    const lineInfo = view.state.doc.line(targetLine)
    view.dispatch({
      selection: { anchor: lineInfo.from },
      effects: EditorView.scrollIntoView(lineInfo.from, { y: 'center' }),
    })
  }, [focusLine, path])

  const isFr = locale?.startsWith('fr') ?? false
  const selectionLabel =
    cursorPos.selEndLine > cursorPos.selStartLine
      ? `L${String(cursorPos.selStartLine)}-L${String(cursorPos.selEndLine)}`
      : `L${String(cursorPos.selStartLine)}`

  return (
    <div
      data-slot="studio-codemirror-editor"
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border/75 bg-card"
    >
      <div ref={hostRef} className="min-h-0 flex-1 overflow-hidden" />
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border/65 bg-muted/25 px-2.5 py-1 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-2.5 font-mono tabular-nums">
          <span>
            {`Ln ${String(cursorPos.line)}, Col ${String(cursorPos.col)}`}
          </span>
          <span className="uppercase opacity-75">{language}</span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              if (viewRef.current) openSearchPanel(viewRef.current)
            }}
            title={isFr ? 'Rechercher / remplacer (Ctrl+F)' : 'Find / replace (Ctrl+F)'}
          >
            <Search aria-hidden />
            <span>{isFr ? 'Chercher' : 'Find'}</span>
          </Button>
          <Button
            variant="ghost"
            size="xs"
            onClick={sendCurrentSelectionToChat}
            title={
              isFr
                ? 'Référencer la sélection dans le chat (Ctrl+L)'
                : 'Reference selection in chat (Ctrl+L)'
            }
          >
            <MessageSquarePlus aria-hidden />
            <span>{`@${selectionLabel}`}</span>
          </Button>
        </div>
      </div>
    </div>
  )
}

export default StudioCodeEditor
