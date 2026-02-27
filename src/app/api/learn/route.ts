import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import type { Profile, Mappings } from "@/lib/types";

const PROFILE_PATH = path.join(process.cwd(), "data", "profile.json");
const MAPPINGS_PATH = path.join(process.cwd(), "data", "mappings.json");

/**
 * Accepts an array of { question, answer } pairs the user provided for
 * previously-unmatched form fields. Saves each answer into the profile's
 * knowledge_base and records the question→key mapping so it auto-fills
 * next time.
 */
export async function POST(request: Request) {
  try {
    const { entries } = await request.json() as {
      entries: { question: string; answer: string }[];
    };

    if (!entries || !Array.isArray(entries) || entries.length === 0) {
      return NextResponse.json(
        { error: "No entries provided" },
        { status: 400 }
      );
    }

    const profile: Profile = JSON.parse(
      await fs.readFile(PROFILE_PATH, "utf-8")
    );
    const mappings: Mappings = JSON.parse(
      await fs.readFile(MAPPINGS_PATH, "utf-8")
    );

    const saved: string[] = [];

    for (const { question, answer } of entries) {
      if (!question || !answer) continue;

      const key = question
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s]/g, "")
        .replace(/\s+/g, "_")
        .slice(0, 60);

      profile.knowledge_base[key] = answer;

      mappings.learned_mappings[question.toLowerCase().trim()] = key;

      saved.push(key);
    }

    await fs.writeFile(PROFILE_PATH, JSON.stringify(profile, null, 2), "utf-8");
    await fs.writeFile(MAPPINGS_PATH, JSON.stringify(mappings, null, 2), "utf-8");

    return NextResponse.json({
      success: true,
      saved_keys: saved,
      message: `Learned ${saved.length} new field(s). They'll auto-fill next time.`,
    });
  } catch (error) {
    console.error("Learn API error:", error);
    return NextResponse.json(
      { error: "Failed to save learned data" },
      { status: 500 }
    );
  }
}
