# Zippto Night Owl Analytics (v1.1)

**Question:** Are Zippto’s midnight-to-4 AM grocery deliveries making or losing money, and should Zippto keep free night delivery?

**Verdict:** Overall, Night Owl loses **-₹21.52/order** (**-₹6.31 lakh** in 8 weeks, ~₹41.0L annualized) — *not* because of weak demand, but because of (1) fixed night-store overhead (**₹2,300/store-night**) spread too thin in Gurugram and Hyderabad, and (2) the free-delivery subsidy whose lift evaporated from **+36.6% in Week 9 to -0.03% in Week 16 (p = 0.994)**.

In the **₹25 delivery-fee control group**, **Bengaluru (+₹10.67/order)** and **Mumbai (+₹4.52/order)** are already profitable.

## Key Deliverables in This Repo
- `sql/zippto_night_owl_queries.sql` — Complete PostgreSQL/DuckDB cleaning pipeline + SQL queries for all 12 business questions and the weekly novelty decay analysis.
- `scripts/build_analytics.py` — Independent Python verification script that reconciles raw CSVs (`340,249` rows) to cleaned delivered orders (`316,981`), computes Welch's t-tests / 2-proportion z-tests, Difference-in-Differences halo test, and 4-week demand forecast.
- `src/` — Interactive React + TypeScript + Recharts dashboard with live OLAP cross-filters (city, hour band, week range, experiment group), store drill-down drawer, 1-page print-ready CFO Memo, scenario simulator, and Gemini-powered **Ask the Data** chat.

## Summary of the 12 Business Questions
| # | Question | Verified Answer |
|---|---|---|
| Q1 | Delivered orders after cleaning (all 16 weeks) | **316,981** |
| Q2 | Net GMV by city since launch (ranked) | **1. Bengaluru ₹3.21 Cr > 2. Mumbai ₹2.92 Cr > 3. Gurugram ₹1.70 Cr > 4. Hyderabad ₹1.68 Cr** |
| Q3 | Share of orders since launch that are night (%) | **16.89%** (29,343 / 173,726) |
| Q4 | AOV (GMV) of night and day orders since launch | **Night: ₹475.08 · Day: ₹575.30** |
| Q5 | On-time % for night and day since launch | **Night: 80.31% (15m SLA) · Day: 66.58% (10m SLA)** |
| Q6 | Contribution margin per order (incl. fixed store cost) | **Night: -₹21.52 · Day: +₹97.17** |
| Q7 | Most negative city (CM per night order) | **Hyderabad (-₹52.14/order)** |
| Q8 | Night repeat rate (2+ night orders since launch) | **85.72%** (7,687 / 8,968) |
| Q9 | Refund rate (refunded GMV / GMV) since launch | **Night: 2.72% · Day: 1.81%** |
| Q10 | Duplicate order rows removed | **3,702** |
| Q11 | Raw rows with timestamps in UTC | **102,224** |
| Q12 | Experiment night orders/assigned user & % lift | **Free delivery: 0.7467 · Control: 0.6501 · Lift: +14.85%** |

## Run Locally
```bash
npm install
npm run dev
```
Set `GEMINI_API_KEY` in `.env` if you want to enable the **Ask the Data** chat tab.
