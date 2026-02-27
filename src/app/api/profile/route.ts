import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";

const PROFILE_PATH = path.join(process.cwd(), "data", "profile.json");
const MAPPINGS_PATH = path.join(process.cwd(), "data", "mappings.json");

export async function GET() {
  try {
    const data = await fs.readFile(PROFILE_PATH, "utf-8");
    return NextResponse.json(JSON.parse(data));
  } catch {
    return NextResponse.json(
      { error: "Failed to read profile" },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    await fs.writeFile(PROFILE_PATH, JSON.stringify(body, null, 2), "utf-8");

    const kbKeys = new Set(Object.keys(body.knowledge_base || {}));
    const mappings = JSON.parse(await fs.readFile(MAPPINGS_PATH, "utf-8"));
    mappings.learned_mappings = Object.fromEntries(
      Object.entries(mappings.learned_mappings).filter(
        ([, key]) => kbKeys.has(String(key))
      )
    );
    await fs.writeFile(MAPPINGS_PATH, JSON.stringify(mappings, null, 2), "utf-8");

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "Failed to save profile" },
      { status: 500 }
    );
  }
}
