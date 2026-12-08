import { AuditEvent } from "../model/audit-event.model";
export async function audit(
  actor: unknown,
  action: string,
  targetType: string,
  targetId: unknown,
  gymId?: unknown,
  session?: any,
  metadata?: unknown,
) {
  await AuditEvent.create(
    [
      {
        actorUserId: actor,
        action,
        targetType,
        targetId,
        ...(gymId ? { gymId } : {}),
        metadata,
      },
    ],
    { session },
  );
}
