"use client";
import { Component } from "react";
import { AlertTriangle } from "lucide-react";

/** Catches render errors so one broken component doesn't blank the app. */
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error("[ui] render error:", error, info?.componentStack);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        <AlertTriangle className="h-10 w-10 text-amber-500" />
        <div>
          <p className="font-medium">Something went wrong</p>
          <p className="mt-1 text-sm text-zinc-500">An unexpected error occurred. Reloading usually fixes it.</p>
        </div>
        <button onClick={() => location.reload()} className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600">
          Reload
        </button>
      </div>
    );
  }
}
