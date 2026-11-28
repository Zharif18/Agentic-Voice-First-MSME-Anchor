import { NextResponse } from "next/server";
import { seedDatabase } from "@/lib/db/store";

export async function POST() {
  try {
    const result = await seedDatabase();
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to seed database" },
      { status: 500 }
    );
  }
}
