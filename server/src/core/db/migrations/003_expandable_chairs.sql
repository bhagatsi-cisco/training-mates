ALTER TABLE pods ADD COLUMN chair_slots INTEGER NOT NULL DEFAULT 12 CHECK (chair_slots BETWEEN 2 AND 32);

UPDATE pods
SET chair_slots = MAX(
  12,
  COALESCE((SELECT MAX(slot) + 1 FROM chairs WHERE chairs.pod_id = pods.id), 0),
  COALESCE((SELECT COUNT(*) FROM users WHERE users.team_id = pods.id AND users.role = 'student' AND users.is_active = 1), 0)
);

WITH RECURSIVE slots(slot) AS (
  SELECT 0 UNION ALL SELECT slot + 1 FROM slots WHERE slot < 31
), needs AS (
  SELECT pods.id AS pod_id,
         MAX(8, COALESCE((SELECT COUNT(*) FROM users WHERE users.team_id = pods.id AND users.role = 'student' AND users.is_active = 1), 0))
           - (SELECT COUNT(*) FROM chairs WHERE chairs.pod_id = pods.id) AS missing,
         pods.chair_slots
  FROM pods
), candidates AS (
  SELECT needs.pod_id, slots.slot, needs.missing,
         ROW_NUMBER() OVER (PARTITION BY needs.pod_id ORDER BY slots.slot) AS row_num
  FROM needs JOIN slots ON slots.slot < needs.chair_slots
  WHERE NOT EXISTS (SELECT 1 FROM chairs WHERE chairs.pod_id = needs.pod_id AND chairs.slot = slots.slot)
)
INSERT INTO chairs (pod_id, slot, updated_at)
SELECT pod_id, slot, CAST(strftime('%s', 'now') AS INTEGER) * 1000
FROM candidates WHERE row_num <= missing;

WITH unseated AS (
  SELECT users.id AS user_id, users.team_id AS pod_id,
         ROW_NUMBER() OVER (PARTITION BY users.team_id ORDER BY users.id) - 1 AS position
  FROM users
  WHERE users.role = 'student' AND users.is_active = 1 AND users.team_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM chairs WHERE chairs.occupant_id = users.id)
), free_chairs AS (
  SELECT chairs.id AS chair_id, chairs.pod_id,
         ROW_NUMBER() OVER (PARTITION BY chairs.pod_id ORDER BY chairs.slot) - 1 AS position
  FROM chairs WHERE chairs.occupant_id IS NULL
), assignments AS (
  SELECT unseated.user_id, free_chairs.chair_id
  FROM unseated JOIN free_chairs USING (pod_id, position)
)
UPDATE chairs
SET occupant_id = (SELECT user_id FROM assignments WHERE assignments.chair_id = chairs.id),
    updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE id IN (SELECT chair_id FROM assignments);