-- =============================================================================
-- Zippto Night Owl Analytics (v1.1) — Complete SQL Cleaning & Analysis Queries
-- Compatible with PostgreSQL / DuckDB
-- Dataset window: 2026-08-03 to 2026-11-22 (16 weeks)
-- Launch cutoff : 2026-09-28 00:00:00 IST (Weeks 9-16, 56 nights, 16 stores)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. CLEANING PIPELINE (STAGING -> CLEAN VIEWS)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE VIEW staged_orders AS
SELECT
  order_id,
  customer_id,
  store_id,
  rider_id,
  CASE LOWER(TRIM(city))
    WHEN 'bengaluru' THEN 'Bengaluru'
    WHEN 'bangalore' THEN 'Bengaluru'
    WHEN 'blr'       THEN 'Bengaluru'
    WHEN 'mumbai'    THEN 'Mumbai'
    WHEN 'bombay'    THEN 'Mumbai'
    WHEN 'gurugram'  THEN 'Gurugram'
    WHEN 'gurgaon'   THEN 'Gurugram'
    WHEN 'hyderabad' THEN 'Hyderabad'
    WHEN 'hyd'       THEN 'Hyderabad'
    ELSE TRIM(city)
  END AS city,
  -- Convert legacy_pos UTC timestamps ('Z') to IST (+05:30); app timestamps are already IST
  CASE
    WHEN source_system = 'legacy_pos' OR created_at LIKE '%Z'
      THEN CAST(REPLACE(REPLACE(created_at, 'T', ' '), 'Z', '') AS TIMESTAMP) + INTERVAL '5 hours 30 minutes'
    ELSE CAST(created_at AS TIMESTAMP)
  END AS created_at_ist,
  source_system,
  status,
  CAST(gmv AS NUMERIC(12,2)) AS gmv,
  CAST(discount AS NUMERIC(12,2)) AS discount,
  CAST(delivery_fee AS NUMERIC(12,2)) AS delivery_fee,
  NULLIF(TRIM(promo_code), '') AS promo_code,
  CAST(promised_minutes AS INTEGER) AS promised_minutes,
  CAST(NULLIF(delivered_minutes, '') AS NUMERIC(8,2)) AS delivered_minutes,
  (LOWER(is_test) = 'true') AS is_test,
  ROW_NUMBER() OVER (
    PARTITION BY order_id
    ORDER BY CASE WHEN source_system = 'app' THEN 0 ELSE 1 END, created_at
  ) AS rn
FROM raw_orders;

-- Deduplicated, non-test orders (335,647 rows: 316,981 DELIVERED, 10,005 REFUNDED, 8,661 CANCELLED)
CREATE OR REPLACE VIEW clean_orders AS
SELECT *
FROM staged_orders
WHERE rn = 1
  AND is_test = FALSE;

-- Separate refund rows linked to parent delivered orders (10,005 rows, 0 orphans)
CREATE OR REPLACE VIEW clean_refunds AS
SELECT
  REPLACE(order_id, '-R', '') AS parent_order_id,
  ABS(gmv) AS refund_gmv,
  created_at_ist AS refunded_at_ist
FROM clean_orders
WHERE status = 'REFUNDED';

-- Helper view for delivered orders with unit economics attached
CREATE OR REPLACE VIEW delivered_orders_enriched AS
SELECT
  o.order_id,
  o.customer_id,
  o.store_id,
  o.rider_id,
  o.city,
  o.created_at_ist,
  DATE(o.created_at_ist) AS order_date_ist,
  EXTRACT(HOUR FROM o.created_at_ist)::INTEGER AS order_hour,
  CASE WHEN EXTRACT(HOUR FROM o.created_at_ist) BETWEEN 0 AND 3 THEN 'Night' ELSE 'Day' END AS period,
  (o.created_at_ist >= TIMESTAMP '2026-09-28 00:00:00') AS is_since_launch,
  e.experiment_group,
  o.gmv,
  COALESCE(r.refund_gmv, 0) AS refund_gmv,
  (o.gmv - COALESCE(r.refund_gmv, 0)) AS net_gmv,
  o.discount,
  o.delivery_fee,
  o.promised_minutes,
  o.delivered_minutes,
  (o.delivered_minutes <= o.promised_minutes) AS is_on_time,
  rc.rider_cost_per_order AS rider_cost,
  7.0 AS packaging_cost,
  (0.22 * (o.gmv - o.discount) + o.delivery_fee) AS net_revenue,
  (0.22 * (o.gmv - o.discount) + o.delivery_fee - rc.rider_cost_per_order - 7.0) AS var_cm
