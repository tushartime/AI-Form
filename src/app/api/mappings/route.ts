import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";

const MAPPINGS_PATH = path.join(process.cwd(), "data", "mappings.json");

export async function GET() {
  try {
    const data = await fs.readFile(MAPPINGS_PATH, "utf-8");
    return NextResponse.json(JSON.parse(data));
  } catch {
    return NextResponse.json(
      { error: "Failed to read mappings" },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    await fs.writeFile(MAPPINGS_PATH, JSON.stringify(body, null, 2), "utf-8");
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "Failed to save mappings" },
      { status: 500 }
    );
  }
}
