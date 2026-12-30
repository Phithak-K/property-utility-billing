export type RoomStatus = "VACANT" | "OCCUPIED" | "MAINTENANCE";
export type UtilityType = "WATER" | "ELECTRIC";
export type InvoiceStatus = "UNPAID" | "PENDING_VERIFY" | "PAID" | "OVERDUE" | "VOID";
export type UserRole = "OWNER" | "TENANT";

export interface AuthUser {
  role: UserRole;
  display_name: string;
  room_id?: string;
  room_number?: string;
}

export interface AuthResponse {
  user: AuthUser;
}

export interface PublicRoom {
  id: string;
  room_number: string;
  floor: number;
  area_sqm: string;
  base_rent: string;
  common_fee_total: string;
  status: RoomStatus;
}

export interface TenantPortalData {
  room: Room;
  invoices: Invoice[];
}

export type TariffCalcMode = "FLAT" | "TIERED";

export interface TariffTier {
  up_to?: string | null;
  rate: string;
}

export interface TariffConfig {
  unit_rate?: string;
  minimum_charge?: string;
  tiers?: TariffTier[];
}

export interface UtilityTariff {
  id: string;
  utility_type: UtilityType;
  calc_mode: TariffCalcMode;
  rate_config: TariffConfig;
  effective_from: string;
  is_active: boolean;
  created_at: string;
}

export interface UpdateTariffPayload {
  utility_type: UtilityType;
  calc_mode: TariffCalcMode;
  rate_config: TariffConfig;
  effective_from?: string;
}

export interface HealthResponse {
  status: string;
  database: string;
  uptime_seconds: number;
  uptime_human: string;
  cron: {
    active: boolean;
    schedule: string;
    next_run_at?: string;
    last_run_at?: string;
  };
  timestamp: string;
}

export interface MonthlyComparisonPoint {
  period: string;
  total_billed: string;
  total_paid: string;
  unpaid_amount: string;
}

export interface AnomalyAlert {
  room_number: string;
  utility_type: UtilityType;
  usage_units: string;
  note: string;
}

export interface DashboardSummary {
  current_period: string;
  previous_period: string;
  revenue_this_month: string;
  revenue_last_month: string;
  unpaid_balance: string;
  total_rooms: number;
  occupied_rooms: number;
  vacant_rooms: number;
  maintenance_rooms: number;
  occupancy_rate_percent: string;
  anomaly_count: number;
  anomalies: AnomalyAlert[];
  comparison: MonthlyComparisonPoint[];
}

export interface Room {
  id: string;
  room_number: string;
  floor: number;
  area_sqm: string;
  base_rent: string;
  common_fee_per_sqm: string;
  common_fee_total: string;
  status: RoomStatus;
  tenant_name: string;
  tenant_phone: string;
  updated_at: string;
}

export interface MeterRow {
  id?: string;
  room_id: string;
  room_number: string;
  floor: number;
  tenant_name: string;
  billing_period: string;
  utility_type: UtilityType;
  prev_reading: string;
  curr_reading: string;
  usage_units: string;
  recorded: boolean;
  is_anomaly: boolean;
  anomaly_note: string;
  recorded_by: string;
  updated_at?: string;
}

export interface RecordMeterPayload {
  room_id: string;
  billing_period: string;
  utility_type: UtilityType;
  prev_reading: string;
  curr_reading: string;
  recorded_by: string;
}

export interface Invoice {
  id: string;
  invoice_code: string;
  room_id: string;
  room_number: string;
  floor: number;
  tenant_name: string;
  billing_period: string;
  rent_amount: string;
  common_fee_amount: string;
  water_amount: string;
  electric_amount: string;
  late_fee_amount: string;
  total_amount: string;
  status: InvoiceStatus;
  idempotency_key: string;
  due_date: string;
  paid_at: string | null;
  payment_slip_data?: string;
  slip_submitted_at?: string | null;
  slip_reject_reason?: string;
  created_at: string;
}

export interface BillingRunResult {
  billing_period: string;
  total_rooms: number;
  created_count: number;
  skipped_count: number;
  missing_meters_count: number;
  missing_meter_rooms?: string[];
  failed_count: number;
  total_billed: string;
  errors?: string[];
}

export interface AuditLog {
  id: string;
  entity_type: string;
  entity_id: string;
  action:
    | "METER_RECORDED"
    | "METER_UPDATED"
    | "INVOICE_GENERATED"
    | "INVOICE_PAID"
    | "INVOICE_VOIDED"
    | "TARIFF_UPDATED"
    | "INVOICE_OVERDUE"
    | "SLIP_SUBMITTED"
    | "SLIP_REJECTED"
    | "ROOM_UPDATED";
  actor: string;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  created_at: string;
}

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ?? "http://localhost:8002";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });

  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) msg = body.error;
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(res.status, msg);
  }

  return (await res.json()) as T;
}

