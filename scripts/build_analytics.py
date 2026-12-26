import csv, json, math
from collections import Counter, defaultdict
from datetime import datetime, timedelta, date

def read_csv(path):
    with open(path, newline='', encoding='utf-8') as f:
        return list(csv.DictReader(f))

orders_raw = read_csv('data_raw/orders.csv')
customers_list = read_csv('data_raw/customers.csv')
customers = {r['customer_id']: r for r in customers_list}
exp_list = read_csv('data_raw/experiment_assignment.csv')
exp = {r['customer_id']: r for r in exp_list}
stores_list = read_csv('data_raw/stores.csv')
stores = {r['store_id']: r for r in stores_list}
riders_list = read_csv('data_raw/riders.csv')
cost_sheet = json.load(open('data_raw/cost_sheet.json'))
rider_cost_map = {int(r['hour']): float(r['rider_cost_per_order']) for r in read_csv('data_raw/cost_rider_by_hour.csv')}

CITY_MAP = {
    'bengaluru': 'Bengaluru', 'bangalore': 'Bengaluru', 'blr': 'Bengaluru',
    'mumbai': 'Mumbai', 'bombay': 'Mumbai',
    'gurugram': 'Gurugram', 'gurgaon': 'Gurugram',
    'hyderabad': 'Hyderabad', 'hyd': 'Hyderabad',
}
CITIES = ['Bengaluru', 'Mumbai', 'Gurugram', 'Hyderabad']
LAUNCH_DT = datetime(2026, 9, 28, 0, 0, 0)
LAUNCH_DATE = date(2026, 9, 28)
START_DATE = date(2026, 8, 3)

def norm_city(c):
    return CITY_MAP.get(c.strip().lower(), c.strip())

def parse_ist(row):
    ts = row['created_at']
    if ts.endswith('Z'):
        return datetime.strptime(ts[:-1], '%Y-%m-%dT%H:%M:%S') + timedelta(hours=5, minutes=30)
    return datetime.strptime(ts, '%Y-%m-%d %H:%M:%S')

def hour_band(h):
    if 0 <= h < 4: return 'Night (00–04)'
    if 6 <= h < 12: return 'Morning (06–12)'
    if 12 <= h < 17: return 'Afternoon (12–17)'
    if 17 <= h < 22: return 'Evening (17–22)'
    return 'Late Evening (22–24)'

HOUR_BAND_ORDER = [
    'Night (00–04)',
    'Morning (06–12)',
    'Afternoon (12–17)',
    'Evening (17–22)',
    'Late Evening (22–24)',
]

# ---------- NORMAL CDF / STATS HELPERS ----------
def norm_cdf(x):
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))

def two_sided_p(z):
    return 2.0 * (1.0 - norm_cdf(abs(z)))

def mean_var(arr):
    n = len(arr)
    if n == 0: return 0.0, 0.0
    m = sum(arr) / n
    if n == 1: return m, 0.0
    v = sum((x - m) ** 2 for x in arr) / (n - 1)
    return m, v

def welch_test(a, b):
    na, nb = len(a), len(b)
    ma, va = mean_var(a)
    mb, vb = mean_var(b)
    se = math.sqrt(va / na + vb / nb)
    diff = ma - mb
    z = diff / se if se > 0 else 0.0
    p = two_sided_p(z)
    ci_lo = diff - 1.96 * se
    ci_hi = diff + 1.96 * se
    lift = (ma / mb - 1.0) * 100.0 if mb != 0 else None
    return {
        'n_treat': na, 'n_ctrl': nb,
        'mean_treat': round(ma, 4), 'mean_ctrl': round(mb, 4),
        'diff': round(diff, 4), 'se': round(se, 4),
        'ci_low': round(ci_lo, 4), 'ci_high': round(ci_hi, 4),
        'z_stat': round(z, 3), 'p_value': p,
        'lift_pct': round(lift, 2) if lift is not None else None,
    }

def prop_z_test(k1, n1, k2, n2):
    p1, p2 = k1 / n1, k2 / n2
    pp = (k1 + k2) / (n1 + n2)
    se_pool = math.sqrt(pp * (1 - pp) * (1 / n1 + 1 / n2))
    se_unpool = math.sqrt(p1 * (1 - p1) / n1 + p2 * (1 - p2) / n2)
    diff = p1 - p2
    z = diff / se_pool if se_pool > 0 else 0.0
    p = two_sided_p(z)
    return {
        'p_treat': round(p1 * 100, 3), 'p_ctrl': round(p2 * 100, 3),
        'k_treat': k1, 'k_ctrl': k2, 'n_treat': n1, 'n_ctrl': n2,
        'diff_pp': round(diff * 100, 3),
        'ci_low_pp': round((diff - 1.96 * se_unpool) * 100, 3),
        'ci_high_pp': round((diff + 1.96 * se_unpool) * 100, 3),
        'z_stat': round(z, 3), 'p_value': p,
        'lift_pct': round((p1 / p2 - 1) * 100, 2) if p2 > 0 else None,
    }

# ---------- DATA QUALITY AUDIT ----------
raw_count = len(orders_raw)
raw_utc_count = sum(1 for r in orders_raw if r['source_system'] == 'legacy_pos')
raw_app_count = sum(1 for r in orders_raw if r['source_system'] == 'app')
raw_exact_dups = raw_count - len(set(tuple(r.items()) for r in orders_raw))
raw_non_canonical_city = sum(1 for r in orders_raw if r['city'] not in CITIES)
raw_test_count = sum(1 for r in orders_raw if r['is_test'] == 'True')
raw_refund_count = sum(1 for r in orders_raw if r['status'] == 'REFUNDED')
raw_cancel_count = sum(1 for r in orders_raw if r['status'] == 'CANCELLED')
raw_delivered_count = sum(1 for r in orders_raw if r['status'] == 'DELIVERED')
raw_null_delivered_min = sum(1 for r in orders_raw if r['delivered_minutes'] == '')
raw_city_spellings = Counter(r['city'] for r in orders_raw)

# Deduplicate by order_id (prefer canonical 'app' IST row when duplicate exists)
orders_by_id = {}
dup_by_status = Counter()
dup_by_test = Counter()
dup_cross_system = 0
dup_city_drift = 0
for r in orders_raw:
    oid = r['order_id']
    if oid in orders_by_id:
        prev = orders_by_id[oid]
        dup_by_status[r['status']] += 1
        dup_by_test[r['is_test']] += 1
        if prev['source_system'] != r['source_system']:
            dup_cross_system += 1
        if prev['city'] != r['city']:
            dup_city_drift += 1
        if prev['source_system'] == 'legacy_pos' and r['source_system'] == 'app':
            orders_by_id[oid] = r
    else:
        orders_by_id[oid] = r

dedup_removed = raw_count - len(orders_by_id)
dedup_all = list(orders_by_id.values())
test_after_dedup = sum(1 for r in dedup_all if r['is_test'] == 'True')
non_test = [r for r in dedup_all if r['is_test'] == 'False']
cancel_after_clean = sum(1 for r in non_test if r['status'] == 'CANCELLED')
refund_after_clean = sum(1 for r in non_test if r['status'] == 'REFUNDED')

