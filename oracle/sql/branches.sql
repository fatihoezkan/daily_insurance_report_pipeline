-- Use the branch hierarchy in effect at the reporting cutoff.
SELECT DISTINCT branch_code, branch_name, region_code, region_name
FROM demo_branch_history
WHERE valid_from <= :end_exclusive
  AND (valid_until IS NULL OR valid_until > :end_exclusive)
  AND is_active = 1
ORDER BY branch_code
