// src/lib/demoMock.ts
// Mock API & Dummy Data engine untuk mode Demo (Vercel deployment tanpa backend live).
// Aktif otomatis jika VITE_DEMO_MODE="true" atau jika VITE_API_URL tidak diset.

export const IS_DEMO_MODE: boolean =
  import.meta.env.VITE_DEMO_MODE === "true" || !import.meta.env.VITE_API_URL;

const STORAGE_KEY = "ibc_demo_db_v1";
const SESSION_KEY = "ibc_demo_session_v1";

type DemoUser = {
  id: string;
  username: string;
  password: string;
  full_name: string;
  email: string;
  user_group: string;
  area: string;
  role: "administrator" | "operator" | "all_users";
  last_login: string | null;
  is_active: boolean;
  created_at: string;
};

type DemoProduct = {
  id: string;
  bulk_code: string;
  minor_code: string | null;
  product_name: string;
  is_campaign: boolean;
  campaign_hold_hours: number;
  badge_color: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  created_by: string;
  updated_at: string;
  updated_by: string;
};

type DemoTank = {
  ibc_no: string;
  item_code: string | null;
  prev_item_code: string | null;
  batch_no: string | null;
  weight_kg: number;
  status: string;
  cleaned: "Clean" | "Dirty";
  rank_label: string;
  usage_secs: number | null;
  exp_date: string | null;
  within_5_days: boolean;
  clean_end_at: string | null;
  clean_hold_secs: number | null;
  within_14_days: boolean;
  updated_at: string;
  action_swab: "N" | "Y";
  action_avail: "OK" | "NOK";
  allocated_product_code: string | null;
  allocated_batch_no: string | null;
  allocated_by: string | null;
  allocated_at: string | null;
  allocation_notes: string | null;
};

type DemoSwabHistory = {
  id: number;
  ibc_no: string;
  item_code: string | null;
  swab_date: string;
  remark: string;
  created_at: string;
};

type DemoUnavailHistory = {
  id: number;
  ibc_no: string;
  item_code: string | null;
  status: "OK" | "NOK";
  remark: string;
  created_at: string;
};

type DemoAudit = {
  id: number;
  occurred_at: string;
  actor_user_id: string | null;
  actor_username: string | null;
  module: string;
  entity_key: string | null;
  action: string;
  source: string;
  before_value: any;
  after_value: any;
  reason: string | null;
  ip_address: string | null;
  user_agent: string | null;
};

type DemoDB = {
  users: DemoUser[];
  products: DemoProduct[];
  tanks: DemoTank[];
  swabHistory: DemoSwabHistory[];
  unavailHistory: DemoUnavailHistory[];
  audits: DemoAudit[];
  seq: {
    product: number;
    swab: number;
    unavail: number;
    audit: number;
  };
};

function hoursAgo(h: number): string {
  return new Date(Date.now() - h * 3600 * 1000).toISOString();
}

function daysFromNow(d: number): string {
  return new Date(Date.now() + d * 86400 * 1000).toISOString();
}

function daysAgoDate(d: number): string {
  return new Date(Date.now() - d * 86400 * 1000).toISOString().slice(0, 10);
}

