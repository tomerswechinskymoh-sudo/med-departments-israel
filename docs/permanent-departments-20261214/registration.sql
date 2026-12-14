WITH targets AS MATERIALIZED (
  SELECT d.id, d.data_source_notes FROM "Department" d
  JOIN "Institution" i ON i.id=d.institution_id JOIN "Specialty" s ON s.id=d.specialty_id
  WHERE (d.id='cmpnie1sg031h11de184qmwsu' AND i.name='מרכז רפואי ברוך פדה פוריה' AND s.name='קרדיולוגיה')
     OR (d.id='cmoelxhe20020nc0rfqlf8yq7' AND i.name='המרכז הרפואי האוניברסיטאי סורוקה' AND s.name='רפואה פיזיקלית ושיקום')
  FOR UPDATE OF d
), guard AS (
  SELECT 1 / CASE WHEN COUNT(*)=2 THEN 1 ELSE 0 END AS valid FROM targets
), changed AS (
  UPDATE "Department" d SET data_source_notes='נתוני המחלקה לא סופקו. מנהל המחלקה מוזמן להיכנס ולעדכן.', updated_at=NOW()
  FROM targets t, guard g WHERE d.id=t.id AND g.valid=1
    AND d.data_source_notes IS DISTINCT FROM 'נתוני המחלקה לא סופקו. מנהל המחלקה מוזמן להיכנס ולעדכן.'
  RETURNING d.id,d.name,d.slug,t.data_source_notes AS previous_notes
), audited AS (
  INSERT INTO "AuditLog" (id,action,entity_type,entity_id,metadata,created_at)
  SELECT 'permanent-catalog-20261214-'||id, 'department.permanent_configured', 'Department', id,
    jsonb_build_object('reason','Site owner requested permanent listing with unsupplied department data','previousDataSourceNotes',previous_notes,
      'nationalWaitingMedianOnly',true,'sourceDataPreserved',true), NOW() FROM changed
  ON CONFLICT (id) DO NOTHING RETURNING id
)
SELECT id,name,slug,(SELECT COUNT(*) FROM audited) AS audit_entries FROM changed ORDER BY id;
