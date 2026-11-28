import { getState, insertRow, newUuid, updateRow } from "@/lib/db/store";
import { AuditEvent, JobLifecycleState, JobTimelineEntry } from "@/lib/types/domain";

export async function recordAuditEvent(params: {
  businessId: string;
  jobId?: string | null;
  actorType: AuditEvent["actor_type"];
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  fromState?: string | null;
  toState?: string | null;
  details?: Record<string, unknown>;
}): Promise<AuditEvent> {
  const evt: AuditEvent = {
    id: newUuid(),
    business_id: params.businessId,
    job_id: params.jobId ?? null,
    actor_type: params.actorType,
    actor_id: params.actorId ?? null,
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId ?? null,
    from_state: params.fromState ?? null,
    to_state: params.toState ?? null,
    details: params.details ?? {},
    created_at: new Date().toISOString(),
  };
  await insertRow("audit_events", evt);
  return evt;
}

export async function transitionJobLifecycle(params: {
  businessId: string;
  jobId: string;
  toState: JobLifecycleState;
  actorType: AuditEvent["actor_type"];
  actorLabel: string;
  actorId?: string | null;
  action: string;
  note: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  const state = await getState();
  const job = state.jobs.find((j) => j.id === params.jobId);
  if (!job) return;

  const fromState = job.status;
  const entry: JobTimelineEntry = {
    state: params.toState,
    timestamp: new Date().toISOString(),
    actor: params.actorLabel,
    note: params.note,
  };

  const nextTimeline = [...(job.timeline ?? []), entry];
  await updateRow("jobs", job.id, {
    status: params.toState,
    timeline: nextTimeline,
  });

  await recordAuditEvent({
    businessId: params.businessId,
    jobId: job.id,
    actorType: params.actorType,
    actorId: params.actorId ?? params.actorLabel,
    action: params.action,
    entityType: "jobs",
    entityId: job.id,
    fromState,
    toState: params.toState,
    details: { note: params.note, ...(params.details ?? {}) },
  });
}
