import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";

const RESUME_PATH = path.join(process.cwd(), "data", "resume.pdf");

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("resume") as File | null;

    if (!file || file.size === 0) {
      return NextResponse.json(
        { error: "No file provided" },
        { status: 400 }
      );
    }

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      return NextResponse.json(
        { error: "Only PDF files are supported" },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    const dataDir = path.join(process.cwd(), "data");
    await fs.mkdir(dataDir, { recursive: true });
    await fs.writeFile(RESUME_PATH, buffer);

    return NextResponse.json({
      success: true,
      path: "data/resume.pdf",
      filename: file.name,
    });
  } catch (error) {
    console.error("Resume upload error:", error);
    return NextResponse.json(
      { error: "Failed to upload resume" },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    await fs.access(RESUME_PATH);
    return NextResponse.json({ hasResume: true });
  } catch {
    return NextResponse.json({ hasResume: false });
  }
}
