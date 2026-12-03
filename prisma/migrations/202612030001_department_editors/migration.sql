-- CreateTable
CREATE TABLE "DepartmentEditorGrant" (
    "user_id" TEXT NOT NULL,
    "department_id" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DepartmentEditorGrant_pkey" PRIMARY KEY ("user_id","department_id")
);

-- CreateTable
CREATE TABLE "DepartmentCommittee" (
    "id" TEXT NOT NULL,
    "department_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "details" TEXT NOT NULL,
    "contact_info" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DepartmentCommittee_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DepartmentEditorGrant_department_id_active_idx" ON "DepartmentEditorGrant"("department_id", "active");

-- CreateIndex
CREATE INDEX "DepartmentCommittee_department_id_active_date_idx" ON "DepartmentCommittee"("department_id", "active", "date");

-- AddForeignKey
ALTER TABLE "DepartmentEditorGrant" ADD CONSTRAINT "DepartmentEditorGrant_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepartmentEditorGrant" ADD CONSTRAINT "DepartmentEditorGrant_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepartmentCommittee" ADD CONSTRAINT "DepartmentCommittee_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

