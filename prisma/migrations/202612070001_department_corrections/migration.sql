-- CreateTable
CREATE TABLE "DepartmentEditReview" (
    "id" TEXT NOT NULL,
    "department_id" TEXT NOT NULL,
    "submitted_by_user_id" TEXT NOT NULL,
    "reviewed_by_user_id" TEXT,
    "previous_values" JSONB NOT NULL,
    "previous_overrides" JSONB NOT NULL,
    "changes" JSONB NOT NULL,
    "final_changes" JSONB,
    "status" "SubmissionStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DepartmentEditReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DepartmentFieldOverride" (
    "department_id" TEXT NOT NULL,
    "field_key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "edited_by_user_id" TEXT NOT NULL,
    "review_id" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DepartmentFieldOverride_pkey" PRIMARY KEY ("department_id","field_key")
);

-- CreateTable
CREATE TABLE "DepartmentImportReview" (
    "id" TEXT NOT NULL,
    "batch_id" TEXT NOT NULL,
    "department_id" TEXT NOT NULL,
    "recipient_user_id" TEXT NOT NULL,
    "imported_values" JSONB NOT NULL,
    "current_values" JSONB NOT NULL,
    "versions" JSONB NOT NULL,
    "absent_from_file" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "response" JSONB,
    "email_state" TEXT NOT NULL DEFAULT 'PENDING',
    "email_attempts" INTEGER NOT NULL DEFAULT 0,
    "email_lease_at" TIMESTAMP(3),
    "email_sent_at" TIMESTAMP(3),
    "last_email_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMP(3),

    CONSTRAINT "DepartmentImportReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DepartmentEditReview_status_created_at_idx" ON "DepartmentEditReview"("status", "created_at");

-- CreateIndex
CREATE INDEX "DepartmentEditReview_department_id_created_at_idx" ON "DepartmentEditReview"("department_id", "created_at");

-- CreateIndex
CREATE INDEX "DepartmentFieldOverride_edited_by_user_id_idx" ON "DepartmentFieldOverride"("edited_by_user_id");

-- CreateIndex
CREATE INDEX "DepartmentImportReview_recipient_user_id_status_idx" ON "DepartmentImportReview"("recipient_user_id", "status");

-- CreateIndex
CREATE INDEX "DepartmentImportReview_email_state_created_at_idx" ON "DepartmentImportReview"("email_state", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "DepartmentImportReview_batch_id_department_id_recipient_use_key" ON "DepartmentImportReview"("batch_id", "department_id", "recipient_user_id");

-- AddForeignKey
ALTER TABLE "DepartmentEditReview" ADD CONSTRAINT "DepartmentEditReview_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepartmentFieldOverride" ADD CONSTRAINT "DepartmentFieldOverride_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepartmentFieldOverride" ADD CONSTRAINT "DepartmentFieldOverride_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "DepartmentEditReview"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepartmentImportReview" ADD CONSTRAINT "DepartmentImportReview_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

