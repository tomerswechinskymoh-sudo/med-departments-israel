CREATE TABLE "AdminNotification" (
  "id" TEXT NOT NULL,
  "event_key" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "entity_id" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "next_attempt_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lease_at" TIMESTAMP(3),
  "sent_at" TIMESTAMP(3),
  "last_error" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdminNotification_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AdminNotification_event_key_key" ON "AdminNotification"("event_key");
CREATE INDEX "AdminNotification_status_next_attempt_at_idx" ON "AdminNotification"("status", "next_attempt_at");
