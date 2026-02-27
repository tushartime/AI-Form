import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { automateFormFilling } from "@/lib/form-filler";
import type { Profile, Mappings, FillLog } from "@/lib/types";

export const maxDuration = 120;

export async function POST(request: Request) {
  try {
    const { url, entries } = await request.json() as { url?: string; entries?: { question: string; answer: string }[] };

    const isGoogleForm = url && (
      url.includes("docs.google.com/forms") ||
      url.startsWith("https://forms.gle/") ||
      url.startsWith("http://forms.gle/")
    );
    if (!isGoogleForm) {
      return NextResponse.json(
        { error: "Please provide a valid Google Form URL (e.g. docs.google.com/forms/... or forms.gle/...)" },
        { status: 400 }
      );
    }

    const profilePath = path.join(process.cwd(), "data", "profile.json");
    const mappingsPath = path.join(process.cwd(), "data", "mappings.json");

    const profile: Profile = JSON.parse(
      await fs.readFile(profilePath, "utf-8")
    );
    const mappings: Mappings = JSON.parse(
      await fs.readFile(mappingsPath, "utf-8")
    );

    const allLogs: FillLog[] = [];

    const { logs } = await automateFormFilling(
      url,
      profile,
      mappings,
      (log) => allLogs.push(log),
      Array.isArray(entries) ? entries : undefined
    );

    // Save learned mappings for fields that were matched
    const updatedMappings = { ...mappings };
    for (const log of logs) {
      if (log.method !== "Not Found" && log.answer !== "(no match)") {
        const profileData = flattenForMapping(profile);
        const matchedKey = Object.entries(profileData).find(
          ([, value]) => value === log.answer
        );
        if (matchedKey) {
          updatedMappings.learned_mappings[log.question.toLowerCase().trim()] =
            matchedKey[0];
        }
      }
    }
    await fs.writeFile(
      mappingsPath,
      JSON.stringify(updatedMappings, null, 2),
      "utf-8"
    );

    return NextResponse.json({ success: true, logs });
  } catch (error) {
    console.error("Form filling error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to fill the form",
      },
      { status: 500 }
    );
  }
}

function flattenForMapping(profile: Profile): Record<string, string> {
  const flat: Record<string, string> = {};
  for (const [key, value] of Object.entries(profile.personal)) {
    flat[key] = String(value);
  }
  for (const [key, value] of Object.entries(profile.knowledge_base)) {
    flat[key] = Array.isArray(value) ? value.join(", ") : String(value);
  }
  return flat;
}