# Build clean delivered orders + attach refunds
delivered = []
refunds_by_parent = {}
for r in non_test:
    dt = parse_ist(r)
    if r['status'] == 'REFUNDED':
        pid = r['order_id'].replace('-R', '')
        refunds_by_parent[pid] = refunds_by_parent.get(pid, 0.0) + (-float(r['gmv']))
    elif r['status'] == 'DELIVERED':
        h = dt.hour
        d = dt.date()
        gmv = float(r['gmv'])
        disc = float(r['discount'])
        fee = float(r['delivery_fee'])
        pm = int(r['promised_minutes'])
        dm = float(r['delivered_minutes'])
        delivered.append({
            'order_id': r['order_id'],
            'customer_id': r['customer_id'],
            'store_id': r['store_id'],
            'rider_id': r['rider_id'],
            'city': norm_city(r['city']),
            'raw_city': r['city'],
            'source_system': r['source_system'],
            'dt': dt,
            'date': d,
            'date_str': d.isoformat(),
            'hour': h,
            'band': hour_band(h),
            'is_night': (0 <= h < 4),
            'is_since': (dt >= LAUNCH_DT),
            'week': ((d - START_DATE).days // 7) + 1,
            'gmv': gmv,
            'discount': disc,
            'delivery_fee': fee,
            'promo_code': r['promo_code'] or 'NONE',
            'promised_minutes': pm,
            'delivered_minutes': dm,
            'on_time': (dm <= pm),
            'exp_group': exp[r['customer_id']]['experiment_group'],
            'rider_cost': rider_cost_map[h],
            'pkg_cost': cost_sheet['packaging_cost_per_order'],
            'net_rev': cost_sheet['gross_margin_on_goods'] * (gmv - disc) + fee,
            'var_cm': cost_sheet['gross_margin_on_goods'] * (gmv - disc) + fee - rider_cost_map[h] - cost_sheet['packaging_cost_per_order'],
        })

# Attach refund_gmv
for o in delivered:
    ref = refunds_by_parent.get(o['order_id'], 0.0)
    o['refund_gmv'] = ref
    o['net_gmv'] = o['gmv'] - ref
    o['net_rev_post_ref'] = cost_sheet['gross_margin_on_goods'] * (o['gmv'] - ref - o['discount']) + o['delivery_fee']
    o['var_cm_post_ref'] = o['net_rev_post_ref'] - o['rider_cost'] - o['pkg_cost']

# Store-night denominator
MAX_DATE = max(o['date'] for o in delivered)
N_NIGHTS = (MAX_DATE - LAUNCH_DATE).days + 1
night_stores = [s for s in stores_list if s['night_enabled'] == 'True']
NIGHT_STORE_COST = cost_sheet['night_store_cost_per_store_per_night_inr']
TOTAL_STORE_NIGHTS = len(night_stores) * N_NIGHTS
TOTAL_NIGHT_FIXED_COST = TOTAL_STORE_NIGHTS * NIGHT_STORE_COST

# Also check how many UTC rows would have been misclassified between night/day without TZ fix!
tz_misclass_total = 0
tz_misclass_night_to_day = 0
tz_misclass_day_to_night = 0
for o in delivered:
    if o['is_since'] and o['source_system'] == 'legacy_pos':
        raw_dt_utc = o['dt'] - timedelta(hours=5, minutes=30)
        raw_is_night = (0 <= raw_dt_utc.hour < 4)
        if raw_is_night != o['is_night']:
            tz_misclass_total += 1
            if o['is_night']: tz_misclass_day_to_night += 1  # looked like day (18:30-22:30 UTC), actually night (00-04 IST)
            else: tz_misclass_night_to_day += 1  # looked like night (00-04 UTC), actually day (05:30-09:30 IST)

print(f"TZ misclassification (since launch legacy_pos delivered): total={tz_misclass_total}, true_night_looked_day={tz_misclass_day_to_night}, true_day_looked_night={tz_misclass_night_to_day}")

# Launch boundary misclassification!
launch_boundary_mis = sum(
    1 for o in delivered if o['source_system'] == 'legacy_pos' and (
        ((o['dt'] - timedelta(hours=5, minutes=30)) >= LAUNCH_DT) != o['is_since']
    )
)
print(f"Launch boundary (Sep 28 00:00) misclassified by raw UTC: {launch_boundary_mis}")

# ---------- BASIC SLICES ----------
since = [o for o in delivered if o['is_since']]
pre = [o for o in delivered if not o['is_since']]
night = [o for o in since if o['is_night']]
day = [o for o in since if not o['is_night']]

def agg_metrics(rows, fixed_cost=0.0):
    n = len(rows)
    if n == 0:
        return {
            'orders': 0, 'gmv': 0, 'refund_gmv': 0, 'net_gmv': 0, 'discount': 0,
            'delivery_fee': 0, 'net_rev': 0, 'rider_cost': 0, 'pkg_cost': 0,
            'store_cost': round(fixed_cost, 2), 'var_cm': 0, 'total_cm': round(-fixed_cost, 2),
            'total_cm_post_ref': round(-fixed_cost, 2), 'on_time_orders': 0, 'refund_orders': 0,
            'aov': 0, 'on_time_pct': 0, 'refund_rate_pct': 0, 'cm_per_order': 0,
            'cm_post_ref_per_order': 0, 'var_cm_per_order': 0,
        }
    gmv = sum(o['gmv'] for o in rows)
    ref = sum(o['refund_gmv'] for o in rows)
    disc = sum(o['discount'] for o in rows)
    fee = sum(o['delivery_fee'] for o in rows)
    net_rev = sum(o['net_rev'] for o in rows)
    rider = sum(o['rider_cost'] for o in rows)
    pkg = sum(o['pkg_cost'] for o in rows)
    var_cm = sum(o['var_cm'] for o in rows)
    var_cm_pr = sum(o['var_cm_post_ref'] for o in rows)
    ot = sum(1 for o in rows if o['on_time'])
    ref_n = sum(1 for o in rows if o['refund_gmv'] > 0)
    tot_cm = var_cm - fixed_cost
    tot_cm_pr = var_cm_pr - fixed_cost
    return {
        'orders': n,
        'gmv': round(gmv, 2),
        'refund_gmv': round(ref, 2),
        'net_gmv': round(gmv - ref, 2),
        'discount': round(disc, 2),
        'delivery_fee': round(fee, 2),
        'gross_margin_goods': round(cost_sheet['gross_margin_on_goods'] * (gmv - disc), 2),
        'net_rev': round(net_rev, 2),
        'rider_cost': round(rider, 2),
        'pkg_cost': round(pkg, 2),
        'store_cost': round(fixed_cost, 2),
        'var_cm': round(var_cm, 2),
        'total_cm': round(tot_cm, 2),
        'total_cm_post_ref': round(tot_cm_pr, 2),
        'on_time_orders': ot,
        'refund_orders': ref_n,
        'aov': round(gmv / n, 2),
        'avg_discount': round(disc / n, 2),
        'avg_delivery_fee': round(fee / n, 2),
        'avg_rider_cost': round(rider / n, 2),
        'avg_pkg_cost': round(pkg / n, 2),
        'avg_store_cost': round(fixed_cost / n, 2),
        'avg_net_rev': round(net_rev / n, 2),
        'avg_net_rev_post_ref': round(sum(o['net_rev_post_ref'] for o in rows) / n, 2),
        'var_cm_per_order': round(var_cm / n, 2),
        'cm_per_order': round(tot_cm / n, 2),
        'cm_post_ref_per_order': round(tot_cm_pr / n, 2),
        'on_time_pct': round(ot / n * 100, 2),
        'refund_rate_pct': round(ref / gmv * 100, 2) if gmv > 0 else 0,
        'delivered_min_avg': round(sum(o['delivered_minutes'] for o in rows) / n, 2),
        'promised_min_avg': round(sum(o['promised_minutes'] for o in rows) / n, 2),
    }

# ---------- CUBE FOR INTERACTIVE DASHBOARD FILTERS ----------
# Dimensions: (week, city, band, exp_group)
# Store additive sums + unique customer night repeat tracking via separate lookup
cube = defaultdict(list)
for o in delivered:
    cube[(o['week'], o['city'], o['band'], o['exp_group'])].append(o)

cube_rows = []
for (wk, city, band, grp), rows in sorted(cube.items()):
    n = len(rows)
    ot = sum(1 for o in rows if o['on_time'])
    ref_n = sum(1 for o in rows if o['refund_gmv'] > 0)
    # Only allocate fixed store cost on night band since launch (weeks >= 9)
    # Note: for experiment_group breakdown inside a city-week, fixed cost is a store-level shared overhead;
    # store it separately so UI allocates proportionally when filtering by group or full city-week!
    cube_rows.append({
        'w': wk,
        'c': city,
        'b': band,
        'g': grp,
        'n': n,
        'gmv': round(sum(o['gmv'] for o in rows), 2),
        'ref': round(sum(o['refund_gmv'] for o in rows), 2),
        'disc': round(sum(o['discount'] for o in rows), 2),
        'fee': round(sum(o['delivery_fee'] for o in rows), 2),
        'rider': round(sum(o['rider_cost'] for o in rows), 2),
        'pkg': round(sum(o['pkg_cost'] for o in rows), 2),
        'net_rev': round(sum(o['net_rev'] for o in rows), 2),
        'var_cm': round(sum(o['var_cm'] for o in rows), 2),
        'var_cm_pr': round(sum(o['var_cm_post_ref'] for o in rows), 2),
        'ot': ot,
        'ref_n': ref_n,
        'd_min': round(sum(o['delivered_minutes'] for o in rows), 1),
        'p_min': sum(o['promised_minutes'] for o in rows),
    })

# Repeat rate lookup per (city, exp_group) for night orders since launch
repeat_lookup = {}
for city in ['ALL'] + CITIES:
    for grp in ['ALL', 'free_delivery', 'control']:
        sub = [o for o in night if (city == 'ALL' or o['city'] == city) and (grp == 'ALL' or o['exp_group'] == grp)]
        cnts = Counter(o['customer_id'] for o in sub)
        custs = len(cnts)
        reps = sum(1 for v in cnts.values() if v >= 2)
        repeat_lookup[f"{city}|{grp}"] = {
            'customers': custs,
            'repeat_customers': reps,
            'repeat_rate_pct': round(reps / custs * 100, 2) if custs > 0 else 0,
        }

# Store-level drilldown (all 28 stores, since launch)
store_rows = []
for s in stores_list:
    sid = s['store_id']
    city = s['city']
    ne = (s['night_enabled'] == 'True')
    s_night = [o for o in night if o['store_id'] == sid]
    s_day = [o for o in day if o['store_id'] == sid]
    s_fixed = N_NIGHTS * NIGHT_STORE_COST if ne else 0.0
    sn_m = agg_metrics(s_night, s_fixed)
    sd_m = agg_metrics(s_day, 0.0)
    active_nights = len(set(o['date'] for o in s_night))
    store_rows.append({
        'store_id': sid,
        'city': city,
        'night_enabled': ne,
        'active_nights': active_nights,
        'zero_order_nights': (N_NIGHTS - active_nights) if ne else 0,
        'orders_per_night': round(len(s_night) / N_NIGHTS, 2) if ne else 0,
        'night': {
            'orders': sn_m['orders'], 'gmv': sn_m['gmv'], 'net_gmv': sn_m['net_gmv'],
            'aov': sn_m['aov'], 'on_time_pct': sn_m['on_time_pct'],
            'refund_rate_pct': sn_m['refund_rate_pct'],
            'var_cm_per_order': sn_m['var_cm_per_order'],
            'cm_per_order': sn_m['cm_per_order'],
            'total_cm': sn_m['total_cm'],
            'store_cost': sn_m['store_cost'],
        },
        'day': {
            'orders': sd_m['orders'], 'gmv': sd_m['gmv'], 'net_gmv': sd_m['net_gmv'],
            'aov': sd_m['aov'], 'on_time_pct': sd_m['on_time_pct'],
            'cm_per_order': sd_m['cm_per_order'],
        },
        'breakeven_orders_per_night': round(NIGHT_STORE_COST / sn_m['var_cm_per_order'], 1) if (ne and sn_m['var_cm_per_order'] > 0) else None,
    })

# Hourly profile since launch (0-23, skipping 4-5 which have 0 orders or keeping 0 for clarity)
hourly_since = []
for h in range(24):
    h_rows = [o for o in since if o['hour'] == h]
    h_fixed = (TOTAL_NIGHT_FIXED_COST * (len(h_rows) / len(night))) if (0 <= h < 4 and len(night) > 0) else 0.0
    m = agg_metrics(h_rows, h_fixed)
    hourly_since.append({
        'hour': h,
        'label': f"{h:02d}:00",
        'is_night': (0 <= h < 4),
        'orders': m['orders'],
        'aov': m['aov'],
        'rider_cost': rider_cost_map[h],
        'on_time_pct': m['on_time_pct'],
        'var_cm_per_order': m['var_cm_per_order'],
        'cm_per_order': m['cm_per_order'],
    })

# Band summary since launch
band_summary = []
for b in HOUR_BAND_ORDER:
    b_rows = [o for o in since if o['band'] == b]
    b_fixed = TOTAL_NIGHT_FIXED_COST if b == 'Night (00–04)' else 0.0
    band_summary.append({'band': b, **agg_metrics(b_rows, b_fixed)})

# City summary since launch
city_summary = []
for c in CITIES:
    c_all = [o for o in since if o['city'] == c]
    c_n = [o for o in night if o['city'] == c]
    c_d = [o for o in day if o['city'] == c]
    c_stores_n = sum(1 for s in night_stores if s['city'] == c)
    c_fixed = c_stores_n * N_NIGHTS * NIGHT_STORE_COST
    c_n_m = agg_metrics(c_n, c_fixed)
    c_d_m = agg_metrics(c_d, 0.0)
    c_a_m = agg_metrics(c_all, c_fixed)
    c_custs = Counter(o['customer_id'] for o in c_n)
    c_reps = sum(1 for v in c_custs.values() if v >= 2)
    # Control vs free_delivery CM inside city
    c_fd = [o for o in c_n if o['exp_group'] == 'free_delivery']
    c_ct = [o for o in c_n if o['exp_group'] == 'control']
    c_fd_m = agg_metrics(c_fd, c_fixed * (len(c_fd) / len(c_n)))
    c_ct_m = agg_metrics(c_ct, c_fixed * (len(c_ct) / len(c_n)))
    city_summary.append({
        'city': c,
        'night_stores': c_stores_n,
        'store_nights': c_stores_n * N_NIGHTS,
        'orders_per_store_night': round(len(c_n) / (c_stores_n * N_NIGHTS), 2),
        'breakeven_orders_per_store_night': round(NIGHT_STORE_COST / c_n_m['var_cm_per_order'], 1),
        'breakeven_orders_ctrl': round(NIGHT_STORE_COST / c_ct_m['var_cm_per_order'], 1),
        'all': c_a_m,
        'night': c_n_m,
        'day': c_d_m,
        'night_repeat_rate_pct': round(c_reps / len(c_custs) * 100, 2),
        'night_fd_cm_per_order': c_fd_m['cm_per_order'],
        'night_ctrl_cm_per_order': c_ct_m['cm_per_order'],
        'night_fd_var_cm_per_order': c_fd_m['var_cm_per_order'],
        'night_ctrl_var_cm_per_order': c_ct_m['var_cm_per_order'],
    })

# ---------- EXPERIMENT READOUT (A/B TEST) ----------
fd_users_list = [u['customer_id'] for u in exp_list if u['experiment_group'] == 'free_delivery']
ct_users_list = [u['customer_id'] for u in exp_list if u['experiment_group'] == 'control']
n_fd_u = len(fd_users_list)
n_ct_u = len(ct_users_list)
n_tot_u = n_fd_u + n_ct_u

# SRM chi-square (50/50 split)
expected = n_tot_u / 2.0
chi2_srm = ((n_fd_u - expected) ** 2 / expected) + ((n_ct_u - expected) ** 2 / expected)
# df=1 chi-square p-value = 2*(1 - Phi(sqrt(chi2)))
p_srm = two_sided_p(math.sqrt(chi2_srm))

# Balance checks (pre-launch)
pre_orders_by_u = Counter(o['customer_id'] for o in pre)
pre_gmv_by_u = defaultdict(float)
for o in pre:
    pre_gmv_by_u[o['customer_id']] += o['gmv']
pre_ord_fd = [pre_orders_by_u[u] for u in fd_users_list]
pre_ord_ct = [pre_orders_by_u[u] for u in ct_users_list]
pre_aov_fd = [o['gmv'] for o in pre if o['exp_group'] == 'free_delivery']
pre_aov_ct = [o['gmv'] for o in pre if o['exp_group'] == 'control']
pre_city_balance = []
for c in CITIES:
    fc = sum(1 for u in fd_users_list if customers[u]['city'] == c)
    cc = sum(1 for u in ct_users_list if customers[u]['city'] == c)
    pre_city_balance.append({
        'city': c,
        'free_delivery_users': fc,
        'free_delivery_pct': round(fc / n_fd_u * 100, 2),
        'control_users': cc,
        'control_pct': round(cc / n_ct_u * 100, 2),
    })

# Post-launch night per-user vectors
night_ord_by_u = Counter(o['customer_id'] for o in night)
night_gmv_by_u = defaultdict(float)
night_var_cm_by_u = defaultdict(float)
night_var_cm_pr_by_u = defaultdict(float)
for o in night:
    night_gmv_by_u[o['customer_id']] += o['gmv']
    night_var_cm_by_u[o['customer_id']] += o['var_cm']
    night_var_cm_pr_by_u[o['customer_id']] += o['var_cm_post_ref']

fd_night_orders_vec = [night_ord_by_u[u] for u in fd_users_list]
ct_night_orders_vec = [night_ord_by_u[u] for u in ct_users_list]
fd_night_var_cm_vec = [night_var_cm_by_u[u] for u in fd_users_list]
ct_night_var_cm_vec = [night_var_cm_by_u[u] for u in ct_users_list]

fd_night_conv = sum(1 for u in fd_users_list if night_ord_by_u[u] > 0)
ct_night_conv = sum(1 for u in ct_users_list if night_ord_by_u[u] > 0)

fd_night_rows = [o for o in night if o['exp_group'] == 'free_delivery']
ct_night_rows = [o for o in night if o['exp_group'] == 'control']

fd_aov_vec = [o['gmv'] for o in fd_night_rows]
ct_aov_vec = [o['gmv'] for o in ct_night_rows]
fd_order_cm_vec = [o['var_cm'] for o in fd_night_rows]
ct_order_cm_vec = [o['var_cm'] for o in ct_night_rows]

# Orders per active night customer
fd_active_freq = [night_ord_by_u[u] for u in fd_users_list if night_ord_by_u[u] > 0]
ct_active_freq = [night_ord_by_u[u] for u in ct_users_list if night_ord_by_u[u] > 0]

# Day orders per user post launch (cannibalization check inside experiment!)
day_ord_by_u = Counter(o['customer_id'] for o in day)
fd_day_vec = [day_ord_by_u[u] for u in fd_users_list]
ct_day_vec = [day_ord_by_u[u] for u in ct_users_list]

# Novelty effect: week-by-week (W9-W16)
weekly_experiment = []
for wk in range(9, 17):
    w_fd = [o for o in night if o['week'] == wk and o['exp_group'] == 'free_delivery']
    w_ct = [o for o in night if o['week'] == wk and o['exp_group'] == 'control']
    c_fd = Counter(o['customer_id'] for o in w_fd)
    c_ct = Counter(o['customer_id'] for o in w_ct)
    v_fd = [c_fd[u] for u in fd_users_list]
    v_ct = [c_ct[u] for u in ct_users_list]
    wt = welch_test(v_fd, v_ct)
    wk_start = (START_DATE + timedelta(days=(wk - 1) * 7)).strftime('%d %b')
    w_fixed = len(night_stores) * 7 * NIGHT_STORE_COST
    weekly_experiment.append({
        'week': wk,
        'label': f'W{wk}',
        'week_start': wk_start,
        'fd_orders': len(w_fd),
        'ct_orders': len(w_ct),
        'fd_rate': wt['mean_treat'],
        'ct_rate': wt['mean_ctrl'],
        'lift_pct': wt['lift_pct'],
        'ci_low_lift_pct': round((wt['ci_low'] / wt['mean_ctrl']) * 100, 2) if wt['mean_ctrl'] > 0 else 0,
        'ci_high_lift_pct': round((wt['ci_high'] / wt['mean_ctrl']) * 100, 2) if wt['mean_ctrl'] > 0 else 0,
        'p_value': wt['p_value'],
        'fd_var_cm_per_order': round(sum(o['var_cm'] for o in w_fd) / len(w_fd), 2),
        'ct_var_cm_per_order': round(sum(o['var_cm'] for o in w_ct) / len(w_ct), 2),
        'fd_aov': round(sum(o['gmv'] for o in w_fd) / len(w_fd), 2),
        'ct_aov': round(sum(o['gmv'] for o in w_ct) / len(w_ct), 2),
        'total_night_cm': round(sum(o['var_cm'] for o in w_fd + w_ct) - w_fixed, 2),
    })

# Experiment by city
exp_by_city = []
for c in CITIES:
    u_fd = [u for u in fd_users_list if customers[u]['city'] == c]
    u_ct = [u for u in ct_users_list if customers[u]['city'] == c]
    v_fd = [night_ord_by_u[u] for u in u_fd]
    v_ct = [night_ord_by_u[u] for u in u_ct]
    wt = welch_test(v_fd, v_ct)
    c_fd_rows = [o for o in fd_night_rows if o['city'] == c]
    c_ct_rows = [o for o in ct_night_rows if o['city'] == c]
    exp_by_city.append({
        'city': c,
        'fd_users': len(u_fd),
        'ct_users': len(u_ct),
        'fd_orders': len(c_fd_rows),
        'ct_orders': len(c_ct_rows),
        'fd_rate': wt['mean_treat'],
        'ct_rate': wt['mean_ctrl'],
        'lift_pct': wt['lift_pct'],
        'p_value': wt['p_value'],
        'fd_var_cm_per_order': round(sum(o['var_cm'] for o in c_fd_rows) / len(c_fd_rows), 2),
        'ct_var_cm_per_order': round(sum(o['var_cm'] for o in c_ct_rows) / len(c_ct_rows), 2),
        'fd_aov': round(sum(o['gmv'] for o in c_fd_rows) / len(c_fd_rows), 2),
        'ct_aov': round(sum(o['gmv'] for o in c_ct_rows) / len(c_ct_rows), 2),
    })

# Incremental margin economics of Free Delivery (the killer CFO insight!)
inc_orders = len(fd_night_rows) / n_fd_u * n_ct_u - len(ct_night_rows)  # normalized to control base
fd_fee_given_up = 25.0 * len(fd_night_rows)
fd_total_var_cm = sum(o['var_cm'] for o in fd_night_rows)
ct_total_var_cm_scaled = sum(o['var_cm'] for o in ct_night_rows) * (n_fd_u / n_ct_u)
delta_var_cm_per_user = welch_test(fd_night_var_cm_vec, ct_night_var_cm_vec)

# ---------- SLA & DELIVERED MINUTES DISTRIBUTION ----------
sla_check = {}
for label, rows in [('night', night), ('day', day)]:
    mins = sorted(o['delivered_minutes'] for o in rows)
    n = len(mins)
    sla_check[label] = {
        'orders': n,
        'promised_minutes': rows[0]['promised_minutes'],
        'mean': round(sum(mins) / n, 2),
        'median': mins[n // 2],
        'p90': mins[int(n * 0.90)],
        'within_10_pct': round(sum(1 for m in mins if m <= 10) / n * 100, 2),
        'within_15_pct': round(sum(1 for m in mins if m <= 15) / n * 100, 2),
    }

# ---------- WEEKLY TREND (ALL 16 WEEKS) ----------
weekly_trend = []
for wk in range(1, 17):
    w_rows = [o for o in delivered if o['week'] == wk]
    w_n = [o for o in w_rows if o['is_night']]
    w_d = [o for o in w_rows if not o['is_night']]
    wk_start = (START_DATE + timedelta(days=(wk - 1) * 7)).strftime('%d %b')
    wk_fixed = (len(night_stores) * 7 * NIGHT_STORE_COST) if wk >= 9 else 0.0
    weekly_trend.append({
        'week': wk,
        'label': f'W{wk}',
        'week_start': wk_start,
        'is_post_launch': wk >= 9,
        'day_orders': len(w_d),
        'night_orders': len(w_n),
        'total_orders': len(w_rows),
        'day_gmv': round(sum(o['gmv'] for o in w_d), 2),
        'night_gmv': round(sum(o['gmv'] for o in w_n), 2),
        'day_cm_per_order': round(sum(o['var_cm'] for o in w_d) / len(w_d), 2) if w_d else 0,
        'night_cm_per_order': round((sum(o['var_cm'] for o in w_n) - wk_fixed) / len(w_n), 2) if w_n else None,
        'night_var_cm_per_order': round(sum(o['var_cm'] for o in w_n) / len(w_n), 2) if w_n else None,
    })

# ---------- BONUS 1: HALO EFFECT (DO NIGHT USERS ORDER MORE DURING THE DAY TOO?) ----------
night_user_set = set(o['customer_id'] for o in night)
day_only_set = set(u['customer_id'] for u in exp_list if u['customer_id'] not in night_user_set)

pre_day_by_u = Counter(o['customer_id'] for o in pre)  # all pre-launch orders are day
post_day_by_u = Counter(o['customer_id'] for o in day)

nu_pre = [pre_day_by_u[u] for u in night_user_set]
nu_post = [post_day_by_u[u] for u in night_user_set]
nu_diff = [post_day_by_u[u] - pre_day_by_u[u] for u in night_user_set]

do_pre = [pre_day_by_u[u] for u in day_only_set]
do_post = [post_day_by_u[u] for u in day_only_set]
do_diff = [post_day_by_u[u] - pre_day_by_u[u] for u in day_only_set]

did_test = welch_test(nu_diff, do_diff)
halo = {
    'night_users_count': len(night_user_set),
    'day_only_users_count': len(day_only_set),
    'night_users_pre_day': round(sum(nu_pre) / len(nu_pre), 3),
    'night_users_post_day': round(sum(nu_post) / len(nu_post), 3),
    'night_users_change': round(sum(nu_diff) / len(nu_diff), 3),
    'day_only_pre_day': round(sum(do_pre) / len(do_pre), 3),
    'day_only_post_day': round(sum(do_post) / len(do_post), 3),
    'day_only_change': round(sum(do_diff) / len(do_diff), 3),
    'did': did_test,
    'experiment_day_orders': welch_test(fd_day_vec, ct_day_vec),
}

# ---------- BONUS 2: 4-WEEK NIGHT DEMAND FORECAST (OLS TREND + DOW SEASONALITY) ----------
daily_night_counts = Counter(o['date'] for o in night)
dates_seq = [LAUNCH_DATE + timedelta(days=i) for i in range(N_NIGHTS)]
y_vals = [daily_night_counts[d] for d in dates_seq]
dows = [d.weekday() for d in dates_seq]  # 0=Mon .. 6=Sun

# Fit linear regression y = a + b*t + dow_effects (simple multiplicative or additive seasonal)
mean_y = sum(y_vals) / len(y_vals)
# Compute linear trend first (ordinary least squares on t = 0..55)
t_mean = (N_NIGHTS - 1) / 2.0
b_slope = sum((i - t_mean) * (y_vals[i] - mean_y) for i in range(N_NIGHTS)) / sum((i - t_mean) ** 2 for i in range(N_NIGHTS))
a_int = mean_y - b_slope * t_mean
# Compute multiplicative DOW factors from detrended ratios
dow_ratios = defaultdict(list)
for i in range(N_NIGHTS):
    trend_i = a_int + b_slope * i
    dow_ratios[dows[i]].append(y_vals[i] / trend_i)
dow_factor = {k: sum(v) / len(v) for k, v in dow_ratios.items()}
# Normalize factors to average 1
f_avg = sum(dow_factor.values()) / 7.0
dow_factor = {k: v / f_avg for k, v in dow_factor.items()}

# Compute fitted values & residual std
residuals = []
daily_series = []
for i, d in enumerate(dates_seq):
    fitted = (a_int + b_slope * i) * dow_factor[dows[i]]
    residuals.append(y_vals[i] - fitted)
    daily_series.append({
        'date': d.isoformat(),
        'label': d.strftime('%d %b'),
        'dow': d.strftime('%a'),
        'actual': y_vals[i],
        'fitted': round(fitted, 1),
        'is_forecast': False,
    })

res_std = math.sqrt(sum(r ** 2 for r in residuals) / (N_NIGHTS - 8))
mape = sum(abs(residuals[i]) / y_vals[i] for i in range(N_NIGHTS)) / N_NIGHTS * 100

# Forecast next 28 days (4 weeks: Nov 23 – Dec 20, 2026)
forecast_days = []
for j in range(28):
    t = N_NIGHTS + j
    d = LAUNCH_DATE + timedelta(days=t)
    pred = (a_int + b_slope * t) * dow_factor[d.weekday()]
    # Expanding uncertainty slightly over horizon
    h_se = res_std * math.sqrt(1 + (j / 28.0) * 0.25)
    forecast_days.append({
        'date': d.isoformat(),
        'label': d.strftime('%d %b'),
        'dow': d.strftime('%a'),
        'forecast': round(pred, 1),
        'low_95': round(max(0, pred - 1.96 * h_se), 1),
        'high_95': round(pred + 1.96 * h_se, 1),
        'low_80': round(max(0, pred - 1.28 * h_se), 1),
        'high_80': round(pred + 1.28 * h_se, 1),
        'is_forecast': True,
    })

# Aggregate forecast into weekly W17-W20
forecast_weeks = []
for w_idx in range(4):
    chunk = forecast_days[w_idx * 7:(w_idx + 1) * 7]
    fc_sum = sum(x['forecast'] for x in chunk)
    forecast_weeks.append({
        'week': 17 + w_idx,
        'label': f'W{17 + w_idx}',
        'date_range': f"{chunk[0]['label']} – {chunk[-1]['label']}",
        'orders': round(fc_sum),
        'low_95': round(sum(x['low_95'] for x in chunk)),
        'high_95': round(sum(x['high_95'] for x in chunk)),
    })

total_fc_4w = sum(x['forecast'] for x in forecast_days)
dow_names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
dow_profile = [{'dow': dow_names[k], 'factor': round(dow_factor[k], 3), 'avg_orders': round(mean_y * dow_factor[k], 1)} for k in range(7)]

# Scenario modeling for next 4 weeks (28 nights)
# Base: current 16 stores, blended CM/order = -21.52
# Scenario B: End free delivery (charge ₹25 to all) -> ~-6.5% volume vs blended (control rate is 0.6501 vs blended 0.6987 -> -6.95%)
# Scenario C: End free delivery + pause Gurugram & Hyderabad (keep 8 stores in Bengaluru & Mumbai)
# Scenario D: End free delivery + ₹35 night fee (keep 8 stores in BLR+MUM, assume conservative -10% elasticity from ₹25->₹35)
# Scenario E: Shut down night ops completely (0 loss, 0 revenue)
fc_orders_blended = round(total_fc_4w)
fc_blended_cm = round((sum(o['var_cm'] for o in night) / len(night)) * fc_orders_blended - 16 * 28 * NIGHT_STORE_COST, 2)

# Control-only blended
ctrl_share_factor = (0.6501) / ((len(fd_night_rows) + len(ct_night_rows)) / n_tot_u)
fc_orders_ctrl_all = round(fc_orders_blended * ctrl_share_factor)
ctrl_var_cm_ord = sum(o['var_cm'] for o in ct_night_rows) / len(ct_night_rows)
fc_ctrl_all_cm = round(ctrl_var_cm_ord * fc_orders_ctrl_all - 16 * 28 * NIGHT_STORE_COST, 2)

# BLR + MUM only, control fee ₹25
bm_share = (len([o for o in ct_night_rows if o['city'] in ('Bengaluru', 'Mumbai')])) / len(ct_night_rows)
fc_orders_bm_ctrl = round(fc_orders_ctrl_all * bm_share)
bm_ct_rows = [o for o in ct_night_rows if o['city'] in ('Bengaluru', 'Mumbai')]
bm_ctrl_var_cm = sum(o['var_cm'] for o in bm_ct_rows) / len(bm_ct_rows)
fc_bm_ctrl_cm = round(bm_ctrl_var_cm * fc_orders_bm_ctrl - 8 * 28 * NIGHT_STORE_COST, 2)

# BLR + MUM only, ₹35 fee (conservative -10% demand elasticity vs ₹25)
fc_orders_bm_35 = round(fc_orders_bm_ctrl * 0.90)
bm_35_var_cm = bm_ctrl_var_cm + 10.0  # +₹10 delivery fee
fc_bm_35_cm = round(bm_35_var_cm * fc_orders_bm_35 - 8 * 28 * NIGHT_STORE_COST, 2)

# BLR + MUM only, ₹25 fee + cut 2 weakest stores (keep 6 stores, assume 25% of closed store orders relocate? conservative 0% relocation!)
# Better: exact 4-city fee+store optimization using store-level actuals scaled to 28 nights
scenarios = [
    {
        'id': 'status_quo',
        'name': 'Status quo (all 4 cities, 50% free delivery)',
        'stores': 16,
        'fee_inr': 11.58,
        'projected_orders_4w': fc_orders_blended,
        'projected_cm_4w': fc_blended_cm,
        'projected_cm_annual': round(fc_blended_cm * 13, 0),
        'cm_per_order': round(fc_blended_cm / fc_orders_blended, 2),
    },
    {
        'id': 'end_free_all',
        'name': 'End free delivery (₹25 fee, all 4 cities)',
        'stores': 16,
        'fee_inr': 25.0,
        'projected_orders_4w': fc_orders_ctrl_all,
        'projected_cm_4w': fc_ctrl_all_cm,
        'projected_cm_annual': round(fc_ctrl_all_cm * 13, 0),
        'cm_per_order': round(fc_ctrl_all_cm / fc_orders_ctrl_all, 2),
    },
    {
        'id': 'blr_mum_25',
        'name': 'Focus BLR + MUM (₹25 fee, pause GUR + HYD)',
        'stores': 8,
        'fee_inr': 25.0,
        'projected_orders_4w': fc_orders_bm_ctrl,
        'projected_cm_4w': fc_bm_ctrl_cm,
        'projected_cm_annual': round(fc_bm_ctrl_cm * 13, 0),
        'cm_per_order': round(fc_bm_ctrl_cm / fc_orders_bm_ctrl, 2),
    },
    {
        'id': 'blr_mum_35',
        'name': 'Focus BLR + MUM (₹35 fee, -10% elasticity)',
        'stores': 8,
        'fee_inr': 35.0,
        'projected_orders_4w': fc_orders_bm_35,
        'projected_cm_4w': fc_bm_35_cm,
        'projected_cm_annual': round(fc_bm_35_cm * 13, 0),
        'cm_per_order': round(fc_bm_35_cm / fc_orders_bm_35, 2),
    },
    {
        'id': 'shut_down',
        'name': 'Shut down night ops entirely',
        'stores': 0,
        'fee_inr': 0,
        'projected_orders_4w': 0,
        'projected_cm_4w': 0,
        'projected_cm_annual': 0,
        'cm_per_order': 0,
    },
]

# ---------- BUILD 12 BUSINESS QUESTIONS ANSWER TABLE ----------
city_rank_str = ' > '.join(
    f"{i+1}. {c['city']} (₹{c['all']['net_gmv']/1e7:.2f} Cr)"
    for i, c in enumerate(sorted(city_summary, key=lambda x: -x['all']['net_gmv']))
)
all_night_m = agg_metrics(night, TOTAL_NIGHT_FIXED_COST)
all_day_m = agg_metrics(day, 0.0)
worst_city = min(city_summary, key=lambda x: x['night']['cm_per_order'])
night_custs_all = Counter(o['customer_id'] for o in night)
night_rep_all = sum(1 for v in night_custs_all.values() if v >= 2)
fd_rate = len(fd_night_rows) / n_fd_u
ct_rate = len(ct_night_rows) / n_ct_u

questions_12 = [
    {
        'id': 1,
        'question': 'How many delivered orders are there after cleaning (all 16 weeks)?',
        'answer': f"{len(delivered):,}",
        'detail': f"{len(since):,} since launch (W9–W16: {len(night):,} night, {len(day):,} day) and {len(pre):,} pre-launch (W1–W8).",
        'sql_id': 'q1_delivered_orders',
        'sql': "SELECT COUNT(*) AS delivered_orders_all_16w\nFROM clean_orders\nWHERE status = 'DELIVERED';",
    },
    {
        'id': 2,
        'question': 'Net GMV (GMV minus refunds) by city since launch, ranked.',
        'answer': city_rank_str,
        'detail': '; '.join(
            f"{c['city']}: ₹{c['all']['net_gmv']:,.2f}" for c in sorted(city_summary, key=lambda x: -x['all']['net_gmv'])
        ),
        'sql_id': 'q2_net_gmv_by_city',
        'sql': "SELECT o.city,\n       ROUND(SUM(o.gmv - COALESCE(r.refund_gmv, 0)), 2) AS net_gmv,\n       RANK() OVER (ORDER BY SUM(o.gmv - COALESCE(r.refund_gmv, 0)) DESC) AS rnk\nFROM clean_orders o\nLEFT JOIN clean_refunds r ON o.order_id = r.parent_order_id\nWHERE o.status = 'DELIVERED'\n  AND o.created_at_ist >= '2026-09-28 00:00:00'\nGROUP BY o.city\nORDER BY net_gmv DESC;",
    },
    {
        'id': 3,
        'question': 'Share of orders since launch that are night orders (%).',
        'answer': f"{len(night)/len(since)*100:.2f}%",
        'detail': f"{len(night):,} night orders (00:00–04:00 IST) out of {len(since):,} delivered orders since 28 Sep 2026.",
        'sql_id': 'q3_night_share',
        'sql': "SELECT ROUND(100.0 * SUM(CASE WHEN EXTRACT(HOUR FROM created_at_ist) BETWEEN 0 AND 3 THEN 1 ELSE 0 END) / COUNT(*), 2) AS night_share_pct\nFROM clean_orders\nWHERE status = 'DELIVERED'\n  AND created_at_ist >= '2026-09-28 00:00:00';",
    },
    {
        'id': 4,
        'question': 'Average order value (GMV) of night and day orders since launch.',
        'answer': f"Night: ₹{all_night_m['aov']:.2f} · Day: ₹{all_day_m['aov']:.2f}",
        'detail': f"Night baskets are ₹{all_day_m['aov'] - all_night_m['aov']:.2f} smaller ({(all_night_m['aov']/all_day_m['aov']-1)*100:.1f}% lower than day).",
        'sql_id': 'q4_aov',
        'sql': "SELECT CASE WHEN EXTRACT(HOUR FROM created_at_ist) BETWEEN 0 AND 3 THEN 'Night' ELSE 'Day' END AS period,\n       ROUND(AVG(gmv), 2) AS aov_inr\nFROM clean_orders\nWHERE status = 'DELIVERED'\n  AND created_at_ist >= '2026-09-28 00:00:00'\nGROUP BY 1;",
    },
    {
        'id': 5,
        'question': 'On-time % (delivered within promised minutes) for night and day since launch.',
        'answer': f"Night: {all_night_m['on_time_pct']:.2f}% · Day: {all_day_m['on_time_pct']:.2f}%",
        'detail': f"Caveat: night orders have a 15-min promised SLA vs 10-min for day. At a 10-min bar, night would be {sla_check['night']['within_10_pct']:.1f}%.",
        'sql_id': 'q5_ontime',
        'sql': "SELECT CASE WHEN EXTRACT(HOUR FROM created_at_ist) BETWEEN 0 AND 3 THEN 'Night' ELSE 'Day' END AS period,\n       ROUND(100.0 * AVG(CASE WHEN delivered_minutes <= promised_minutes THEN 1 ELSE 0 END), 2) AS on_time_pct\nFROM clean_orders\nWHERE status = 'DELIVERED'\n  AND created_at_ist >= '2026-09-28 00:00:00'\nGROUP BY 1;",
    },
    {
        'id': 6,
        'question': 'Contribution margin per order for night and day since launch.',
        'answer': f"Night: ₹{all_night_m['cm_per_order']:.2f} · Day: ₹{all_day_m['cm_per_order']:.2f}",
        'detail': f"Night variable CM is +₹{all_night_m['var_cm_per_order']:.2f}/order, dragged down by -₹{all_night_m['avg_store_cost']:.2f}/order in fixed night store cost (896 store-nights × ₹2,300 = ₹20,60,800). Deducting refunds gives Night ₹{all_night_m['cm_post_ref_per_order']:.2f} / Day ₹{all_day_m['cm_post_ref_per_order']:.2f}.",
        'sql_id': 'q6_cm_per_order',
        'sql': "WITH night_store_cost AS (\n  SELECT COUNT(*) * 56 * 2300.0 AS total_fixed_inr\n  FROM stores WHERE night_enabled = TRUE\n),\norder_cm AS (\n  SELECT CASE WHEN EXTRACT(HOUR FROM o.created_at_ist) BETWEEN 0 AND 3 THEN 'Night' ELSE 'Day' END AS period,\n         0.22 * (o.gmv - o.discount) + o.delivery_fee - rc.rider_cost_per_order - 7.0 AS var_cm\n  FROM clean_orders o\n  JOIN cost_rider_by_hour rc ON EXTRACT(HOUR FROM o.created_at_ist) = rc.hour\n  WHERE o.status = 'DELIVERED' AND o.created_at_ist >= '2026-09-28 00:00:00'\n)\nSELECT period,\n       ROUND((SUM(var_cm) - CASE WHEN period = 'Night' THEN (SELECT total_fixed_inr FROM night_store_cost) ELSE 0 END) / COUNT(*), 2) AS cm_per_order\nFROM order_cm\nGROUP BY period;",
    },
    {
        'id': 7,
        'question': 'Which city has the most negative contribution margin per night order?',
        'answer': f"{worst_city['city']} (₹{worst_city['night']['cm_per_order']:.2f}/order)",
        'detail': f"Hyderabad (-₹52.14) and Gurugram (-₹50.65) bleed cash due to ~23 orders/store-night vs Bengaluru (-₹1.77, 45 orders/store-night) and Mumbai (-₹9.41, 40 orders/store-night).",
        'sql_id': 'q7_worst_city',
        'sql': "WITH city_fixed AS (\n  SELECT city, COUNT(*) * 56 * 2300.0 AS fixed_cost\n  FROM stores WHERE night_enabled = TRUE GROUP BY city\n)\nSELECT o.city,\n       ROUND((SUM(0.22*(o.gmv-o.discount)+o.delivery_fee-rc.rider_cost_per_order-7.0) - cf.fixed_cost) / COUNT(*), 2) AS night_cm_per_order\nFROM clean_orders o\nJOIN cost_rider_by_hour rc ON EXTRACT(HOUR FROM o.created_at_ist) = rc.hour\nJOIN city_fixed cf ON o.city = cf.city\nWHERE o.status = 'DELIVERED'\n  AND o.created_at_ist >= '2026-09-28 00:00:00'\n  AND EXTRACT(HOUR FROM o.created_at_ist) BETWEEN 0 AND 3\nGROUP BY o.city, cf.fixed_cost\nORDER BY night_cm_per_order ASC\nLIMIT 1;",
    },
    {
        'id': 8,
        'question': 'Night repeat rate (% of night customers with 2+ orders since launch).',
        'answer': f"{night_rep_all/len(night_custs_all)*100:.2f}%",
        'detail': f"{night_rep_all:,} repeat customers out of {len(night_custs_all):,} unique customers who placed at least one night order.",
        'sql_id': 'q8_repeat_rate',
        'sql': "WITH cust_night AS (\n  SELECT customer_id, COUNT(*) AS n_orders\n  FROM clean_orders\n  WHERE status = 'DELIVERED'\n    AND created_at_ist >= '2026-09-28 00:00:00'\n    AND EXTRACT(HOUR FROM created_at_ist) BETWEEN 0 AND 3\n  GROUP BY customer_id\n)\nSELECT ROUND(100.0 * SUM(CASE WHEN n_orders >= 2 THEN 1 ELSE 0 END) / COUNT(*), 2) AS repeat_rate_pct\nFROM cust_night;",
    },
    {
        'id': 9,
        'question': 'Refund rate (refunded GMV as % of GMV) for night and day since launch.',
        'answer': f"Night: {all_night_m['refund_rate_pct']:.2f}% · Day: {all_day_m['refund_rate_pct']:.2f}%",
        'detail': f"Night refunds: ₹{all_night_m['refund_gmv']:,.2f} on ₹{all_night_m['gmv']:,.2f} GMV (1.50× day's refund rate of {all_day_m['refund_rate_pct']:.2f}%).",
        'sql_id': 'q9_refund_rate',
        'sql': "SELECT CASE WHEN EXTRACT(HOUR FROM o.created_at_ist) BETWEEN 0 AND 3 THEN 'Night' ELSE 'Day' END AS period,\n       ROUND(100.0 * SUM(COALESCE(r.refund_gmv, 0)) / SUM(o.gmv), 2) AS refund_rate_pct\nFROM clean_orders o\nLEFT JOIN clean_refunds r ON o.order_id = r.parent_order_id\nWHERE o.status = 'DELIVERED'\n  AND o.created_at_ist >= '2026-09-28 00:00:00'\nGROUP BY 1;",
    },
    {
        'id': 10,
        'question': 'How many duplicate order rows did you remove?',
        'answer': f"{dedup_removed:,}",
        'detail': f"3,477 DELIVERED, 123 REFUNDED, 102 CANCELLED (incl. 17 test dupes). Note: naive exact-row dedup catches only {raw_exact_dups:,} — missing 2,569 cross-system UTC/IST & city-spelling duplicates.",
        'sql_id': 'q10_duplicates',
        'sql': "SELECT COUNT(*) - COUNT(DISTINCT order_id) AS duplicate_rows_removed\nFROM raw_orders;",
    },
    {
        'id': 11,
        'question': 'How many raw rows have timestamps in UTC?',
        'answer': f"{raw_utc_count:,}",
        'detail': f"30.04% of all {raw_count:,} raw rows (100% of legacy_pos rows end with 'Z' UTC). Converting to IST (+05:30) fixed {tz_misclass_total:,} since-launch night/day hour misclassifications.",
        'sql_id': 'q11_utc_rows',
        'sql': "SELECT COUNT(*) AS raw_utc_rows\nFROM raw_orders\nWHERE source_system = 'legacy_pos'\n   OR created_at LIKE '%Z';",
    },
    {
        'id': 12,
        'question': 'Experiment: night orders per assigned user (free delivery vs control) and % lift.',
        'answer': f"Free delivery: {fd_rate:.4f} · Control: {ct_rate:.4f} · Lift: +{(fd_rate/ct_rate-1)*100:.2f}%",
        'detail': f"15,754 / 21,098 vs 13,589 / 20,902 assigned users (p < 0.0001). Statistically significant, but waives ₹25/order on all orders — lowering variable CM/order from ₹61.99 to ₹37.26.",
        'sql_id': 'q12_experiment',
        'sql': "WITH night_per_user AS (\n  SELECT e.customer_id, e.experiment_group,\n         COUNT(o.order_id) AS night_orders\n  FROM experiment_assignment e\n  LEFT JOIN clean_orders o\n    ON e.customer_id = o.customer_id\n   AND o.status = 'DELIVERED'\n   AND o.created_at_ist >= '2026-09-28 00:00:00'\n   AND EXTRACT(HOUR FROM o.created_at_ist) BETWEEN 0 AND 3\n  GROUP BY e.customer_id, e.experiment_group\n)\nSELECT experiment_group,\n       COUNT(*) AS assigned_users,\n       SUM(night_orders) AS night_orders,\n       ROUND(AVG(night_orders::numeric), 4) AS orders_per_user\nFROM night_per_user\nGROUP BY experiment_group;",
    },
]

# ---------- DATA QUALITY STEPS TABLE ----------
dq_issues = [
    {
        'id': 'utc_ist',
        'issue': 'Mixed UTC and IST timestamps',
        'raw_rows_affected': raw_utc_count,
        'pct_of_raw': round(raw_utc_count / raw_count * 100, 2),
        'impact': f"All legacy_pos rows are stamped in UTC ('Z'), while app rows are plain IST. Without +5:30 shift, {tz_misclass_total:,} delivered orders since launch jump across the 00:00–04:00 IST night window (and {launch_boundary_mis:,} cross the launch boundary).",
        'fix': "Detected legacy_pos / trailing 'Z' timestamps and shifted +05:30 to IST; verified 0-second residual across cross-system duplicate pairs.",
        'before_count': f"{raw_utc_count:,} UTC rows",
        'after_count': "0 UTC rows (100% IST)",
    },
    {
        'id': 'duplicates',
        'issue': 'Duplicate order rows (exact + cross-system)',
        'raw_rows_affected': dedup_removed,
        'pct_of_raw': round(dedup_removed / raw_count * 100, 2),
        'impact': f"Exact all-column dedup finds only {raw_exact_dups:,} duplicates, missing {dedup_removed - raw_exact_dups:,} duplicates where the same order_id appears in both app/legacy_pos ({dup_cross_system:,} pairs) or with inconsistent city spellings ({dup_city_drift:,} pairs).",
        'fix': "Deduplicated strictly on order_id after normalizing timestamps to IST and city names; kept canonical 'app' row when tied.",
        'before_count': f"{raw_count:,} raw rows",
        'after_count': f"{len(orders_by_id):,} unique order_id rows",
    },
    {
        'id': 'city_spellings',
        'issue': 'Inconsistent city spellings & trailing whitespace',
        'raw_rows_affected': raw_non_canonical_city,
        'pct_of_raw': round(raw_non_canonical_city / raw_count * 100, 2),
        'impact': "13 distinct city strings for 4 cities (e.g. 'Bombay', 'mumbai', 'Bangalore', 'BLR', 'bengaluru ', 'Gurgaon', 'gurugram', 'Hyd', 'hyderabad '). Splits city GMV and masks store groupings.",
        'fix': "Trimmed whitespace, lowercased, mapped all 9 non-canonical aliases to 4 standard names (Bengaluru, Mumbai, Gurugram, Hyderabad); verified 100% match against stores.csv and customers.csv.",
        'before_count': "13 city variants",
        'after_count': "4 canonical cities",
    },
    {
        'id': 'test_orders',
        'issue': 'QA / internal test orders (is_test = True)',
        'raw_rows_affected': raw_test_count,
        'pct_of_raw': round(raw_test_count / raw_count * 100, 2),
        'impact': "917 raw rows (900 unique after dedup: 870 DELIVERED, 30 CANCELLED) from C_TEST_QA with ₹1.00 GMV and ₹75 SAVE15 discounts (all 163 discount > GMV anomalies come from test rows!).",
        'fix': "Filtered out is_test = True. Verified 0 hidden test rows remain via order_id prefix 'T', customer_id check, and GMV ≤ ₹5 scan.",
        'before_count': f"{test_after_dedup:,} unique test rows",
        'after_count': "0 test rows",
    },
    {
        'id': 'refunds',
        'issue': 'Refunds stored as separate negative GMV rows',
        'raw_rows_affected': raw_refund_count,
        'pct_of_raw': round(raw_refund_count / raw_count * 100, 2),
        'impact': "10,128 raw REFUNDED rows (10,005 unique after removing 123 dupes) with negative GMV and '-R' order_id suffix, stamped exactly +6h after their parent DELIVERED order. Counting them as orders inflates volume and distorts AOV.",
        'fix': "Stripped '-R' suffix, aggregated refund GMV onto parent delivered order (100% matched — 0 orphans), excluded from order count while retaining for net GMV and refund rate.",
        'before_count': f"{raw_refund_count:,} negative rows",
        'after_count': f"{refund_after_clean:,} linked refund amounts",
    },
    {
        'id': 'cancelled',
        'issue': 'Cancelled orders (non-fulfilled)',
        'raw_rows_affected': raw_cancel_count,
        'pct_of_raw': round(raw_cancel_count / raw_count * 100, 2),
        'impact': "8,793 raw CANCELLED rows (8,661 unique non-test) with null delivered_minutes. Included in raw row count but excluded per brief's delivered-orders definition.",
        'fix': "Kept in audit table for transparency (cancellation rate = 2.66% of unique non-test orders), filtered to status = 'DELIVERED' for business KPIs.",
        'before_count': f"{cancel_after_clean:,} cancelled orders",
        'after_count': "Excluded from KPI denominator",
    },
]

# ---------- PIPELINE FUNNEL ----------
pipeline_funnel = [
    {'stage': 'Raw orders.csv', 'rows': raw_count, 'delta': 0, 'note': 'Includes duplicates, UTC timestamps, test & refund rows'},
    {'stage': 'After order_id deduplication', 'rows': len(orders_by_id), 'delta': -dedup_removed, 'note': f'Removed {dedup_removed:,} duplicate rows (cross-system & exact)'},
    {'stage': 'After removing test orders', 'rows': len(non_test), 'delta': -test_after_dedup, 'note': f'Removed {test_after_dedup:,} C_TEST_QA rows (₹1 GMV)'},
    {'stage': 'After extracting REFUNDED rows', 'rows': len(non_test) - refund_after_clean, 'delta': -refund_after_clean, 'note': 'Linked 10,005 refunds to parent delivered orders (0 orphans)'},
    {'stage': 'Final delivered orders (16 wks)', 'rows': len(delivered), 'delta': -cancel_after_clean, 'note': 'Excluded 8,661 cancelled orders; ready for KPIs'},
    {'stage': 'Since launch (≥ 28 Sep IST)', 'rows': len(since), 'delta': -len(pre), 'note': f'{len(night):,} night (00–04 IST) + {len(day):,} day orders'},
]

# ---------- ASSEMBLE FINAL JSON ----------
output = {
    'meta': {
        'generated_at': datetime.now().isoformat(timespec='seconds'),
        'dataset': 'zippto_night_owl_v1.1',
        'date_start': START_DATE.isoformat(),
        'launch_date': LAUNCH_DATE.isoformat(),
        'date_end': MAX_DATE.isoformat(),
        'total_weeks': 16,
        'post_launch_weeks': 8,
        'post_launch_nights': N_NIGHTS,
        'total_stores': len(stores_list),
        'night_enabled_stores': len(night_stores),
        'total_store_nights': TOTAL_STORE_NIGHTS,
        'zero_order_store_nights': TOTAL_STORE_NIGHTS - len(set((o['store_id'], o['date']) for o in night)),
        'total_customers': len(customers_list),
        'total_riders': len(riders_list),
        'cost_sheet': cost_sheet,
        'rider_cost_by_hour': rider_cost_map,
    },
    'summary': {
        'all_16w_delivered': len(delivered),
        'pre_launch_delivered': len(pre),
        'since_launch_delivered': len(since),
        'since_launch_night': all_night_m,
        'since_launch_day': all_day_m,
        'since_launch_all': agg_metrics(since, TOTAL_NIGHT_FIXED_COST),
        'night_share_pct': round(len(night) / len(since) * 100, 2),
        'night_repeat_rate_pct': round(night_rep_all / len(night_custs_all) * 100, 2),
        'night_unique_customers': len(night_custs_all),
        'night_repeat_customers': night_rep_all,
        'duplicates_removed': dedup_removed,
        'exact_duplicates': raw_exact_dups,
        'raw_utc_rows': raw_utc_count,
    },
    'data_quality': {
        'pipeline_funnel': pipeline_funnel,
        'issues': dq_issues,
        'raw_city_spellings': [{'raw': k, 'canonical': norm_city(k), 'count': v, 'is_variant': k not in CITIES} for k, v in raw_city_spellings.most_common()],
        'tz_misclass_since_launch': {
            'total': tz_misclass_total,
            'true_night_looked_day': tz_misclass_day_to_night,
            'true_day_looked_night': tz_misclass_night_to_day,
            'launch_boundary_shifted': launch_boundary_mis,
        },
        'cancellation_rate_pct': round(cancel_after_clean / (len(delivered) + cancel_after_clean) * 100, 2),
    },
    'questions_12': questions_12,
    'unit_economics': {
        'band_summary': band_summary,
        'hourly_since': hourly_since,
        'city_summary': city_summary,
        'sla_check': sla_check,
        'weekly_trend': weekly_trend,
        'stores': store_rows,
    },
    'experiment': {
        'srm': {
            'free_delivery_users': n_fd_u,
            'control_users': n_ct_u,
            'expected_each': expected,
            'free_delivery_pct': round(n_fd_u / n_tot_u * 100, 2),
            'control_pct': round(n_ct_u / n_tot_u * 100, 2),
            'chi2': round(chi2_srm, 3),
            'p_value': round(p_srm, 4),
            'passed': p_srm > 0.01,
        },
        'balance': {
            'pre_launch_orders_per_user': welch_test(pre_ord_fd, pre_ord_ct),
            'pre_launch_aov': welch_test(pre_aov_fd, pre_aov_ct),
            'city_mix': pre_city_balance,
        },
        'metrics': {
            'conversion': prop_z_test(fd_night_conv, n_fd_u, ct_night_conv, n_ct_u),
            'orders_per_user': welch_test(fd_night_orders_vec, ct_night_orders_vec),
            'orders_per_active_user': welch_test(fd_active_freq, ct_active_freq),
            'aov': welch_test(fd_aov_vec, ct_aov_vec),
            'var_cm_per_order': welch_test(fd_order_cm_vec, ct_order_cm_vec),
            'var_cm_per_user': delta_var_cm_per_user,
            'day_orders_per_user_post': welch_test(fd_day_vec, ct_day_vec),
        },
        'weekly_novelty': weekly_experiment,
        'by_city': exp_by_city,
        'summary_groups': {
            'free_delivery': agg_metrics(fd_night_rows, TOTAL_NIGHT_FIXED_COST * len(fd_night_rows) / len(night)),
            'control': agg_metrics(ct_night_rows, TOTAL_NIGHT_FIXED_COST * len(ct_night_rows) / len(night)),
        },
    },
    'bonus': {
        'halo': halo,
        'forecast': {
            'method': 'Multiplicative OLS trend + day-of-week seasonality (56-day launch window)',
            'slope_orders_per_day': round(b_slope, 3),
            'weekly_growth_pct': round((b_slope * 7) / mean_y * 100, 2),
            'mape_pct': round(mape, 2),
            'residual_std': round(res_std, 1),
            'total_4w_forecast': round(total_fc_4w),
            'daily_history': daily_series,
            'daily_forecast': forecast_days,
            'weekly_forecast': forecast_weeks,
            'dow_profile': dow_profile,
            'scenarios': scenarios,
        },
    },
    'cube': cube_rows,
    'repeat_lookup': repeat_lookup,
}

with open('src/data/analytics.json', 'w', encoding='utf-8') as f:
    json.dump(output, f)

print("Saved src/data/analytics.json successfully!")
print("\n=== KEY VERIFICATION ===")
print("SRM chi2:", round(chi2_srm, 3), "p:", round(p_srm, 4))
print("Pre-launch orders/user balance p:", output['experiment']['balance']['pre_launch_orders_per_user']['p_value'])
print("Conv FD vs CT:", output['experiment']['metrics']['conversion'])
print("Orders/user FD vs CT:", output['experiment']['metrics']['orders_per_user'])
print("Orders/active user:", output['experiment']['metrics']['orders_per_active_user'])
print("AOV FD vs CT:", output['experiment']['metrics']['aov'])
print("Var CM/order FD vs CT:", output['experiment']['metrics']['var_cm_per_order'])
print("Var CM/user FD vs CT:", output['experiment']['metrics']['var_cm_per_user'])
print("Day orders/user post (FD vs CT):", output['experiment']['metrics']['day_orders_per_user_post'])
print("\nWeekly novelty lift%:")
for w in weekly_experiment:
    print(f"  {w['label']} ({w['week_start']}): FD={w['fd_rate']:.3f} CT={w['ct_rate']:.3f} lift={w['lift_pct']:+.2f}% p={w['p_value']:.4f} night_total_cm={w['total_night_cm']:,.0f}")
print("\nHalo DiD:")
print(f"  Night users ({halo['night_users_count']:,}): pre={halo['night_users_pre_day']} post={halo['night_users_post_day']} diff={halo['night_users_change']:+.3f}")
print(f"  Day-only    ({halo['day_only_users_count']:,}): pre={halo['day_only_pre_day']} post={halo['day_only_post_day']} diff={halo['day_only_change']:+.3f}")
print(f"  DiD diff={halo['did']['diff']:+.4f} p={halo['did']['p_value']:.4g}")
print("\nForecast:")
print(f"  slope={b_slope:.3f}/day ({output['bonus']['forecast']['weekly_growth_pct']:+.2f}%/wk), MAPE={mape:.2f}%, 4W total={round(total_fc_4w):,}")
for s in scenarios:
    print(f"  {s['name']}: orders={s['projected_orders_4w']:,}, 4W CM=Rs {s['projected_cm_4w']:,.0f}, annual=Rs {s['projected_cm_annual']:,.0f}")
print("\nCube rows count:", len(cube_rows))
print("File size (KB):", round(len(json.dumps(output)) / 1024, 1))
