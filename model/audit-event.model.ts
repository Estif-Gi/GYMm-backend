import { id, optId, str, mixed, model } from "./schema.factory";
export const AuditEvent = model(
  "AuditEvent",
  {
    gymId: optId,
    actorUserId: id,
    action: str,
    targetType: str,
    targetId: id,
    timestamp: { type: Date, default: Date.now },
    metadata: mixed,
  },
  [[{ gymId: 1, timestamp: -1 }]],
);
