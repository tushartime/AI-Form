"use client";

import { useState } from "react";
import type { FillLog, MatchMethod } from "@/lib/types";

interface LogsSectionProps {
  logs: FillLog[];
  onLearn: (entries: { question: string; answer: string }[]) => Promise<void>;
}

const METHOD_STYLES: Record<MatchMethod, { bg: string; text: string; label: string }> = {
  "Exact Match": {
    bg: "bg-success/10",
    text: "text-success",
    label: "Exact Match",
  },
  "Semantic Match": {
    bg: "bg-info/10",
    text: "text-info",
    label: "Semantic Match",
  },
  "Gemini AI": {
    bg: "bg-warning/10",
    text: "text-warning",
    label: "Gemini AI",
  },
  "Not Found": {
    bg: "bg-error/10",
    text: "text-error",
    label: "Not Found",
  },
};

export default function LogsSection({ logs, onLearn }: LogsSectionProps) {
  const filled = logs.filter((l) => l.method !== "Not Found").length;
  const missingLogs = logs.filter((l) => l.method === "Not Found");

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState("");

  const updateAnswer = (question: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [question]: value }));
  };

  const filledAnswers = Object.entries(answers).filter(
    ([, v]) => v.trim().length > 0
  );

  const handleSave = async () => {
    if (filledAnswers.length === 0) return;
    setSaving(true);
    try {
      await onLearn(filledAnswers.map(([question, answer]) => ({ question, answer })));
      setSavedMessage(
        `Learned ${filledAnswers.length} new field(s). They'll auto-fill next time!`
      );
      setAnswers({});
    } catch {
      setSavedMessage("Failed to save. Please try again.");
    } finally {
      setSaving(false);
      setTimeout(() => setSavedMessage(""), 4000);
    }
  };

  return (
    <div className="space-y-6">
      {/* Filled logs */}
      <div className="bg-card border border-card-border rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold">Fill Logs</h3>
          <span className="text-sm text-muted">
            {filled}/{logs.length} fields filled
          </span>
        </div>

        <div className="space-y-2">
          {logs.map((log, i) => {
            const style = METHOD_STYLES[log.method];
            return (
              <div
                key={i}
                className="flex items-start gap-3 bg-background border border-card-border rounded-lg px-4 py-3"
              >
                <span
                  className={`shrink-0 mt-0.5 px-2 py-0.5 rounded text-xs font-medium ${style.bg} ${style.text}`}
                >
                  {style.label}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{log.question}</p>
                  <p className="text-xs text-muted mt-0.5 truncate">
                    {log.answer}
                  </p>
                </div>
                <span className="shrink-0 text-xs text-muted tabular-nums">
                  {Math.round(log.confidence * 100)}%
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Missing data prompts */}
      {missingLogs.length > 0 && (
        <div className="bg-card border border-warning/30 rounded-xl p-6">
          <div className="mb-4">
            <h3 className="text-lg font-semibold flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-warning animate-pulse" />
              Missing Data — Teach Me
            </h3>
            <p className="text-sm text-muted mt-1">
              I couldn&apos;t find answers for these {missingLogs.length} field(s).
              Provide the data below and I&apos;ll save it, fill it into the form, and advance pages (Next/Submit).
            </p>
          </div>

          {savedMessage && (
            <div
              className={`mb-4 px-3 py-2 rounded-lg text-sm border ${
                savedMessage.includes("Failed")
                  ? "bg-error/10 border-error/30 text-error"
                  : "bg-success/10 border-success/30 text-success"
              }`}
            >
              {savedMessage}
            </div>
          )}

          <div className="space-y-3">
            {missingLogs.map((log, i) => (
              <div
                key={i}
                className="bg-background border border-card-border rounded-lg px-4 py-3"
              >
                <label className="block text-sm font-medium mb-1.5">
                  {log.question}
                </label>
                {log.options && log.options.length > 0 && (
                  <p className="text-xs text-muted mb-2">Choose one:</p>
                )}
                {log.options && log.options.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {log.options.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => updateAnswer(log.question, opt)}
                        className={`px-3 py-1.5 rounded-lg text-sm border transition-colors cursor-pointer ${
                          answers[log.question] === opt
                            ? "bg-warning/20 border-warning text-foreground"
                            : "bg-card border-card-border text-muted hover:text-foreground hover:border-warning/50"
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                    <input
                      type="text"
                      value={answers[log.question] && !log.options.includes(answers[log.question]) ? answers[log.question] : ""}
                      onChange={(e) => updateAnswer(log.question, e.target.value)}
                      placeholder="Or type custom..."
                      className="flex-1 min-w-[120px] bg-card border border-card-border rounded-lg px-3 py-1.5 text-sm text-foreground placeholder:text-muted/50 focus:outline-none focus:ring-2 focus:ring-warning/50 focus:border-warning"
                    />
                  </div>
                ) : (
                  <input
                    type="text"
                    value={answers[log.question] || ""}
                    onChange={(e) => updateAnswer(log.question, e.target.value)}
                    placeholder="Type your answer..."
                    className="w-full bg-card border border-card-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted/50 focus:outline-none focus:ring-2 focus:ring-warning/50 focus:border-warning transition-all"
                  />
                )}
              </div>
            ))}
          </div>

          <div className="mt-4 flex items-center gap-3">
            <button
              onClick={handleSave}
              disabled={saving || filledAnswers.length === 0}
              className="bg-warning hover:bg-warning/90 disabled:opacity-40 disabled:cursor-not-allowed text-black px-5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer flex items-center gap-2"
            >
              {saving ? (
                <>
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Saving...
                </>
              ) : (
                `Save, Learn & Fill Form (${filledAnswers.length})`
              )}
            </button>
            <span className="text-xs text-muted">
              Saves to profile, fills form, and advances pages (Next → Submit)
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
