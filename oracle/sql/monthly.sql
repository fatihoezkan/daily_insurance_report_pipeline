-- The annual dashboard receives aggregates only.
SELECT TRUNC(posted_at, 'MM') AS report_month, insurer, product, currency_code,
       branch_code, channel_code,
       CASE WHEN renewal_no = 0 THEN 'new'
            WHEN renewal_no > 0 AND renewal_no = TRUNC(renewal_no) THEN 'renewal'
            ELSE 'unknown' END AS business_type,
       SUM(amount_sign * gross_premium) AS gross,
       SUM(amount_sign * net_premium) AS premium,
       SUM(amount_sign * bank_commission) AS commission,
       SUM(policy_delta) AS policy_count
FROM movements
WHERE policy_ref IS NOT NULL AND REGEXP_LIKE(policy_ref, '[^[:space:]]')
GROUP BY TRUNC(posted_at, 'MM'), insurer, product, currency_code,
         branch_code, channel_code,
         CASE WHEN renewal_no = 0 THEN 'new'
              WHEN renewal_no > 0 AND renewal_no = TRUNC(renewal_no) THEN 'renewal'
              ELSE 'unknown' END
ORDER BY report_month, insurer, product, branch_code, channel_code, business_type