function createInitialDB(): DemoDB {
  const now = new Date().toISOString();

  const users: DemoUser[] = [
    {
      id: "10000000-0000-4000-8000-000000000001",
      username: "admin",
      password: "admin123",
      full_name: "Andi Pratama (IT Admin)",
      email: "admin.it@bintang7.com",
      user_group: "IT",
      area: "Office",
      role: "administrator",
      last_login: hoursAgo(1),
      is_active: true,
      created_at: hoursAgo(720),
    },
    {
      id: "10000000-0000-4000-8000-000000000002",
      username: "operator",
      password: "operator123",
      full_name: "Budi Santoso (SPV Produksi)",
      email: "budi.santoso@bintang7.com",
      user_group: "Production",
      area: "Granulasi",
      role: "operator",
      last_login: hoursAgo(2),
      is_active: true,
      created_at: hoursAgo(650),
    },
    {
      id: "10000000-0000-4000-8000-000000000003",
      username: "viewer",
      password: "viewer123",
      full_name: "Siti Rahma (QA Inspector)",
      email: "siti.rahma@bintang7.com",
      user_group: "Quality Assurance",
      area: "Office",
      role: "all_users",
      last_login: hoursAgo(5),
      is_active: true,
      created_at: hoursAgo(600),
    },
    {
      id: "10000000-0000-4000-8000-000000000004",
      username: "rina.moduwash",
      password: "operator123",
      full_name: "Rina Wulandari",
      email: "rina.w@bintang7.com",
      user_group: "Production",
      area: "Moduwash",
      role: "operator",
      last_login: hoursAgo(8),
      is_active: true,
      created_at: hoursAgo(500),
    },
    {
      id: "10000000-0000-4000-8000-000000000005",
      username: "hendra.qc",
      password: "viewer123",
      full_name: "Hendra Wijaya",
      email: "hendra.qc@bintang7.com",
      user_group: "Quality Control",
      area: "Lab QC",
      role: "all_users",
      last_login: hoursAgo(24),
      is_active: true,
      created_at: hoursAgo(400),
    },
    {
      id: "10000000-0000-4000-8000-000000000006",
      username: "agus.nonaktif",
      password: "viewer123",
      full_name: "Agus Setiawan",
      email: "agus.s@bintang7.com",
      user_group: "Warehouse",
      area: "Gudang",
      role: "all_users",
      last_login: hoursAgo(300),
      is_active: false,
      created_at: hoursAgo(800),
    },
  ];

  const products: DemoProduct[] = [
    { id: "1", bulk_code: "PEBJ3", minor_code: "XEBJ3", product_name: "Produk Ruah PEBJ3 / Minor XEBJ3", is_campaign: true, campaign_hold_hours: 120, badge_color: "#ffed00", description: "Formula kampanye lini produksi 1", is_active: true, created_at: hoursAgo(700), created_by: "admin", updated_at: hoursAgo(24), updated_by: "admin" },
    { id: "2", bulk_code: "PEBJ4", minor_code: "XEBJ4", product_name: "Produk Ruah PEBJ4 / Minor XEBJ4", is_campaign: true, campaign_hold_hours: 120, badge_color: "#ffed00", description: "Formula kampanye varian 4", is_active: true, created_at: hoursAgo(700), created_by: "admin", updated_at: hoursAgo(24), updated_by: "admin" },
    { id: "3", bulk_code: "PBSJ1", minor_code: "XBSJ1", product_name: "Produk Ruah PBSJ1 / Minor XBSJ1", is_campaign: true, campaign_hold_hours: 120, badge_color: "#62bcc8", description: "Formula kampanye lini 2", is_active: true, created_at: hoursAgo(700), created_by: "admin", updated_at: hoursAgo(24), updated_by: "admin" },
    { id: "4", bulk_code: "PEGA2", minor_code: "XEGA2", product_name: "Produk Ruah PEGA2 / Minor XEGA2", is_campaign: true, campaign_hold_hours: 120, badge_color: "#cb6ce6", description: "Formula kampanye granulasi A2", is_active: true, created_at: hoursAgo(700), created_by: "admin", updated_at: hoursAgo(24), updated_by: "admin" },
    { id: "5", bulk_code: "PEMA2", minor_code: "XEMA2", product_name: "Produk Ruah PEMA2 / Minor XEMA2", is_campaign: true, campaign_hold_hours: 120, badge_color: "#87cb28", description: "Formula kampanye seri MA2", is_active: true, created_at: hoursAgo(700), created_by: "admin", updated_at: hoursAgo(24), updated_by: "admin" },
    { id: "6", bulk_code: "PEMA3", minor_code: "XEMA3", product_name: "Produk Ruah PEMA3 / Minor XEMA3", is_campaign: true, campaign_hold_hours: 120, badge_color: "#87cb28", description: "Formula kampanye seri MA3", is_active: true, created_at: hoursAgo(700), created_by: "admin", updated_at: hoursAgo(24), updated_by: "admin" },
    { id: "7", bulk_code: "PENT1", minor_code: "XENT1", product_name: "Produk Ruah PENT1 / Minor XENT1", is_campaign: true, campaign_hold_hours: 120, badge_color: "#ffff93", description: "Formula kampanye seri NT1", is_active: true, created_at: hoursAgo(700), created_by: "admin", updated_at: hoursAgo(24), updated_by: "admin" },
    { id: "8", bulk_code: "PEOM1", minor_code: "XEOM1", product_name: "Produk Ruah PEOM1 / Minor XEOM1", is_campaign: true, campaign_hold_hours: 120, badge_color: "#ff9900", description: "Formula kampanye seri OM1", is_active: true, created_at: hoursAgo(700), created_by: "admin", updated_at: hoursAgo(24), updated_by: "admin" },
    { id: "9", bulk_code: "PEGM1", minor_code: "XEGM1", product_name: "Produk Ruah PEGM1 / Minor XEGM1", is_campaign: true, campaign_hold_hours: 120, badge_color: "#ff08c9", description: "Formula kampanye seri GM1", is_active: true, created_at: hoursAgo(700), created_by: "admin", updated_at: hoursAgo(24), updated_by: "admin" },
    { id: "10", bulk_code: "PEBK1", minor_code: "XEBK1", product_name: "Produk Ruah PEBK1 / Minor XEBK1", is_campaign: true, campaign_hold_hours: 120, badge_color: "#ff5400", description: "Formula kampanye seri BK1", is_active: true, created_at: hoursAgo(700), created_by: "admin", updated_at: hoursAgo(24), updated_by: "admin" },
    { id: "11", bulk_code: "2AS006000J", minor_code: null, product_name: "Material Pendukung 2AS006", is_campaign: false, campaign_hold_hours: 0, badge_color: "#dadee0", description: "Excipient non-campaign (wajib cuci setelah pakai)", is_active: true, created_at: hoursAgo(700), created_by: "admin", updated_at: hoursAgo(24), updated_by: "admin" },
    { id: "12", bulk_code: "2AC006000J", minor_code: null, product_name: "Material Pendukung 2AC006", is_campaign: false, campaign_hold_hours: 0, badge_color: "#dadee0", description: "Material pendukung non-campaign", is_active: true, created_at: hoursAgo(700), created_by: "admin", updated_at: hoursAgo(24), updated_by: "admin" },
  ];

  const tanks: DemoTank[] = [
    // --- READY TO USE (Clean, Discharged, 0 kg, Campaign) ---
    { ibc_no: "IBC-001", item_code: "PEBJ3", prev_item_code: "PEBJ3", batch_no: "B260801", weight_kg: 0, status: "discharged", cleaned: "Clean", rank_label: "1", usage_secs: 18 * 3600 + 420, exp_date: daysFromNow(4), within_5_days: true, clean_end_at: null, clean_hold_secs: null, within_14_days: true, updated_at: now, action_swab: "N", action_avail: "OK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },
    { ibc_no: "IBC-002", item_code: "PEGA2", prev_item_code: "PEGA2", batch_no: "B260802", weight_kg: 0, status: "discharged", cleaned: "Clean", rank_label: "2", usage_secs: 42 * 3600 + 115, exp_date: daysFromNow(3), within_5_days: true, clean_end_at: null, clean_hold_secs: null, within_14_days: true, updated_at: now, action_swab: "Y", action_avail: "OK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },
    { ibc_no: "IBC-003", item_code: "PEMA3", prev_item_code: "PEMA3", batch_no: "B260803", weight_kg: 0, status: "discharged", cleaned: "Clean", rank_label: "3", usage_secs: 96 * 3600 + 900, exp_date: daysFromNow(1), within_5_days: true, clean_end_at: null, clean_hold_secs: null, within_14_days: true, updated_at: now, action_swab: "N", action_avail: "OK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },
    { ibc_no: "IBC-004", item_code: "PEOM1", prev_item_code: "PEOM1", batch_no: "B260804", weight_kg: 0, status: "discharged", cleaned: "Clean", rank_label: "4", usage_secs: 128 * 3600, exp_date: hoursAgo(8), within_5_days: false, clean_end_at: null, clean_hold_secs: null, within_14_days: true, updated_at: now, action_swab: "N", action_avail: "OK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },

    // --- AVAILABLE TO USE (Clean, Empty, 0 kg — sebagian sudah dialokasikan SPV) ---
    { ibc_no: "IBC-005", item_code: null, prev_item_code: "PEBJ3", batch_no: null, weight_kg: 0, status: "empty", cleaned: "Clean", rank_label: "5", usage_secs: null, exp_date: null, within_5_days: true, clean_end_at: hoursAgo(36), clean_hold_secs: 36 * 3600, within_14_days: true, updated_at: now, action_swab: "N", action_avail: "OK", allocated_product_code: "PEBJ3", allocated_batch_no: "B260910", allocated_by: "operator", allocated_at: hoursAgo(2), allocation_notes: "Prioritas shift 2 granulasi line A" },
    { ibc_no: "IBC-006", item_code: null, prev_item_code: "PBSJ1", batch_no: null, weight_kg: 0, status: "empty", cleaned: "Clean", rank_label: "6", usage_secs: null, exp_date: null, within_5_days: true, clean_end_at: hoursAgo(72), clean_hold_secs: 72 * 3600, within_14_days: true, updated_at: now, action_swab: "Y", action_avail: "OK", allocated_product_code: "PEGM1", allocated_batch_no: "B260911", allocated_by: "operator", allocated_at: hoursAgo(1), allocation_notes: "Siap isi batch campaign" },
    { ibc_no: "IBC-007", item_code: null, prev_item_code: null, batch_no: null, weight_kg: 0, status: "empty", cleaned: "Clean", rank_label: "7", usage_secs: null, exp_date: null, within_5_days: true, clean_end_at: hoursAgo(12), clean_hold_secs: 12 * 3600, within_14_days: true, updated_at: now, action_swab: "N", action_avail: "OK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },
    { ibc_no: "IBC-008", item_code: null, prev_item_code: null, batch_no: null, weight_kg: 0, status: "empty", cleaned: "Clean", rank_label: "8", usage_secs: null, exp_date: null, within_5_days: true, clean_end_at: hoursAgo(120), clean_hold_secs: 120 * 3600, within_14_days: true, updated_at: now, action_swab: "N", action_avail: "OK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },
    { ibc_no: "IBC-009", item_code: null, prev_item_code: "PEBK1", batch_no: null, weight_kg: 0, status: "empty", cleaned: "Clean", rank_label: "9", usage_secs: null, exp_date: null, within_5_days: true, clean_end_at: hoursAgo(240), clean_hold_secs: 240 * 3600, within_14_days: true, updated_at: now, action_swab: "N", action_avail: "OK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },

    // --- CLEAN HOLD > 14 HARI (Alert merah di Dashboard & Cleaning IBC) ---
    { ibc_no: "IBC-010", item_code: null, prev_item_code: null, batch_no: null, weight_kg: 0, status: "empty", cleaned: "Clean", rank_label: "10", usage_secs: null, exp_date: null, within_5_days: true, clean_end_at: hoursAgo(15 * 24 + 5), clean_hold_secs: (15 * 24 + 5) * 3600, within_14_days: false, updated_at: now, action_swab: "N", action_avail: "OK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },
    { ibc_no: "IBC-011", item_code: null, prev_item_code: "PEMA2", batch_no: null, weight_kg: 0, status: "empty", cleaned: "Clean", rank_label: "11", usage_secs: null, exp_date: null, within_5_days: true, clean_end_at: hoursAgo(17 * 24 + 2), clean_hold_secs: (17 * 24 + 2) * 3600, within_14_days: false, updated_at: now, action_swab: "N", action_avail: "OK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },

    // --- IN USE (Sedang terisi bahan / proses produksi) ---
    { ibc_no: "IBC-012", item_code: "PEBJ3", prev_item_code: "PEBJ3", batch_no: "B260850", weight_kg: 452.5, status: "batched", cleaned: "Dirty", rank_label: "12", usage_secs: 14 * 3600, exp_date: daysFromNow(4), within_5_days: true, clean_end_at: null, clean_hold_secs: null, within_14_days: true, updated_at: now, action_swab: "N", action_avail: "OK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },
    { ibc_no: "IBC-013", item_code: "PBSJ1", prev_item_code: "PBSJ1", batch_no: "B260851", weight_kg: 380.2, status: "discharging", cleaned: "Dirty", rank_label: "13", usage_secs: 28 * 3600, exp_date: daysFromNow(3), within_5_days: true, clean_end_at: null, clean_hold_secs: null, within_14_days: true, updated_at: now, action_swab: "N", action_avail: "OK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },
    { ibc_no: "IBC-014", item_code: "PEGM1", prev_item_code: "PEGM1", batch_no: "B260852", weight_kg: 495.0, status: "batched", cleaned: "Dirty", rank_label: "14", usage_secs: 6 * 3600, exp_date: daysFromNow(5), within_5_days: true, clean_end_at: null, clean_hold_secs: null, within_14_days: true, updated_at: now, action_swab: "N", action_avail: "OK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },
    { ibc_no: "IBC-015", item_code: "PENT1", prev_item_code: "PENT1", batch_no: "B260853", weight_kg: 215.8, status: "tip_main", cleaned: "Dirty", rank_label: "15", usage_secs: 54 * 3600, exp_date: daysFromNow(2), within_5_days: true, clean_end_at: null, clean_hold_secs: null, within_14_days: true, updated_at: now, action_swab: "N", action_avail: "OK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },
    { ibc_no: "IBC-016", item_code: "XEBJ4", prev_item_code: "XEBJ4", batch_no: "B260854", weight_kg: 128.4, status: "tip_minor", cleaned: "Dirty", rank_label: "16", usage_secs: 10 * 3600, exp_date: daysFromNow(4), within_5_days: true, clean_end_at: null, clean_hold_secs: null, within_14_days: true, updated_at: now, action_swab: "N", action_avail: "OK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },
    { ibc_no: "IBC-017", item_code: "2AS006000J", prev_item_code: "2AS006000J", batch_no: "B260855", weight_kg: 310.0, status: "batched", cleaned: "Dirty", rank_label: "17", usage_secs: null, exp_date: daysFromNow(6), within_5_days: true, clean_end_at: null, clean_hold_secs: null, within_14_days: true, updated_at: now, action_swab: "N", action_avail: "OK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },

    // --- NEED WASH / DIRTY (Kosong & Dirty) ---
    { ibc_no: "IBC-018", item_code: "PEBK1", prev_item_code: "PEBK1", batch_no: "B260790", weight_kg: 0, status: "empty", cleaned: "Dirty", rank_label: "18", usage_secs: null, exp_date: null, within_5_days: true, clean_end_at: null, clean_hold_secs: null, within_14_days: true, updated_at: now, action_swab: "N", action_avail: "OK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },
    { ibc_no: "IBC-019", item_code: "2AC006000J", prev_item_code: "2AC006000J", batch_no: "B260791", weight_kg: 0, status: "discharged", cleaned: "Dirty", rank_label: "19", usage_secs: null, exp_date: null, within_5_days: true, clean_end_at: null, clean_hold_secs: null, within_14_days: true, updated_at: now, action_swab: "N", action_avail: "OK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },
    { ibc_no: "IBC-020", item_code: "PEBJ4", prev_item_code: "PEBJ4", batch_no: "B260792", weight_kg: 0, status: "empty", cleaned: "Dirty", rank_label: "20", usage_secs: null, exp_date: null, within_5_days: true, clean_end_at: null, clean_hold_secs: null, within_14_days: true, updated_at: now, action_swab: "N", action_avail: "OK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },

    // --- NOT OK / UNAVAILABLE (Tangki Rusak / Maintenance) ---
    { ibc_no: "IBC-021", item_code: null, prev_item_code: "PEGA2", batch_no: null, weight_kg: 0, status: "empty", cleaned: "Clean", rank_label: "21", usage_secs: null, exp_date: null, within_5_days: true, clean_end_at: hoursAgo(48), clean_hold_secs: 48 * 3600, within_14_days: true, updated_at: now, action_swab: "N", action_avail: "NOK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },
    { ibc_no: "IBC-022", item_code: null, prev_item_code: "PEMA3", batch_no: null, weight_kg: 0, status: "empty", cleaned: "Dirty", rank_label: "22", usage_secs: null, exp_date: null, within_5_days: true, clean_end_at: null, clean_hold_secs: null, within_14_days: true, updated_at: now, action_swab: "Y", action_avail: "NOK", allocated_product_code: null, allocated_batch_no: null, allocated_by: null, allocated_at: null, allocation_notes: null },
  ];

  const swabHistory: DemoSwabHistory[] = [
    { id: 1, ibc_no: "IBC-002", item_code: "PEGA2", swab_date: daysAgoDate(1), remark: "Uji swab rutin QC mikrobiologi - Menunggu hasil lab", created_at: hoursAgo(22) },
    { id: 2, ibc_no: "IBC-006", item_code: "PBSJ1", swab_date: daysAgoDate(0), remark: "Sampling swab pasca pencucian Moduwash cycle #4", created_at: hoursAgo(4) },
    { id: 3, ibc_no: "IBC-022", item_code: "PEMA3", swab_date: daysAgoDate(2), remark: "Swab verifikasi residu sebelum perbaikan butterfly valve", created_at: hoursAgo(46) },
  ];

  const unavailHistory: DemoUnavailHistory[] = [
    { id: 1, ibc_no: "IBC-021", item_code: "PEGA2", status: "NOK", remark: "Seal gasket tutup atas getas, perlu penggantian sparepart", created_at: hoursAgo(18) },
    { id: 2, ibc_no: "IBC-022", item_code: "PEMA3", status: "NOK", remark: "Butterfly valve outlet macet, masuk antrean bengkel Engineering", created_at: hoursAgo(30) },
  ];

  const audits: DemoAudit[] = [
    { id: 10, occurred_at: hoursAgo(1), actor_user_id: users[1].id, actor_username: "operator", module: "IBC_USAGE", entity_key: "IBC-006", action: "ASSIGN_ALLOCATION", source: "MANUAL", before_value: null, after_value: { ibc_no: "IBC-006", target_product_code: "PEGM1", target_batch_no: "B260911" }, reason: "Supervisor menetapkan rencana alokasi produk untuk tangki", ip_address: "10.127.6.16", user_agent: "Demo Browser" },
    { id: 9, occurred_at: hoursAgo(2), actor_user_id: users[1].id, actor_username: "operator", module: "IBC_USAGE", entity_key: "IBC-005", action: "ASSIGN_ALLOCATION", source: "MANUAL", before_value: null, after_value: { ibc_no: "IBC-005", target_product_code: "PEBJ3", target_batch_no: "B260910" }, reason: "Prioritas shift 2 granulasi line A", ip_address: "10.127.6.16", user_agent: "Demo Browser" },
    { id: 8, occurred_at: hoursAgo(4), actor_user_id: users[1].id, actor_username: "operator", module: "IBC_USAGE", entity_key: "IBC-006", action: "RECORD_SWAB", source: "MANUAL", before_value: null, after_value: { ibc_no: "IBC-006", swab_date: daysAgoDate(0), remark: "Sampling swab pasca pencucian Moduwash cycle #4" }, reason: "", ip_address: "10.127.6.16", user_agent: "Demo Browser" },
    { id: 7, occurred_at: hoursAgo(6), actor_user_id: users[0].id, actor_username: "admin", module: "AUTH", entity_key: "admin", action: "LOGIN_SUCCESS", source: "MANUAL", before_value: null, after_value: { result: "success" }, reason: "", ip_address: "10.127.6.16", user_agent: "Demo Browser" },
    { id: 6, occurred_at: hoursAgo(18), actor_user_id: users[3].id, actor_username: "rina.moduwash", module: "IBC_USAGE", entity_key: "IBC-021", action: "RECORD_UNAVAILABLE", source: "MANUAL", before_value: { avail_flag: "OK" }, after_value: { avail_flag: "NOK", remark: "Seal gasket tutup atas getas" }, reason: "Kerusakan fisik gasket", ip_address: "10.127.6.22", user_agent: "Demo Browser" },
    { id: 5, occurred_at: hoursAgo(24), actor_user_id: users[0].id, actor_username: "admin", module: "MASTER_PRODUCT", entity_key: "PEBJ3", action: "UPDATE_PRODUCT", source: "MANUAL", before_value: { campaign_hold_hours: 96 }, after_value: { campaign_hold_hours: 120 }, reason: "Penyesuaian standar hold time campaign 5 hari", ip_address: "10.127.6.16", user_agent: "Demo Browser" },
    { id: 4, occurred_at: hoursAgo(30), actor_user_id: users[1].id, actor_username: "operator", module: "IBC_USAGE", entity_key: "IBC-022", action: "RECORD_UNAVAILABLE", source: "MANUAL", before_value: { avail_flag: "OK" }, after_value: { avail_flag: "NOK", remark: "Butterfly valve outlet macet" }, reason: "Perbaikan Engineering", ip_address: "10.127.6.18", user_agent: "Demo Browser" },
    { id: 3, occurred_at: hoursAgo(48), actor_user_id: users[0].id, actor_username: "admin", module: "USER", entity_key: "agus.nonaktif", action: "DISABLE_USER", source: "MANUAL", before_value: { is_active: true }, after_value: { is_active: false }, reason: "status updated via admin UI", ip_address: "10.127.6.16", user_agent: "Demo Browser" },
    { id: 2, occurred_at: hoursAgo(72), actor_user_id: users[0].id, actor_username: "admin", module: "USER", entity_key: "hendra.qc", action: "CREATE_USER", source: "MANUAL", before_value: null, after_value: { username: "hendra.qc", role: "all_users", user_group: "Quality Control" }, reason: "created via admin UI", ip_address: "10.127.6.16", user_agent: "Demo Browser" },
    { id: 1, occurred_at: hoursAgo(96), actor_user_id: null, actor_username: "unknown_user", module: "AUTH", entity_key: "unknown_user", action: "LOGIN_FAILED", source: "MANUAL", before_value: null, after_value: { result: "failed" }, reason: "invalid credentials", ip_address: "10.127.6.99", user_agent: "Demo Browser" },
  ];

  return {
    users,
    products,
    tanks,
    swabHistory,
    unavailHistory,
    audits,
    seq: { product: 13, swab: 4, unavail: 3, audit: 11 },
  };
}

function loadDB(): DemoDB {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as DemoDB;
  } catch {
    // ignore storage errors
  }
  const fresh = createInitialDB();
  saveDB(fresh);
  return fresh;
}

function saveDB(db: DemoDB) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // ignore quota errors
  }
}

export function resetDemoDB() {
  const fresh = createInitialDB();
  saveDB(fresh);
  return fresh;
}

function getCurrentUser(db: DemoDB): DemoUser | null {
  const uname = localStorage.getItem(SESSION_KEY);
  if (!uname) return null;
  return db.users.find((u) => u.username.toLowerCase() === uname.toLowerCase()) ?? null;
}

function appendAudit(
  db: DemoDB,
  actor: DemoUser | null,
  module: string,
  action: string,
  entityKey: string | null,
  beforeValue: any,
  afterValue: any,
  reason = ""
) {
  const entry: DemoAudit = {
    id: db.seq.audit++,
    occurred_at: new Date().toISOString(),
    actor_user_id: actor?.id ?? null,
    actor_username: actor?.username ?? "anonymous",
    module,
    entity_key: entityKey,
    action,
    source: "MANUAL",
    before_value: beforeValue,
    after_value: afterValue,
    reason: reason || null,
    ip_address: "127.0.0.1",
    user_agent: navigator.userAgent.slice(0, 80),
  };
  db.audits.unshift(entry);
}

function deriveNotification(t: DemoTank): string {
  if (t.action_avail === "NOK") return "Not OK";
  const w = Number(t.weight_kg ?? 0);
  const clean = t.cleaned.toLowerCase() === "clean";
  const st = t.status.toLowerCase();
  if (w > 0.05 || ["batched", "discharging", "tip_main", "tip_minor"].includes(st)) return "In Use";
  if (clean && st === "discharged" && w <= 0.05) return "Ready to Use";
  if (clean && st === "empty" && w <= 0.05) return "Available to Use";
  return "Not OK";
}

function mapRoleFromArea(userGroup: string, area: string): "administrator" | "operator" | "all_users" {
  const g = userGroup.trim().toLowerCase();
  const a = area.trim().toLowerCase();
  if (g === "it") return "administrator";
  if (a.includes("moduwash") || a.includes("granulasi") || a.includes("blending") || a.includes("produksi")) {
    return "operator";
  }
  return "all_users";
}

type MockResult = {
  status: number;
  data: any;
  headers?: Record<string, string>;
  isBlob?: boolean;
};

function handleMockRequest(method: string, rawUrl: string, body: any, queryParams?: Record<string, any>): MockResult {
  const m = method.toUpperCase();
  const urlObj = new URL(rawUrl, "http://demo.local");
  const path = urlObj.pathname.replace(/^\/api\/v1/, "");

  const params: Record<string, string> = {};
  urlObj.searchParams.forEach((v, k) => {
    params[k] = v;
  });
  if (queryParams) {
    for (const [k, v] of Object.entries(queryParams)) {
      if (v !== undefined && v !== null && v !== "") params[k] = String(v);
    }
  }

  const db = loadDB();
  const actor = getCurrentUser(db);

  // ---------- HEALTH / DBTIME ----------
  if (path === "/dbtime") {
    return { status: 200, data: { db_time: new Date().toISOString() } };
  }

  // ---------- AUTH ----------
  if (path === "/auth/login" && m === "POST") {
    const uname = String(body?.username ?? "").trim();
    const pwd = String(body?.password ?? "");
    const u = db.users.find((x) => x.username.toLowerCase() === uname.toLowerCase() && x.password === pwd);
    if (!u) {
      appendAudit(db, null, "AUTH", "LOGIN_FAILED", uname, null, { result: "failed" }, "invalid credentials");
      saveDB(db);
      return { status: 401, data: { error: "invalid credentials" } };
    }
    if (!u.is_active) {
      appendAudit(db, u, "AUTH", "LOGIN_FAILED", u.username, null, { result: "failed" }, "account not allowed");
      saveDB(db);
      return { status: 403, data: { error: "account not allowed" } };
    }
    u.last_login = new Date().toISOString();
    localStorage.setItem(SESSION_KEY, u.username);
    const token = `demo-jwt-${u.username}-${Date.now()}`;
    appendAudit(db, u, "AUTH", "LOGIN_SUCCESS", u.username, null, { result: "success" }, "");
    saveDB(db);
    return {
      status: 200,
      data: {
        access_token: token,
        expires_at: daysFromNow(1),
        user: { id: u.id, username: u.username, fullName: u.full_name, role: u.role },
      },
    };
  }

  if (path === "/auth/refresh" && m === "POST") {
    if (!actor || !actor.is_active) {
      return { status: 401, data: { error: "no refresh" } };
    }
    return {
      status: 200,
      data: { access_token: `demo-jwt-${actor.username}-${Date.now()}`, expires_at: daysFromNow(1) },
    };
  }

  if (path === "/auth/me" && m === "GET") {
    if (!actor) return { status: 401, data: { error: "missing access token" } };
    return {
      status: 200,
      data: { user: { id: actor.id, username: actor.username, fullName: actor.full_name, role: actor.role } },
    };
  }

  if (path === "/auth/logout" && m === "POST") {
    localStorage.removeItem(SESSION_KEY);
    return { status: 204, data: null };
  }

  // ---------- DASHBOARD ----------
  if (path === "/ibc/dashboard" && m === "GET") {
    const readyList: string[] = [];
    const availList: string[] = [];
    const inUseList: string[] = [];
    const washList: string[] = [];
    const cleanHoldGt14List: string[] = [];
    let cleanCount = 0;
    let dirtyCount = 0;
    let emptyCount = 0;

    for (const t of db.tanks) {
      if (t.cleaned === "Clean") cleanCount++;
      else dirtyCount++;
      if (t.status.toLowerCase() === "empty") emptyCount++;

      const n = deriveNotification(t);
      if (n === "Ready to Use") readyList.push(t.ibc_no);
      else if (n === "Available to Use") availList.push(t.ibc_no);
      else if (n === "In Use") inUseList.push(t.ibc_no);

      if (t.weight_kg <= 0.05 && t.cleaned === "Dirty") {
        washList.push(t.ibc_no);
      }
      if (t.cleaned === "Clean" && t.status.toLowerCase() === "empty" && t.weight_kg <= 0.05 && !t.within_14_days) {
        cleanHoldGt14List.push(t.ibc_no);
      }
    }

    return {
      status: 200,
      data: {
        ready_to_use: readyList.length,
        available_to_use: availList.length,
        need_wash: washList.length,
        in_use: inUseList.length,
        clean_hold_gt_14: cleanHoldGt14List.length,
        ibc_total: db.tanks.length,
        ready_to_use_list: readyList,
        available_to_use_list: availList,
        in_use_list: inUseList,
        wash_list: washList,
        clean_hold_gt_14_list: cleanHoldGt14List,
        status_distribution: { clean: cleanCount, dirty: dirtyCount, empty: emptyCount },
      },
    };
  }

  // ---------- IBC USAGE ----------
  if (path === "/ibc/usage" && m === "GET") {
    const items = db.tanks.map((t) => {
      const prod = t.allocated_product_code
        ? db.products.find((p) => p.bulk_code.toUpperCase() === t.allocated_product_code!.toUpperCase())
        : null;
      return {
        ...t,
        notification: deriveNotification(t),
        allocated_badge_color: prod?.badge_color ?? "#38bdf8",
        allocated_product_name: prod?.product_name ?? t.allocated_product_code ?? undefined,
      };
    });
    return { status: 200, data: { items } };
  }

  // ---------- IBC CLEANING ----------
  if (path === "/ibc/cleaning" && m === "GET") {
    const items = db.tanks.map((t) => ({
      ibc_no: t.ibc_no,
      item_code: t.item_code,
      prev_item_code: t.prev_item_code,
      weight_kg: t.weight_kg,
      cleaned: t.cleaned,
      status: t.status,
      clean_end_at: t.clean_end_at,
      clean_hold_secs: t.clean_hold_secs,
      within_14_days: t.within_14_days,
      updated_at: t.updated_at,
    }));
    return { status: 200, data: { items } };
  }

  // ---------- IBC ALLOCATE / UNALLOCATE ----------
  if (path === "/ibc/allocate" && m === "POST") {
    if (!actor || (actor.role !== "administrator" && actor.role !== "operator")) {
      return { status: 403, data: { error: "forbidden: editor access required" } };
    }
    const ibcNo = String(body?.ibc_no ?? "").trim();
    const productCode = String(body?.product_code ?? "").trim().toUpperCase();
    const batchNo = body?.target_batch_no || body?.batch_no || null;
    const notes = body?.notes || null;
    const tank = db.tanks.find((t) => t.ibc_no === ibcNo);
    if (!tank) return { status: 404, data: { error: "Tangki tidak ditemukan" } };

    tank.allocated_product_code = productCode;
    tank.allocated_batch_no = batchNo;
    tank.allocated_by = actor.username;
    tank.allocated_at = new Date().toISOString();
    tank.allocation_notes = notes;
    tank.updated_at = new Date().toISOString();

    appendAudit(db, actor, "IBC_USAGE", "ASSIGN_ALLOCATION", ibcNo, null, {
      ibc_no: ibcNo,
      target_product_code: productCode,
      target_batch_no: batchNo,
      notes,
    }, "Alokasi tangki via Demo UI");
    saveDB(db);
    return {
      status: 200,
      data: {
        ok: true,
        item: {
          id: String(Date.now()),
          ibc_no: ibcNo,
          product_code: productCode,
          target_batch_no: batchNo,
          status: "allocated",
          allocated_by: actor.username,
          allocated_at: tank.allocated_at,
          notes,
        },
      },
    };
  }

  if (path === "/ibc/unallocate" && m === "POST") {
    if (!actor || (actor.role !== "administrator" && actor.role !== "operator")) {
      return { status: 403, data: { error: "forbidden: editor access required" } };
    }
    const ibcNo = String(body?.ibc_no ?? "").trim();
    const reason = String(body?.reason ?? "").trim();
    const tank = db.tanks.find((t) => t.ibc_no === ibcNo);
    if (!tank) return { status: 404, data: { error: "Tangki tidak ditemukan" } };

    const before = { allocated_product_code: tank.allocated_product_code, status: "ALLOCATED" };
    tank.allocated_product_code = null;
    tank.allocated_batch_no = null;
    tank.allocated_by = null;
    tank.allocated_at = null;
    tank.allocation_notes = null;
    tank.updated_at = new Date().toISOString();

    appendAudit(db, actor, "IBC_USAGE", "CANCEL_ALLOCATION", ibcNo, before, { status: "CANCELLED", cancellation_reason: reason }, reason);
    saveDB(db);
    return { status: 200, data: { ok: true } };
  }

  // ---------- SWAB ----------
  if (path === "/ibc/swab-history" && m === "GET") {
    const ibcNo = params.ibc_no;
    const items = db.swabHistory
      .filter((h) => !ibcNo || h.ibc_no === ibcNo)
      .sort((a, b) => b.id - a.id);
    return { status: 200, data: { items } };
  }

  if (path === "/ibc/record-swab" && m === "POST") {
    if (!actor || (actor.role !== "administrator" && actor.role !== "operator")) {
      return { status: 403, data: { error: "forbidden: editor access required" } };
    }
    const ibcNo = String(body?.ibc_no ?? "").trim();
    const tank = db.tanks.find((t) => t.ibc_no === ibcNo);
    const entry: DemoSwabHistory = {
      id: db.seq.swab++,
      ibc_no: ibcNo,
      item_code: body?.item_code ?? tank?.item_code ?? null,
      swab_date: body?.swab_date || daysAgoDate(0),
      remark: String(body?.remark ?? "").trim(),
      created_at: new Date().toISOString(),
    };
    db.swabHistory.unshift(entry);
    if (tank) {
      tank.action_swab = "Y";
      tank.updated_at = new Date().toISOString();
    }
    appendAudit(db, actor, "IBC_USAGE", "RECORD_SWAB", ibcNo, null, entry, "");
    saveDB(db);
    return { status: 204, data: null };
  }

  const swabIdMatch = path.match(/^\/ibc\/swab-history\/(\d+)$/);
  if (swabIdMatch) {
    const id = Number(swabIdMatch[1]);
    if (m === "PATCH") {
      const h = db.swabHistory.find((x) => x.id === id);
      if (h) {
        const before = { swab_date: h.swab_date, remark: h.remark };
        h.swab_date = body?.swab_date || h.swab_date;
        h.remark = body?.remark ?? h.remark;
        appendAudit(db, actor, "IBC_USAGE", "UPDATE_SWAB_HISTORY", h.ibc_no, before, { swab_date: h.swab_date, remark: h.remark }, "Edit swab history");
        saveDB(db);
      }
      return { status: 204, data: null };
    }
    if (m === "DELETE") {
      const idx = db.swabHistory.findIndex((x) => x.id === id);
      if (idx >= 0) {
        const [removed] = db.swabHistory.splice(idx, 1);
        const stillHas = db.swabHistory.some((x) => x.ibc_no === removed.ibc_no);
        const tank = db.tanks.find((t) => t.ibc_no === removed.ibc_no);
        if (tank && !stillHas) tank.action_swab = "N";
        appendAudit(db, actor, "IBC_USAGE", "DELETE_SWAB_HISTORY", removed.ibc_no, removed, null, "Delete swab history");
        saveDB(db);
      }
      return { status: 204, data: null };
    }
  }

  // ---------- UNAVAILABLE ----------
  if (path === "/ibc/unavail-history" && m === "GET") {
    const ibcNo = params.ibc_no;
    const items = db.unavailHistory
      .filter((h) => !ibcNo || h.ibc_no === ibcNo)
      .sort((a, b) => b.id - a.id);
    return { status: 200, data: { items } };
  }

  if (path === "/ibc/record-unavailable" && m === "POST") {
    if (!actor || (actor.role !== "administrator" && actor.role !== "operator")) {
      return { status: 403, data: { error: "forbidden: editor access required" } };
    }
    const ibcNo = String(body?.ibc_no ?? "").trim();
    const status: "OK" | "NOK" = String(body?.status ?? "").toUpperCase() === "NOK" ? "NOK" : "OK";
    const tank = db.tanks.find((t) => t.ibc_no === ibcNo);
    const entry: DemoUnavailHistory = {
      id: db.seq.unavail++,
      ibc_no: ibcNo,
      item_code: body?.item_code ?? tank?.item_code ?? null,
      status,
      remark: String(body?.remark ?? "").trim(),
      created_at: new Date().toISOString(),
    };
    db.unavailHistory.unshift(entry);
    if (tank) {
      tank.action_avail = status;
      tank.updated_at = new Date().toISOString();
    }
    appendAudit(db, actor, "IBC_USAGE", "RECORD_UNAVAILABLE", ibcNo, null, entry, "");
    saveDB(db);
    return { status: 204, data: null };
  }

  const unavailIdMatch = path.match(/^\/ibc\/unavail-history\/(\d+)$/);
  if (unavailIdMatch) {
    const id = Number(unavailIdMatch[1]);
    if (m === "PATCH") {
      const h = db.unavailHistory.find((x) => x.id === id);
      if (h) {
        const before = { status: h.status, remark: h.remark };
        h.status = String(body?.status ?? "").toUpperCase() === "NOK" ? "NOK" : "OK";
        h.remark = body?.remark ?? h.remark;
        const latest = db.unavailHistory.filter((x) => x.ibc_no === h.ibc_no).sort((a, b) => b.id - a.id)[0];
        const tank = db.tanks.find((t) => t.ibc_no === h.ibc_no);
        if (tank && latest) tank.action_avail = latest.status;
        appendAudit(db, actor, "IBC_USAGE", "UPDATE_UNAVAILABLE_HISTORY", h.ibc_no, before, { status: h.status, remark: h.remark }, "Edit unavail history");
        saveDB(db);
      }
      return { status: 204, data: null };
    }
    if (m === "DELETE") {
      const idx = db.unavailHistory.findIndex((x) => x.id === id);
      if (idx >= 0) {
        const [removed] = db.unavailHistory.splice(idx, 1);
        const latest = db.unavailHistory.filter((x) => x.ibc_no === removed.ibc_no).sort((a, b) => b.id - a.id)[0];
        const tank = db.tanks.find((t) => t.ibc_no === removed.ibc_no);
        if (tank) tank.action_avail = latest ? latest.status : "OK";
        appendAudit(db, actor, "IBC_USAGE", "DELETE_UNAVAILABLE_HISTORY", removed.ibc_no, removed, null, "Delete unavail history");
        saveDB(db);
      }
      return { status: 204, data: null };
    }
  }

  // ---------- MASTER PRODUCTS ----------
  if (path === "/products" && m === "GET") {
    const includeInactive = params.include_inactive === "true";
    const items = db.products.filter((p) => includeInactive || p.is_active);
    return { status: 200, data: { items } };
  }

  if (path === "/admin/products" && m === "POST") {
    if (!actor || (actor.role !== "administrator" && actor.role !== "operator")) {
      return { status: 403, data: { error: "forbidden: editor access required" } };
    }
    const bulkCode = String(body?.bulk_code ?? "").trim().toUpperCase();
    if (db.products.some((p) => p.bulk_code.toUpperCase() === bulkCode)) {
      return { status: 400, data: { error: "Kode Ruah sudah terdaftar dalam sistem" } };
    }
    const prod: DemoProduct = {
      id: String(db.seq.product++),
      bulk_code: bulkCode,
      minor_code: body?.minor_code ? String(body.minor_code).trim().toUpperCase() : null,
      product_name: String(body?.product_name ?? "").trim(),
      is_campaign: Boolean(body?.is_campaign),
      campaign_hold_hours: Number(body?.campaign_hold_hours ?? (body?.is_campaign ? 120 : 0)),
      badge_color: body?.badge_color || "#62bcc8",
      description: body?.description || null,
      is_active: true,
      created_at: new Date().toISOString(),
      created_by: actor.username,
      updated_at: new Date().toISOString(),
      updated_by: actor.username,
    };
    db.products.unshift(prod);
    appendAudit(db, actor, "MASTER_PRODUCT", "CREATE_PRODUCT", prod.bulk_code, null, prod, "Penambahan produk baru");
    saveDB(db);
    return { status: 201, data: { ok: true, item: prod, data: prod } };
  }

  const prodIdMatch = path.match(/^\/admin\/products\/([^/]+)$/);
  if (prodIdMatch) {
    const id = prodIdMatch[1];
    const prod = db.products.find((p) => String(p.id) === id);
    if (!prod) return { status: 404, data: { error: "Produk tidak ditemukan" } };

    if (m === "PUT") {
      const before = { ...prod };
      prod.bulk_code = String(body?.bulk_code ?? prod.bulk_code).trim().toUpperCase();
      prod.minor_code = body?.minor_code ? String(body.minor_code).trim().toUpperCase() : null;
      prod.product_name = String(body?.product_name ?? prod.product_name).trim();
      prod.is_campaign = Boolean(body?.is_campaign);
      prod.campaign_hold_hours = Number(body?.campaign_hold_hours ?? prod.campaign_hold_hours);
      prod.badge_color = body?.badge_color || prod.badge_color;
      prod.description = body?.description ?? null;
      prod.updated_at = new Date().toISOString();
      prod.updated_by = actor?.username || "admin";
      appendAudit(db, actor, "MASTER_PRODUCT", "UPDATE_PRODUCT", prod.bulk_code, before, prod, body?.reason || "Update produk");
      saveDB(db);
      return { status: 200, data: { ok: true, item: prod, data: prod } };
    }

    if (m === "DELETE") {
      const beforeActive = prod.is_active;
      prod.is_active = !prod.is_active;
      prod.updated_at = new Date().toISOString();
      prod.updated_by = actor?.username || "admin";
      appendAudit(
        db,
        actor,
        "MASTER_PRODUCT",
        prod.is_active ? "REACTIVATE_PRODUCT" : "DISCONTINUE_PRODUCT",
        prod.bulk_code,
        { is_active: beforeActive },
        { is_active: prod.is_active },
        body?.reason || (prod.is_active ? "Pengaktifan kembali produk" : "Penonaktifan produk")
      );
      saveDB(db);
      return { status: 200, data: { ok: true, is_active: prod.is_active } };
    }
  }

  // ---------- ADMIN USERS ----------
  if (path === "/admin/users" && m === "GET") {
    if (!actor || actor.role !== "administrator") {
      return { status: 403, data: { error: "forbidden: admin access required" } };
    }
    const items = db.users.map(({ password: _p, ...rest }) => rest);
    return { status: 200, data: { items } };
  }

  if (path === "/admin/users" && m === "POST") {
    if (!actor || actor.role !== "administrator") {
      return { status: 403, data: { error: "forbidden: admin access required" } };
    }
    const uname = String(body?.username ?? "").trim();
    if (db.users.some((u) => u.username.toLowerCase() === uname.toLowerCase())) {
      return { status: 400, data: { error: "Username sudah terdaftar" } };
    }
    const role = mapRoleFromArea(String(body?.user_group ?? ""), String(body?.area ?? ""));
    const newUser: DemoUser = {
      id: `10000000-0000-4000-8000-${String(Date.now()).slice(-12)}`,
      username: uname,
      password: String(body?.password ?? "password123"),
      full_name: String(body?.full_name ?? uname),
      email: String(body?.email ?? ""),
      user_group: String(body?.user_group ?? "Production"),
      area: String(body?.area ?? "Office"),
      role,
      last_login: null,
      is_active: true,
      created_at: new Date().toISOString(),
    };
    db.users.unshift(newUser);
    const { password: _p, ...safeUser } = newUser;
    appendAudit(db, actor, "USER", "CREATE_USER", newUser.username, null, safeUser, "created via admin UI");
    saveDB(db);
    return { status: 201, data: safeUser };
  }

  const userStatusMatch = path.match(/^\/admin\/users\/([^/]+)\/status$/);
  if (userStatusMatch && m === "PATCH") {
    if (!actor || actor.role !== "administrator") {
      return { status: 403, data: { error: "forbidden: admin access required" } };
    }
    const id = userStatusMatch[1];
    const u = db.users.find((x) => x.id === id);
    if (!u) return { status: 404, data: { error: "User tidak ditemukan" } };
    const beforeActive = u.is_active;
    u.is_active = Boolean(body?.is_active);
    appendAudit(
      db,
      actor,
      "USER",
      u.is_active ? "ENABLE_USER" : "DISABLE_USER",
      u.id,
      { is_active: beforeActive },
      { is_active: u.is_active },
      "status updated via admin UI"
    );
    saveDB(db);
    return { status: 200, data: { ok: true } };
  }

  // ---------- AUDIT TRAIL ----------
  if (path === "/admin/audit-trail/export" && m === "GET") {
    if (!actor || actor.role !== "administrator") {
      return { status: 403, data: { error: "forbidden: admin access required" } };
    }
    const header = "id,occurred_at,actor_username,module,action,entity_key,source,reason,ip_address";
    const lines = db.audits.map((a) =>
      [
        a.id,
        a.occurred_at,
        a.actor_username || "",
        a.module,
        a.action,
        a.entity_key || "",
        a.source,
        `"${String(a.reason || "").replace(/"/g, '""')}"`,
        a.ip_address || "",
      ].join(",")
    );
    const csv = [header, ...lines].join("\n");
    return {
      status: 200,
      data: new Blob([csv], { type: "text/csv;charset=utf-8" }),
      headers: { "content-type": "text/csv;charset=utf-8" },
      isBlob: true,
    };
  }

  if (path === "/admin/audit-trail" && m === "GET") {
    if (!actor || actor.role !== "administrator") {
      return { status: 403, data: { error: "forbidden: admin access required" } };
    }
    const limit = Number(params.limit || 10);
    const beforeId = params.before_id ? Number(params.before_id) : null;
    let list = [...db.audits].sort((a, b) => b.id - a.id);

    if (params.module) list = list.filter((x) => x.module.toUpperCase() === params.module.toUpperCase());
    if (params.action) list = list.filter((x) => x.action.toUpperCase() === params.action.toUpperCase());
    if (params.actor) list = list.filter((x) => (x.actor_username || "").toLowerCase().includes(params.actor.toLowerCase()));
    if (params.q) {
      const q = params.q.toLowerCase();
      list = list.filter(
        (x) =>
          (x.entity_key || "").toLowerCase().includes(q) ||
          (x.actor_username || "").toLowerCase().includes(q) ||
          x.action.toLowerCase().includes(q) ||
          x.module.toLowerCase().includes(q)
      );
    }
    if (params.date_from) list = list.filter((x) => x.occurred_at.slice(0, 10) >= params.date_from);
    if (params.date_to) list = list.filter((x) => x.occurred_at.slice(0, 10) <= params.date_to);
    if (beforeId) list = list.filter((x) => x.id < beforeId);

    const slice = list.slice(0, limit);
    const nextCursor = list.length > limit && slice.length > 0 ? slice[slice.length - 1].id : null;
    return { status: 200, data: { items: slice, nextCursor, limit } };
  }

  const auditDetailMatch = path.match(/^\/admin\/audit-trail\/(\d+)$/);
  if (auditDetailMatch && m === "GET") {
    if (!actor || actor.role !== "administrator") {
      return { status: 403, data: { error: "forbidden: admin access required" } };
    }
    const id = Number(auditDetailMatch[1]);
    const item = db.audits.find((x) => x.id === id);
    if (!item) return { status: 404, data: { error: "Audit tidak ditemukan" } };
    return { status: 200, data: { item } };
  }

  return { status: 404, data: { error: `Demo endpoint not mocked: ${m} ${path}` } };
}

// Axios adapter for Demo Mode
export const demoAxiosAdapter = async (config: any): Promise<any> => {
  const rawBody =
    typeof config.data === "string"
      ? (() => {
          try {
            return JSON.parse(config.data);
          } catch {
            return config.data;
          }
        })()
      : config.data;

  const fullUrl = config.url?.startsWith("http")
    ? config.url
    : `${config.baseURL || "/api/v1"}${config.url?.startsWith("/") ? "" : "/"}${config.url || ""}`;

  const res = handleMockRequest(config.method || "GET", fullUrl, rawBody, config.params);

  const axiosRes = {
    data: res.data,
    status: res.status,
    statusText: res.status >= 200 && res.status < 300 ? "OK" : "Error",
    headers: res.headers || { "content-type": "application/json" },
    config,
  };

  if (res.status >= 400) {
    const err: any = new Error(res.data?.error || `Request failed with status ${res.status}`);
    err.response = axiosRes;
    err.config = config;
    err.isAxiosError = true;
    throw err;
  }

  return axiosRes;
};

// Patch global window.fetch & EventSource in Demo Mode
let installed = false;
export function installDemoRuntime() {
  if (!IS_DEMO_MODE || installed) return;
  installed = true;

  const origFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (urlStr.includes("/api/v1/")) {
      const method = init?.method || "GET";
      let body: any = undefined;
      if (init?.body && typeof init.body === "string") {
        try {
          body = JSON.parse(init.body);
        } catch {
          body = init.body;
        }
      }
      const res = handleMockRequest(method, urlStr, body);
      if (res.status === 204) {
        return new Response(null, { status: 204 });
      }
      if (res.isBlob && res.data instanceof Blob) {
        return new Response(res.data, { status: res.status, headers: res.headers });
      }
      return new Response(JSON.stringify(res.data), {
        status: res.status,
        headers: { "Content-Type": "application/json" },
      });
    }
    return origFetch(input, init);
  };

  // No-op EventSource for /stream/ibc in Demo Mode so browser console stays clean
  const OrigEventSource = window.EventSource;
  (window as any).EventSource = class DemoEventSource {
    url: string;
    readyState = 1;
    onmessage: ((ev: MessageEvent) => void) | null = null;
    onerror: ((ev: Event) => void) | null = null;
    constructor(url: string | URL, init?: EventSourceInit) {
      this.url = String(url);
      if (!this.url.includes("/stream/ibc") && OrigEventSource) {
        return new OrigEventSource(url, init) as any;
      }
    }
    close() {
      this.readyState = 2;
    }
    addEventListener() {}
    removeEventListener() {}
    dispatchEvent() {
      return false;
    }
  };
}