FROM clean_orders o
LEFT JOIN clean_refunds r ON o.order_id = r.parent_order_id
JOIN experiment_assignment e ON o.customer_id = e.customer_id
JOIN cost_rider_by_hour rc ON EXTRACT(HOUR FROM o.created_at_ist)::INTEGER = rc.hour
WHERE o.status = 'DELIVERED';


-- -----------------------------------------------------------------------------
-- 2. THE 12 BUSINESS QUESTIONS
-- -----------------------------------------------------------------------------

-- Q1: Delivered orders after cleaning (all 16 weeks) -> Expected: 316,981
SELECT COUNT(*) AS delivered_orders_all_16w
FROM clean_orders
WHERE status = 'DELIVERED';

-- Q2: Net GMV (GMV minus refunds) by city since launch, ranked
-- Expected: 1. Bengaluru 32,123,771.74 | 2. Mumbai 29,164,027.49 | 3. Gurugram 17,017,372.66 | 4. Hyderabad 16,815,852.52
SELECT
  city,
  ROUND(SUM(net_gmv), 2) AS net_gmv_inr,
  RANK() OVER (ORDER BY SUM(net_gmv) DESC) AS city_rank
FROM delivered_orders_enriched
WHERE is_since_launch = TRUE
GROUP BY city
ORDER BY net_gmv_inr DESC;

-- Q3: Share of orders since launch that are night orders (%) -> Expected: 16.89%
SELECT
  ROUND(100.0 * SUM(CASE WHEN period = 'Night' THEN 1 ELSE 0 END) / COUNT(*), 2) AS night_share_pct,
  SUM(CASE WHEN period = 'Night' THEN 1 ELSE 0 END) AS night_orders,
  COUNT(*) AS total_orders
FROM delivered_orders_enriched
WHERE is_since_launch = TRUE;

-- Q4: Average order value (GMV) of night and day orders since launch
-- Expected: Night = 475.08 | Day = 575.30
SELECT
  period,
  ROUND(AVG(gmv), 2) AS aov_inr
FROM delivered_orders_enriched
WHERE is_since_launch = TRUE
GROUP BY period;

-- Q5: On-time % (delivered within promised minutes) for night and day since launch
-- Expected: Night = 80.31% (15-min SLA) | Day = 66.58% (10-min SLA)
SELECT
  period,
  promised_minutes,
  ROUND(100.0 * AVG(CASE WHEN is_on_time THEN 1 ELSE 0 END), 2) AS on_time_pct,
  ROUND(AVG(delivered_minutes), 2) AS avg_delivered_min
FROM delivered_orders_enriched
WHERE is_since_launch = TRUE
GROUP BY period, promised_minutes;

-- Q6: Contribution margin per order for night and day since launch
-- Includes night store cost for ALL night-enabled store-nights (16 stores x 56 nights = 896 store-nights x INR 2,300 = INR 2,060,800)
-- Expected: Night = -21.52 | Day = +97.17
WITH fixed_cost AS (
  SELECT COUNT(*) * 56 * 2300.0 AS total_night_store_cost
  FROM stores
  WHERE night_enabled = TRUE
)
SELECT
  d.period,
  COUNT(*) AS orders,
  ROUND(AVG(d.var_cm), 2) AS var_cm_per_order,
  ROUND(
    (SUM(d.var_cm) - CASE WHEN d.period = 'Night' THEN MAX(f.total_night_store_cost) ELSE 0 END)
    / COUNT(*),
    2
  ) AS cm_per_order_inr
FROM delivered_orders_enriched d
CROSS JOIN fixed_cost f
WHERE d.is_since_launch = TRUE
GROUP BY d.period;

-- Q7: Which city has the most negative contribution margin per night order?
-- Expected: Hyderabad (-52.14), followed by Gurugram (-50.65), Mumbai (-9.41), Bengaluru (-1.77)
WITH city_fixed AS (
  SELECT city, COUNT(*) * 56 * 2300.0 AS fixed_cost
  FROM stores
  WHERE night_enabled = TRUE
  GROUP BY city
)
SELECT
  d.city,
  COUNT(*) AS night_orders,
  ROUND(AVG(d.var_cm), 2) AS var_cm_per_order,
  ROUND((SUM(d.var_cm) - cf.fixed_cost) / COUNT(*), 2) AS night_cm_per_order_inr
