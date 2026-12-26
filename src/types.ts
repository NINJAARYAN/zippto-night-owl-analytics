export type SectionId =
  | 'overview'
  | 'cfo-memo'
  | 'unit-economics'
  | 'experiment'
  | 'questions'
  | 'data-quality'
  | 'forecast'
  | 'ai-judgment'
  | 'ask-data';

export interface CubeRow {
  w: number;
  c: string;
  b: string;
  g: string;
  n: number;
  gmv: number;
  ref: number;
  disc: number;
  fee: number;
  rider: number;
  pkg: number;
  net_rev: number;
  var_cm: number;
  var_cm_pr: number;
  ot: number;
  ref_n: number;
  d_min: number;
  p_min: number;
}

export interface AggMetrics {
  orders: number;
  gmv: number;
  refund_gmv: number;
  net_gmv: number;
  discount: number;
  delivery_fee: number;
  gross_margin_goods?: number;
  net_rev: number;
  rider_cost: number;
  pkg_cost: number;
  store_cost: number;
  var_cm: number;
  total_cm: number;
  total_cm_post_ref: number;
  on_time_orders: number;
  refund_orders: number;
  aov: number;
  avg_discount?: number;
  avg_delivery_fee?: number;
  avg_rider_cost?: number;
  avg_pkg_cost?: number;
  avg_store_cost?: number;
  avg_net_rev?: number;
  avg_net_rev_post_ref?: number;
  var_cm_per_order: number;
  cm_per_order: number;
  cm_post_ref_per_order: number;
  on_time_pct: number;
  refund_rate_pct: number;
  delivered_min_avg?: number;
  promised_min_avg?: number;
}

export interface CitySummary {
  city: string;
  night_stores: number;
  store_nights: number;
  orders_per_store_night: number;
  breakeven_orders_per_store_night: number;
  breakeven_orders_ctrl: number;
  all: AggMetrics;
  night: AggMetrics;
  day: AggMetrics;
  night_repeat_rate_pct: number;
  night_fd_cm_per_order: number;
  night_ctrl_cm_per_order: number;
  night_fd_var_cm_per_order: number;
  night_ctrl_var_cm_per_order: number;
}

export interface StoreRow {
  store_id: string;
  city: string;
  night_enabled: boolean;
  active_nights: number;
  zero_order_nights: number;
  orders_per_night: number;
  night: {
    orders: number;
    gmv: number;
    net_gmv: number;
    aov: number;
    on_time_pct: number;
    refund_rate_pct: number;
    var_cm_per_order: number;
    cm_per_order: number;
    total_cm: number;
    store_cost: number;
  };
  day: {
    orders: number;
    gmv: number;
    net_gmv: number;
    aov: number;
    on_time_pct: number;
    cm_per_order: number;
  };
  breakeven_orders_per_night: number | null;
}

export interface WelchTestResult {
  n_treat: number;
  n_ctrl: number;
  mean_treat: number;
  mean_ctrl: number;
  diff: number;
  se: number;
  ci_low: number;
  ci_high: number;
  z_stat: number;
  p_value: number;
  lift_pct: number | null;
}

export interface PropZTestResult {
  p_treat: number;
  p_ctrl: number;
  k_treat: number;
  k_ctrl: number;
  n_treat: number;
  n_ctrl: number;
  diff_pp: number;
  ci_low_pp: number;
  ci_high_pp: number;
  z_stat: number;
  p_value: number;
  lift_pct: number | null;
}

