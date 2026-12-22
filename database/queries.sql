-- Read-only DBMS examples for the database administrator.
-- 1. WHERE and sorting
SELECT id,title,event_date FROM reports WHERE kind='Lost' AND status='Active' AND hidden=0 ORDER BY event_date DESC;
-- 2. DISTINCT
SELECT DISTINCT category_id FROM reports;
-- 3. Multi-table joins
SELECT r.title,l.name AS found_at,o.name AS reported_office,h.submitted_at
FROM reports r JOIN locations l ON l.id=r.location_id
JOIN handovers h ON h.report_id=r.id JOIN offices o ON o.id=h.office_id
WHERE h.submitted_at IS NOT NULL AND r.hidden=0 AND r.status='Active';
-- 4. Include categories with no reports
SELECT c.name,COUNT(r.id) AS total FROM categories c LEFT JOIN reports r ON c.id=r.category_id GROUP BY c.id,c.name;
-- 5. HAVING and grouping
SELECT report_id,COUNT(*) AS claims_count FROM claims GROUP BY report_id HAVING COUNT(*)>1;
-- 6. Recovery measured only on Lost reports
SELECT COUNT(*) AS lost_reports, SUM(status='Recovered') AS recovered,
 ROUND(100*SUM(status='Recovered')/NULLIF(COUNT(*),0),1) AS percent_recovered FROM reports WHERE kind='Lost' AND hidden=0;
-- 7. NOT EXISTS
SELECT id,title FROM reports r WHERE kind='Lost' AND status='Active' AND NOT EXISTS (SELECT 1 FROM matches m WHERE r.id=m.lost_id);
-- 8. Explain the filtering index
EXPLAIN SELECT id FROM reports WHERE hidden=0 AND status='Active' AND kind='Found' ORDER BY created DESC;
