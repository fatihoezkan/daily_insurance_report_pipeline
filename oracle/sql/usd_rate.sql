-- Fallback for a missing daily bulletin. Never use a future rate.
SELECT TRUNC(rate_date) AS bulletin_date, buying_rate
FROM demo_exchange_rates
WHERE currency_code = 'USD'
  AND rate_date >= :report_date - 10
  AND rate_date < :report_date + 1
  AND buying_rate > 0
ORDER BY rate_date DESC
FETCH FIRST 1 ROW ONLY
