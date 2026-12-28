-- Year-to-date control totals include all eligible endorsements.
SELECT insurer, product, currency_code,
       SUM(amount_sign * gross_premium) AS gross,
       SUM(amount_sign * net_premium) AS premium,
       SUM(amount_sign * bank_commission) AS commission,
       SUM(policy_delta) AS policy_count
FROM movements
WHERE policy_ref IS NOT NULL AND REGEXP_LIKE(policy_ref, '[^[:space:]]')
GROUP BY insurer, product, currency_code
ORDER BY insurer, product, currency_code
