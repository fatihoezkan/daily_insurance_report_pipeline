-- Detail stays at the policy grain. Only a masked value leaves this query.
SELECT TRUNC(posted_at) AS report_day, insurer, product, branch_code, channel_code,
       '****' AS policy_number, renewal_no, currency_code,
       CASE WHEN status = 'ISSUED' AND (expiry_date IS NULL OR expiry_date >= :as_of_date)
            THEN 1 ELSE 0 END AS active_flag,
       SUM(amount_sign * gross_premium) AS gross,
       SUM(amount_sign * net_premium) AS premium,
       SUM(amount_sign * bank_commission) AS commission,
       SUM(policy_delta) AS policy_count
FROM movements
WHERE endorsement_no = 0
  AND policy_ref IS NOT NULL
GROUP BY TRUNC(posted_at), insurer, product, branch_code, channel_code,
         policy_ref, renewal_no, currency_code, status, expiry_date
ORDER BY report_day, insurer, product, branch_code
