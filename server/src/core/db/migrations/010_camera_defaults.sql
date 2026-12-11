INSERT INTO settings (key, value) VALUES ('autoRotateDefault', 'false')
ON CONFLICT(key) DO UPDATE SET value = excluded.value;