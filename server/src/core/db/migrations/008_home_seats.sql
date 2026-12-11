ALTER TABLE users ADD COLUMN home_pod_id INTEGER REFERENCES pods(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN home_slot INTEGER;
UPDATE users SET
  home_pod_id = (SELECT pod_id FROM chairs WHERE occupant_id = users.id),
  home_slot = (SELECT slot FROM chairs WHERE occupant_id = users.id)
WHERE role = 'student' AND EXISTS (SELECT 1 FROM chairs WHERE occupant_id = users.id);