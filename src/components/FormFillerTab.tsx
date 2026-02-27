"use client";

import { useState } from "react";

interface FormFillerTabProps {
  onFill: (url: string) => void;
  loading: boolean;
}

export default function FormFillerTab({ onFill, loading }: FormFillerTabProps) {
  const [url, setUrl] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (url.trim()) {
      onFill(url.trim());
    }
  };

  return (
    <div className="bg-card border border-card-border rounded-xl p-6">
      <h2 className="text-xl font-semibold mb-1">Magic Form Filler</h2>
      <p className="text-muted text-sm mb-6">
        Paste a Google Form URL and let AI fill it for you. The browser stays
        open so you can review before submitting.
      </p>

      <form onSubmit={handleSubmit} className="flex gap-3">
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://forms.gle/... or docs.google.com/forms/d/e/..."
          disabled={loading}
          className="flex-1 bg-background border border-card-border rounded-lg px-4 py-2.5 text-sm text-foreground placeholder:text-muted/50 focus:outline-none focus:ring-2 focus:ring-accent/50 focus:border-accent transition-all disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={loading || !url.trim()}
          className="bg-accent hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed text-white px-6 py-2.5 rounded-lg text-sm font-medium transition-colors shadow-sm flex items-center gap-2 cursor-pointer"
        >
          {loading ? (
            <>
              <svg
                className="animate-spin h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                />
              </svg>
              Filling...
            </>
          ) : (
            "Magic Fill"
          )}
        </button>
      </form>
    </div>
  );
}
