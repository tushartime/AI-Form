"use client";

import { useState, useEffect } from "react";
import type { Profile } from "@/lib/types";

interface ProfileTabProps {
  profile: Profile;
  onSave: (profile: Profile) => void;
}

export default function ProfileTab({ profile, onSave }: ProfileTabProps) {
  const [form, setForm] = useState<Profile>(profile);
  const [hasResume, setHasResume] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState("");

  useEffect(() => {
    fetch("/api/upload-resume")
      .then((r) => r.json())
      .then((d) => setHasResume(d.hasResume))
      .catch(() => {});
  }, []);

  const updatePersonal = (key: string, value: string) => {
    setForm((prev) => ({
      ...prev,
      personal: { ...prev.personal, [key]: value },
    }));
  };

  const updateKnowledge = (key: string, value: string | string[]) => {
    setForm((prev) => ({
      ...prev,
      knowledge_base: { ...prev.knowledge_base, [key]: value },
    }));
  };

  const removeFromKnowledgeBase = (key: string) => {
    setForm((prev) => {
      const { [key]: _, ...rest } = prev.knowledge_base;
      return { ...prev, knowledge_base: rest as Profile["knowledge_base"] };
    });
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-semibold mb-1">Your Profile</h2>
        <p className="text-muted text-sm">
          This data is used to auto-fill Google Forms. Keep it up to date.
        </p>
      </div>

      <section className="bg-card border border-card-border rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-muted">
          Personal Information
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Object.entries(form.personal).map(([key, value]) => (
            <div key={key}>
              <label className="block text-sm font-medium text-muted mb-1.5 capitalize">
                {key.replace(/_/g, " ")}
              </label>
              <input
                type={key === "email" ? "email" : "text"}
                value={value}
                onChange={(e) => updatePersonal(key, e.target.value)}
                className="w-full bg-background border border-card-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted/50 focus:outline-none focus:ring-2 focus:ring-accent/50 focus:border-accent transition-all"
              />
            </div>
          ))}
        </div>
      </section>

      <section className="bg-card border border-card-border rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-muted">
          Resume PDF
        </h3>
        <p className="text-sm text-muted">
          Upload your resume. It will be auto-attached when forms ask for CV/resume.
        </p>
        <div className="flex items-center gap-4">
          <label className="cursor-pointer">
            <input
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setUploading(true);
                setUploadMsg("");
                try {
                  const fd = new FormData();
                  fd.append("resume", file);
                  const res = await fetch("/api/upload-resume", { method: "POST", body: fd });
                  const data = await res.json();
                  if (res.ok) {
                    setHasResume(true);
                    setUploadMsg("Resume uploaded!");
                    setTimeout(() => setUploadMsg(""), 3000);
                  } else {
                    setUploadMsg(data.error || "Upload failed");
                  }
                } catch {
                  setUploadMsg("Upload failed");
                } finally {
                  setUploading(false);
                  e.target.value = "";
                }
              }}
            />
            <span className="inline-block bg-accent hover:bg-accent-hover text-white px-4 py-2 rounded-lg text-sm font-medium cursor-pointer">
              {uploading ? "Uploading..." : "Choose PDF"}
            </span>
          </label>
          <span className="text-sm text-muted">
            {hasResume ? "✓ resume.pdf saved" : "No resume uploaded"}
          </span>
          {uploadMsg && (
            <span className={`text-sm ${uploadMsg.includes("failed") ? "text-error" : "text-success"}`}>
              {uploadMsg}
            </span>
          )}
        </div>
      </section>

      <section className="bg-card border border-card-border rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-muted">
          Knowledge Base
        </h3>
        <div className="space-y-4">
          {Object.entries(form.knowledge_base).map(([key, value]) => (
            <div key={key} className="flex gap-2 items-start group">
              <div className="flex-1 min-w-0">
                <label className="block text-sm font-medium text-muted mb-1.5 capitalize">
                  {key.replace(/_/g, " ")}
                </label>
                {Array.isArray(value) ? (
                  <input
                    type="text"
                    value={value.join(", ")}
                    onChange={(e) =>
                      updateKnowledge(
                        key,
                        e.target.value.split(",").map((s) => s.trim())
                      )
                    }
                    placeholder="Comma-separated values"
                    className="w-full bg-background border border-card-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted/50 focus:outline-none focus:ring-2 focus:ring-accent/50 focus:border-accent transition-all"
                  />
                ) : (
                  <textarea
                    value={value}
                    onChange={(e) => updateKnowledge(key, e.target.value)}
                    rows={3}
                    className="w-full bg-background border border-card-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted/50 focus:outline-none focus:ring-2 focus:ring-accent/50 focus:border-accent transition-all resize-y"
                  />
                )}
              </div>
              <button
                type="button"
                onClick={() => removeFromKnowledgeBase(key)}
                title="Remove from knowledge base"
                className="mt-6 shrink-0 p-2 rounded-lg text-muted hover:text-error hover:bg-error/10 transition-colors cursor-pointer"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 6h18" /><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" /><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                  <line x1="10" y1="11" x2="10" y2="17" /><line x1="14" y1="11" x2="14" y2="17" />
                </svg>
              </button>
            </div>
          ))}
        </div>
      </section>

      <button
        onClick={() => onSave(form)}
        className="bg-accent hover:bg-accent-hover text-white px-6 py-2.5 rounded-lg text-sm font-medium transition-colors shadow-sm cursor-pointer"
      >
        Save Profile
      </button>
    </div>
  );
}
