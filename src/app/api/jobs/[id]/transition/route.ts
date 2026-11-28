import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { transitionJobLifecycle } from "@/lib/domain/audit";
import { getState } from "@/lib/db/store";
import { JOB_LIFECYCLE_STATES } from "@/lib/types/domain";

const BodySchema = z.object({
  toState: z.enum(JOB_LIFECYCLE_STATES),
  note: z.string().min(1),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = BodySchema.parse(await req.json());
    const state = await getState();
    const job = state.jobs.find((j) => j.id === id);
    if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });

    await transitionJobLifecycle({
      businessId: job.business_id,
      jobId: job.id,
      toState: body.toState,
      actorType: "owner",
      actorLabel: "Owner",
      action: `job_transition_${body.toState}`,
      note: body.note,
    });

    const fresh = await getState();
    return NextResponse.json({
      ok: true,
      job: fresh.jobs.find((j) => j.id === id),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update job" },
      { status: 400 }
    );
  }
}
