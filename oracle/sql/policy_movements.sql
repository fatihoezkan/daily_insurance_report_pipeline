-- Shared CTE for the three reporting queries. Names and status labels are illustrative.
WITH movements AS (
    SELECT p.posted_at, p.policy_ref, p.renewal_no, p.endorsement_no,
           p.branch_code, p.channel_code, p.currency_code,
           i.display_name AS insurer, pr.product_name AS product,
           p.status, p.expiry_date,
           CASE WHEN p.is_nonfinancial = 1 THEN 0
                WHEN p.status IN ('CANCELLED', 'REVERSED') THEN -1
                ELSE 1 END AS amount_sign,
           CASE WHEN p.status IN ('CANCELLED', 'REVERSED') THEN -1
                WHEN p.status = 'ISSUED' AND p.endorsement_no = 0 THEN 1
                ELSE 0 END AS policy_delta,
           p.gross_premium, p.net_premium, p.bank_commission
    FROM demo_policy_events p
    LEFT JOIN demo_insurers i ON i.insurer_id = p.insurer_id
    LEFT JOIN demo_products pr ON pr.product_id = p.product_id
    WHERE p.is_current = 1
      AND p.status IN ('ISSUED', 'CANCELLED', 'REVERSED')
      AND p.posted_at >= :start_date
      AND p.posted_at < :end_exclusive
)
