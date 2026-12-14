CREATE TABLE IF NOT EXISTS "UsageEvent" (
 "id" UUID PRIMARY KEY,
 "session_id" UUID NOT NULL,
 "user_id" TEXT REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "kind" VARCHAR(12) NOT NULL CHECK ("kind" IN ('PAGE_VIEW','CLICK')),
 "path" VARCHAR(400) NOT NULL,
 "target" VARCHAR(400),
 "action" VARCHAR(40),
 "element" VARCHAR(20),
 "occurred_at" TIMESTAMP(3) NOT NULL,
 "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "UsageEvent_user_id_occurred_at_idx" ON "UsageEvent"("user_id","occurred_at");
CREATE INDEX IF NOT EXISTS "UsageEvent_occurred_at_idx" ON "UsageEvent"("occurred_at");
CREATE INDEX IF NOT EXISTS "UsageEvent_received_at_idx" ON "UsageEvent"("received_at");
CREATE TABLE IF NOT EXISTS "UsagePreference" (
 "user_id" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "enabled" BOOLEAN NOT NULL,
 "updated_at" TIMESTAMP(3) NOT NULL
);
CREATE TABLE IF NOT EXISTS "UsageMaintenance" ("id" TEXT PRIMARY KEY,"last_pruned_at" TIMESTAMP(3) NOT NULL);