export interface AnalyticsData {
  meta: {
    generated_at: string;
    dataset: string;
    date_start: string;
    launch_date: string;
    date_end: string;
    total_weeks: number;
    post_launch_weeks: number;
    post_launch_nights: number;
    total_stores: number;
    night_enabled_stores: number;
    total_store_nights: number;
    zero_order_store_nights: number;
    total_customers: number;
    total_riders: number;
    cost_sheet: {
      gross_margin_on_goods: number;
      packaging_cost_per_order: number;
      night_store_cost_per_store_per_night_inr: number;
      notes: string;
    };
    rider_cost_by_hour: Record<string, number>;
  };
  summary: {
    all_16w_delivered: number;
    pre_launch_delivered: number;
    since_launch_delivered: number;
    since_launch_night: AggMetrics;
    since_launch_day: AggMetrics;
    since_launch_all: AggMetrics;
    night_share_pct: number;
    night_repeat_rate_pct: number;
    night_unique_customers: number;
    night_repeat_customers: number;
    duplicates_removed: number;
    exact_duplicates: number;
    raw_utc_rows: number;
  };
  data_quality: {
    pipeline_funnel: Array<{ stage: string; rows: number; delta: number; note: string }>;
    issues: Array<{
      id: string;
      issue: string;
      raw_rows_affected: number;
      pct_of_raw: number;
      impact: string;
      fix: string;
      before_count: string;
      after_count: string;
    }>;
    raw_city_spellings: Array<{ raw: string; canonical: string; count: number; is_variant: boolean }>;
    tz_misclass_since_launch: {
      total: number;
      true_night_looked_day: number;
      true_day_looked_night: number;
      launch_boundary_shifted: number;
    };
    cancellation_rate_pct: number;
  };
  questions_12: Array<{
    id: number;
    question: string;
    answer: string;
    detail: string;
    sql_id: string;
    sql: string;
  }>;
  unit_economics: {
    band_summary: Array<{ band: string } & AggMetrics>;
    hourly_since: Array<{
      hour: number;
      label: string;
      is_night: boolean;
      orders: number;
      aov: number;
      rider_cost: number;
      on_time_pct: number;
      var_cm_per_order: number;
      cm_per_order: number;
    }>;
    city_summary: CitySummary[];
    sla_check: {
      night: { orders: number; promised_minutes: number; mean: number; median: number; p90: number; within_10_pct: number; within_15_pct: number };
      day: { orders: number; promised_minutes: number; mean: number; median: number; p90: number; within_10_pct: number; within_15_pct: number };
    };
    weekly_trend: Array<{
      week: number;
      label: string;
      week_start: string;
      is_post_launch: boolean;
      day_orders: number;
      night_orders: number;
      total_orders: number;
      day_gmv: number;
      night_gmv: number;
      day_cm_per_order: number;
      night_cm_per_order: number | null;
      night_var_cm_per_order: number | null;
    }>;
    stores: StoreRow[];
  };
  experiment: {
    srm: {
      free_delivery_users: number;
      control_users: number;
      expected_each: number;
      free_delivery_pct: number;
      control_pct: number;
      chi2: number;
      p_value: number;
      passed: boolean;
    };
    balance: {
      pre_launch_orders_per_user: WelchTestResult;
      pre_launch_aov: WelchTestResult;
      city_mix: Array<{
        city: string;
        free_delivery_users: number;
        free_delivery_pct: number;
        control_users: number;
        control_pct: number;
      }>;
    };
    metrics: {
      conversion: PropZTestResult;
      orders_per_user: WelchTestResult;
      orders_per_active_user: WelchTestResult;
      aov: WelchTestResult;
      var_cm_per_order: WelchTestResult;
      var_cm_per_user: WelchTestResult;
      day_orders_per_user_post: WelchTestResult;
    };
    weekly_novelty: Array<{
      week: number;
      label: string;
      week_start: string;
      fd_orders: number;
      ct_orders: number;
      fd_rate: number;
      ct_rate: number;
      lift_pct: number;
      ci_low_lift_pct: number;
      ci_high_lift_pct: number;
      p_value: number;
      fd_var_cm_per_order: number;
      ct_var_cm_per_order: number;
      fd_aov: number;
      ct_aov: number;
      total_night_cm: number;
    }>;
    by_city: Array<{
      city: string;
      fd_users: number;
      ct_users: number;
      fd_orders: number;
      ct_orders: number;
      fd_rate: number;
      ct_rate: number;
      lift_pct: number;
      p_value: number;
      fd_var_cm_per_order: number;
      ct_var_cm_per_order: number;
      fd_aov: number;
      ct_aov: number;
    }>;
    summary_groups: {
      free_delivery: AggMetrics;
      control: AggMetrics;
    };
  };
  bonus: {
    halo: {
      night_users_count: number;
      day_only_users_count: number;
      night_users_pre_day: number;
      night_users_post_day: number;
      night_users_change: number;
      day_only_pre_day: number;
      day_only_post_day: number;
      day_only_change: number;
      did: WelchTestResult;
      experiment_day_orders: WelchTestResult;
    };
    forecast: {
      method: string;
      slope_orders_per_day: number;
      weekly_growth_pct: number;
      mape_pct: number;
      residual_std: number;
      total_4w_forecast: number;
      daily_history: Array<{ date: string; label: string; dow: string; actual: number; fitted: number; is_forecast: boolean }>;
      daily_forecast: Array<{ date: string; label: string; dow: string; forecast: number; low_95: number; high_95: number; low_80: number; high_80: number; is_forecast: boolean }>;
      weekly_forecast: Array<{ week: number; label: string; date_range: string; orders: number; low_95: number; high_95: number }>;
      dow_profile: Array<{ dow: string; factor: number; avg_orders: number }>;
      scenarios: Array<{
        id: string;
        name: string;
        stores: number;
        fee_inr: number;
        projected_orders_4w: number;
        projected_cm_4w: number;
        projected_cm_annual: number;
        cm_per_order: number;
      }>;
    };
  };
  cube: CubeRow[];
  repeat_lookup: Record<string, { customers: number; repeat_customers: number; repeat_rate_pct: number }>;
}
