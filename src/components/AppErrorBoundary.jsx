import { Component } from 'react'

export class AppErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('BusBuddy render failed', error, info)
  }

  render() {
    if (this.state.error) {
      return (
        <main className="fatal-screen">
          <section>
            <strong>BusBuddy could not start</strong>
            <span>Please reload the app. If this keeps happening, contact BusBuddy support.</span>
            <button type="button" onClick={() => window.location.reload()}>
              Reload app
            </button>
          </section>
        </main>
      )
    }

    return this.props.children
  }
}
