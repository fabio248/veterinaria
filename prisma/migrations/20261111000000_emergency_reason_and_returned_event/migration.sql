-- «Emergencia» also records the motivo (PO round 3), and «Devolver a la cola» after a call
-- gets its own history event instead of reusing RELEASED.
ALTER TYPE "VisitReason" ADD VALUE IF NOT EXISTS 'EMERGENCY' BEFORE 'CONSULTATION';
ALTER TYPE "QueueEventType" ADD VALUE IF NOT EXISTS 'RETURNED' AFTER 'CALLED';