export const api = {
  ownerLogin(username: string, password: string): Promise<AuthResponse> {
    return request<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
  },

  tenantLogin(roomNumber: string, phone: string): Promise<AuthResponse> {
    return request<AuthResponse>("/api/auth/tenant-login", {
      method: "POST",
      body: JSON.stringify({ room_number: roomNumber, phone }),
    });
  },

  logout(): Promise<{ status: string }> {
    return request<{ status: string }>("/api/auth/logout", {
      method: "POST",
    });
  },

  getMe(): Promise<AuthUser> {
    return request<AuthUser>("/api/auth/me");
  },

  async listPublicRooms(): Promise<PublicRoom[]> {
    const data = await request<{ rooms: PublicRoom[] }>("/api/public/rooms");
    return data.rooms;
  },

  async listPublicTariffs(): Promise<UtilityTariff[]> {
    const data = await request<{ tariffs: UtilityTariff[] }>("/api/public/tariffs");
    return data.tariffs;
  },

  async listTariffs(): Promise<UtilityTariff[]> {
    const data = await request<{ tariffs: UtilityTariff[] }>("/api/tariffs");
    return data.tariffs;
  },

  updateTariff(payload: UpdateTariffPayload): Promise<UtilityTariff> {
    return request<UtilityTariff>("/api/tariffs", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  getTenantMe(): Promise<TenantPortalData> {
    return request<TenantPortalData>("/api/tenant/me");
  },

  submitTenantSlip(
    invoiceId: string,
    slipDataUrl: string
  ): Promise<{ id: string; status: InvoiceStatus; slip_submitted_at: string }> {
    return request<{ id: string; status: InvoiceStatus; slip_submitted_at: string }>(
      `/api/tenant/invoices/${encodeURIComponent(invoiceId)}/slip`,
      {
        method: "POST",
        body: JSON.stringify({ slip_data_url: slipDataUrl }),
      }
    );
  },

  getHealth(): Promise<HealthResponse> {
    return request<HealthResponse>("/api/health");
  },

  getDashboardSummary(period?: string): Promise<DashboardSummary> {
    const qs = period ? `?period=${encodeURIComponent(period)}` : "";
    return request<DashboardSummary>(`/api/dashboard/summary${qs}`);
  },

  async listRooms(): Promise<Room[]> {
    const data = await request<{ rooms: Room[] }>("/api/rooms");
    return data.rooms;
  },

  updateRoom(
    id: string,
    payload: {
      status: RoomStatus;
      tenant_name: string;
      tenant_phone: string;
      force_checkout?: boolean;
    }
  ): Promise<Room> {
    return request<Room>(`/api/rooms/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  async listMeters(period: string): Promise<{ billing_period: string; readings: MeterRow[] }> {
    return request<{ billing_period: string; readings: MeterRow[] }>(
      `/api/meters?period=${encodeURIComponent(period)}`
    );
  },

  recordMeter(payload: RecordMeterPayload): Promise<MeterRow> {
    return request<MeterRow>("/api/meters", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async listInvoices(period?: string): Promise<Invoice[]> {
    const qs = period ? `?period=${encodeURIComponent(period)}` : "";
    const data = await request<{ invoices: Invoice[] }>(`/api/invoices${qs}`);
    return data.invoices;
  },

  generateInvoices(billingPeriod: string, actor = "admin-ui"): Promise<BillingRunResult> {
    return request<BillingRunResult>("/api/invoices/generate", {
      method: "POST",
      body: JSON.stringify({ billing_period: billingPeriod, actor }),
    });
  },

  markInvoicePaid(id: string): Promise<{ id: string; status: InvoiceStatus; paid_at: string }> {
    return request<{ id: string; status: InvoiceStatus; paid_at: string }>(
      `/api/invoices/${encodeURIComponent(id)}/pay`,
      { method: "POST" }
    );
  },

  voidInvoice(id: string): Promise<{ id: string; status: InvoiceStatus }> {
    return request<{ id: string; status: InvoiceStatus }>(
      `/api/invoices/${encodeURIComponent(id)}/void`,
      { method: "POST" }
    );
  },

  rejectInvoiceSlip(
    id: string,
    reason: string
  ): Promise<{ id: string; status: InvoiceStatus; slip_reject_reason: string }> {
    return request<{ id: string; status: InvoiceStatus; slip_reject_reason: string }>(
      `/api/invoices/${encodeURIComponent(id)}/reject-slip`,
      {
        method: "POST",
        body: JSON.stringify({ reason }),
      }
    );
  },

  notifyInvoice(id: string): Promise<{ channel: string; delivered: boolean; message: string }> {
    return request<{ channel: string; delivered: boolean; message: string }>(
      `/api/invoices/${encodeURIComponent(id)}/notify`,
      { method: "POST" }
    );
  },

  processOverdueInvoices(): Promise<{
    checked_date: string;
    updated_count: number;
    late_fee_per_bill: string;
    total_late_fees: string;
  }> {
    return request("/api/invoices/process-overdue", { method: "POST" });
  },

  getInvoicesExportUrl(period?: string): string {
    const qs = period ? `?period=${encodeURIComponent(period)}` : "";
    return `${API_BASE}/api/invoices/export${qs}`;
  },

  async listAuditLogs(limit = 100): Promise<AuditLog[]> {
    const data = await request<{ logs: AuditLog[] }>(`/api/audit-logs?limit=${limit}`);
    return data.logs;
  },
};