FROM delivered_orders_enriched d
JOIN city_fixed cf ON d.city = cf.city
WHERE d.is_since_launch = TRUE
  AND d.period = 'Night'
GROUP BY d.city, cf.fixed_cost
ORDER BY night_cm_per_order_inr ASC;

-- Q8: Night repeat rate (% of customers with >= 1 night order who placed 2+ since launch)
-- Expected: 85.72% (7,687 / 8,968)
WITH cust_night AS (
  SELECT customer_id, COUNT(*) AS n_orders
  FROM delivered_orders_enriched
  WHERE is_since_launch = TRUE AND period = 'Night'
  GROUP BY customer_id
)
SELECT
  COUNT(*) AS night_customers,
  SUM(CASE WHEN n_orders >= 2 THEN 1 ELSE 0 END) AS repeat_customers,
  ROUND(100.0 * SUM(CASE WHEN n_orders >= 2 THEN 1 ELSE 0 END) / COUNT(*), 2) AS repeat_rate_pct
FROM cust_night;

-- Q9: Refund rate (refunded GMV as % of GMV) for night and day since launch
-- Expected: Night = 2.72% | Day = 1.81%
SELECT
  period,
  ROUND(SUM(refund_gmv), 2) AS refunded_gmv_inr,
  ROUND(SUM(gmv), 2) AS gross_gmv_inr,
  ROUND(100.0 * SUM(refund_gmv) / SUM(gmv), 2) AS refund_rate_pct
FROM delivered_orders_enriched
WHERE is_since_launch = TRUE
GROUP BY period;

-- Q10: How many duplicate order rows did you remove? -> Expected: 3,702
SELECT COUNT(*) - COUNT(DISTINCT order_id) AS duplicate_rows_removed
FROM raw_orders;

-- Q11: How many raw rows have timestamps stamped in UTC? -> Expected: 102,224
SELECT COUNT(*) AS raw_utc_rows
FROM raw_orders
WHERE source_system = 'legacy_pos'
   OR created_at LIKE '%Z';

-- Q12: Experiment: night orders per assigned user (free_delivery vs control) and % lift
-- Expected: free_delivery = 0.7467 (15,754/21,098) | control = 0.6501 (13,589/20,902) | lift = +14.85%
WITH user_night AS (
  SELECT
    e.customer_id,
    e.experiment_group,
    COUNT(d.order_id) AS night_orders
  FROM experiment_assignment e
  LEFT JOIN delivered_orders_enriched d
    ON e.customer_id = d.customer_id
   AND d.is_since_launch = TRUE
   AND d.period = 'Night'
  GROUP BY e.customer_id, e.experiment_group
),
group_agg AS (
  SELECT
    experiment_group,
    COUNT(*) AS assigned_users,
    SUM(night_orders) AS total_night_orders,
    AVG(night_orders::NUMERIC) AS orders_per_user
  FROM user_night
  GROUP BY experiment_group
)
SELECT
  experiment_group,
  assigned_users,
  total_night_orders,
  ROUND(orders_per_user, 4) AS orders_per_user,
  ROUND(
    100.0 * (
      MAX(CASE WHEN experiment_group = 'free_delivery' THEN orders_per_user END) OVER () /
      MAX(CASE WHEN experiment_group = 'control' THEN orders_per_user END) OVER () - 1
    ),
    2
  ) AS lift_pct
FROM group_agg
ORDER BY experiment_group DESC;


-- -----------------------------------------------------------------------------
-- 3. BONUS: WEEKLY NOVELTY EFFECT DECAY (WEEKS 9-16)
-- -----------------------------------------------------------------------------
WITH assigned AS (
  SELECT experiment_group, COUNT(*) AS n_users
  FROM experiment_assignment
  GROUP BY experiment_group
),
weekly AS (
  SELECT
    9 + FLOOR((order_date_ist - DATE '2026-09-28') / 7)::INTEGER AS week_num,
    experiment_group,
    COUNT(*) AS night_orders
  FROM delivered_orders_enriched
  WHERE is_since_launch = TRUE AND period = 'Night'
  GROUP BY 1, 2
)
SELECT
  w.week_num,
  w.experiment_group,
  w.night_orders,
  ROUND(w.night_orders::NUMERIC / a.n_users, 4) AS orders_per_user
FROM weekly w
JOIN assigned a ON w.experiment_group = a.experiment_group
ORDER BY w.week_num, w.experiment_group DESC;
