import React from "react";
import { createRoot } from "react-dom/client";

// Self-hosted fonts (bundled, no network request) — same families the app uses.
import "@fontsource/russo-one/latin-400.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/jetbrains-mono/latin-600.css";

import App from "./GZCLPTracker.jsx";

// Catches render-time errors so a thrown component shows a readable message
// in-app instead of unmounting to a blank screen.
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { err: null };
  }
  static getDerivedStateFromError(err) {
    return { err };
  }
  render() {
    if (this.state.err) {
      const e = this.state.err;
      return (
        <div style={{ padding: 24, color: "#fff", background: "#07070e", minHeight: "100vh", font: "14px/1.6 system-ui, -apple-system, sans-serif" }}>
          <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 8 }}>GZCLP no pudo iniciarse</div>
          <div style={{ opacity: 0.7, marginBottom: 12 }}>Copia este mensaje para diagnosticar el problema:</div>
          <pre style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", font: "12px/1.5 ui-monospace, Menlo, monospace", background: "#11111c", padding: 12, borderRadius: 8, margin: 0 }}>
            {String((e && (e.stack || e.message)) || e)}
          </pre>
        </div>
      );
    }
    return this.props.children;
  }
}

function mount() {
  const el = document.getElementById("root");
  if (!el) return;
  createRoot(el).render(
    <React.StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </React.StrictMode>
  );
}

// Run after the DOM exists. As a classic (non-module) script the bundle can run
// before <body> is parsed, so wait for the document to be ready before mounting.
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", mount);
} else {
  mount();
}
