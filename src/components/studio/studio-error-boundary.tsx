import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'

import { Button } from '@/components/ui/button'

interface StudioErrorBoundaryProps {
  children: ReactNode
  resetKey?: string | number | null
  locale?: string
  title?: string
}

interface StudioErrorBoundaryState {
  error: Error | null
}

/**
 * Isolates rendering faults inside Studio side panels (Plan, Trace, Diff, Files, CodeMirror)
 * and the PTY Terminal drawer so an unexpected exception never takes down the main coding thread.
 */
export class StudioErrorBoundary extends Component<
  StudioErrorBoundaryProps,
  StudioErrorBoundaryState
> {
  state: StudioErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): StudioErrorBoundaryState {
    return { error }
  }

  componentDidUpdate(prevProps: StudioErrorBoundaryProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null })
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Nzela Code]', error, info.componentStack)
  }

  private handleReset = () => {
    this.setState({ error: null })
  }

  render() {
    if (!this.state.error) {
      return this.props.children
    }

    const isFr = this.props.locale?.startsWith('fr') ?? false
    const heading =
      this.props.title ??
      (isFr ? 'Ce panneau a rencontré une erreur' : 'This panel encountered an error')

    return (
      <div
        data-slot="studio-error-boundary"
        role="alert"
        className="flex h-full min-h-32 w-full flex-col items-center justify-center gap-2.5 rounded-xl border border-border/80 bg-card/80 p-4 text-center"
      >
        <div className="flex size-8 items-center justify-center rounded-lg bg-warning/12 text-warning">
          <AlertTriangle className="size-4" aria-hidden />
        </div>
        <div className="flex max-w-xs flex-col gap-1">
          <p className="text-xs font-medium text-foreground">{heading}</p>
          <p className="line-clamp-2 font-mono text-[11px] text-muted-foreground">
            {this.state.error.message || 'Render error'}
          </p>
        </div>
        <Button variant="outline" size="xs" onClick={this.handleReset}>
          <RotateCcw aria-hidden />
          <span>{isFr ? 'Réinitialiser le panneau' : 'Reset panel'}</span>
        </Button>
      </div>
    )
  }
}
