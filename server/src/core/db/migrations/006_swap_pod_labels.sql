UPDATE pods SET name = CASE slug
  WHEN 'alpha' THEN 'Pod Gamma'
  WHEN 'gamma' THEN 'Pod Alpha'
END
WHERE (slug = 'alpha' AND name = 'Pod Alpha')
   OR (slug = 'gamma' AND name = 'Pod Gamma');