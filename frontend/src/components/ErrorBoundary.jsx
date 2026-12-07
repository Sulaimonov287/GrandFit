import { Component } from 'react'

/** Catches render errors so the user sees a message instead of a blank page. */
export class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('UI error:', error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
        <p className="text-5xl">⚠️</p>
        <h1 className="mt-4 text-xl font-semibold text-slate-900">Что-то пошло не так</h1>
        <p className="mt-2 max-w-md font-mono text-sm text-slate-500">{String(this.state.error?.message || this.state.error)}</p>
        <button
          onClick={() => {
            this.setState({ error: null })
            window.location.reload()
          }}
          className="mt-6 cursor-pointer rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-700"
        >
          Перезагрузить страницу
        </button>
      </div>
    )
  }
}
