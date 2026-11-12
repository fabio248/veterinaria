import "server-only";
import { prisma } from "@/lib/prisma";
import type { SecurityEvent } from "./types";

/**
 * Records a login or failed login. A single insert, so it's atomic on its
 * own; it never fails the login if the write fails.
 */
export async function logSecurityEvent(event: SecurityEvent): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        action: event.action,
        entityType: "User",
        entityId: event.entityId,
        actorId: event.actorId,
        ip: event.ip,
        userAgent: event.userAgent,
      },
    });
  } catch (error) {
    console.error("Failed to write security audit event", error);
  }
}
