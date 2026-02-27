"use client";

import { useState, useEffect, useCallback } from "react";
import type { Profile, FillLog } from "@/lib/types";
import ProfileTab from "@/components/ProfileTab";
import FormFillerTab from "@/components/FormFillerTab";
import LogsSection from "@/components/LogsSection";

type Tab = "profile" | "filler";

export default function Home() {
  const [activeTab, setActiveTab] = useState<Tab>("filler");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [logs, setLogs] = useState<FillLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [lastFormUrl, setLastFormUrl] = useState<string>("");

  const fetchProfile = useCallback(async () => {
    try {
      const res = await fetch("/api/profile");
      const data = await res.json();
      setProfile(data);
    } catch {
      setStatusMessage("Failed to load profile");
    }
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const handleSaveProfile = async (updated: Profile) => {
    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updated),
      });
      if (res.ok) {
        setProfile(updated);
        setStatusMessage("Profile saved successfully!");
        setTimeout(() => setStatusMessage(""), 3000);
      }
    } catch {
      setStatusMessage("Failed to save profile");
    }
  };

  const handleFillForm = async (url: string) => {
    setLoading(true);
    setLogs([]);
    setStatusMessage("Launching browser and filling form...");

    try {
      const res = await fetch("/api/fill-form", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();

      if (data.success) {
        setLastFormUrl(url);
        setLogs(data.logs);
        const filledCount = data.logs.filter((l: FillLog) => l.method !== "Not Found").length;
        const missingCount = data.logs.length - filledCount;
        setStatusMessage(
          `Done! Filled ${filledCount}/${data.logs.length} fields.` +
          (missingCount > 0 ? ` ${missingCount} field(s) need your input below — fill them and click Save & Learn to inject into the form.` : "") +
          ` Browser is open.`
        );
      } else {
        setStatusMessage(data.error || "Something went wrong");
      }
    } catch {
      setStatusMessage("Failed to connect to the server");
    } finally {
      setLoading(false);
    }
  };

  const handleLearn = async (entries: { question: string; answer: string }[]) => {
    const res = await fetch("/api/learn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entries }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);

    await fetchProfile();

    setLogs((prev) =>
      prev.map((log) => {
        const learned = entries.find((e) => e.question === log.question);
        if (learned) {
          return { ...log, answer: learned.answer, method: "Exact Match" as const, confidence: 1.0 };
        }
        return log;
      })
    );

    if (lastFormUrl) {
      setStatusMessage("Saved! Re-filling form with your data and advancing pages...");
      try {
        const fillRes = await fetch("/api/fill-form", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: lastFormUrl, entries }),
        });
        const fillData = await fillRes.json();
        if (fillData.success) {
          setLogs(fillData.logs);
          setStatusMessage("Form filled with your data and advanced to Submit. Browser is open — review and submit.");
        } else {
          setStatusMessage(data.message + " Re-fill failed: " + (fillData.error || "unknown"));
        }
      } catch {
        setStatusMessage(data.message + " Re-fill failed.");
      }
    } else {
      setStatusMessage(data.message);
    }
    setTimeout(() => setStatusMessage(""), 6000);
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-card-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-accent flex items-center justify-center text-white font-bold text-sm">
              AF
            </div>
            <h1 className="text-lg font-semibold tracking-tight">
              AI Form Filler
            </h1>
          </div>
          <div className="flex gap-1 bg-card rounded-lg p-1 border border-card-border">
            <button
              onClick={() => setActiveTab("filler")}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${
                activeTab === "filler"
                  ? "bg-accent text-white shadow-sm"
                  : "text-muted hover:text-foreground"
              }`}
            >
              Form Filler
            </button>
            <button
              onClick={() => setActiveTab("profile")}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${
                activeTab === "profile"
                  ? "bg-accent text-white shadow-sm"
                  : "text-muted hover:text-foreground"
              }`}
            >
              Profile
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8">
        {statusMessage && (
          <div
            className={`mb-6 px-4 py-3 rounded-lg text-sm border ${
              statusMessage.includes("Failed") || statusMessage.includes("wrong")
                ? "bg-error/10 border-error/30 text-error"
                : statusMessage.includes("saved") || statusMessage.includes("Done")
                  ? "bg-success/10 border-success/30 text-success"
                  : "bg-info/10 border-info/30 text-info"
            }`}
          >
            {statusMessage}
          </div>
        )}

        {activeTab === "profile" && profile && (
          <ProfileTab profile={profile} onSave={handleSaveProfile} />
        )}

        {activeTab === "filler" && (
          <div className="space-y-6">
            <FormFillerTab onFill={handleFillForm} loading={loading} />
            {logs.length > 0 && <LogsSection logs={logs} onLearn={handleLearn} />}
          </div>
        )}
      </main>
    </div>
  );
}
