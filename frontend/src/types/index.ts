export interface User {
  user_id: string;
  email: string;
  name: string;
  picture?: string;
  created_at?: string;
}

export type ShiftType = string;

export interface ShiftTypeConfig {
  id: string;
  name: string;
  shortLabel?: string;
  short_name?: string;
  color: string;
  start_time?: string;
  end_time?: string;
  /** @deprecated use start_time */ startTime?: string;
  /** @deprecated use end_time */ endTime?: string;
  is_working?: boolean;
  order?: number;
}

export interface Shift {
  id: string;
  user_id: string;
  date: string;
  shift_type: ShiftType;
  start_time?: string;
  end_time?: string;
  note?: string;
  created_at?: string;
}

export interface CalendarEvent {
  id: string;
  user_id: string;
  date: string;
  title: string;
  start_time?: string;
  end_time?: string;
  location?: string;
  note?: string;
  created_at?: string;
}

export interface Note {
  id: string;
  user_id: string;
  date?: string;
  title?: string;
  content: string;
  created_at?: string;
  updated_at?: string;
}

export type HourBankMovementType = 'credit' | 'compensatory' | 'initial_balance' | 'correction';

export interface HourBankEntry {
  id: string;
  user_id: string;
  date: string;
  movement_type: HourBankMovementType;
  minutes: number;
  reason: string;
  observations?: string;
  balance_after: number;
  created_at?: string;
  updated_at?: string;
}

export interface Compensatory {
  id: string;
  user_id: string;
  date: string;
  minutes: number;
  is_full: boolean;
  original_shift_type?: string;
  original_start_time?: string;
  original_end_time?: string;
  work_start_time?: string;
  work_end_time?: string;
  hour_bank_entry_id?: string;
  created_at?: string;
  updated_at?: string;
}

export interface HourBankBalance {
  balance_minutes: number;
  total_credited: number;
  total_used: number;
  compensatory_count: number;
}

export interface HourBankAuditEntry {
  id: string;
  user_id: string;
  operation: string;
  entry_id?: string;
  service_date?: string;
  old_data?: Record<string, unknown>;
  new_data?: Record<string, unknown>;
  balance_before: number;
  balance_after: number;
  correction_reason?: string;
  timestamp: string;
}

export type GratificationType = 'hora_extra' | 'gratificacao' | 'premio';

export interface Gratification {
  id: string;
  user_id: string;
  date: string;
  gratification_type: GratificationType;
  value: number;
  note?: string;
  shift_id?: string;
  created_at?: string;
}

export interface MonthlyStats {
  month: string;
  total_gratifications: number;
  gratification_count: number;
  average_per_gratification: number;
  by_type: Record<string, { total: number; count: number }>;
  shifts_count: number;
  shifts_by_type: Record<string, number>;
}

export interface YearlyStats {
  year: string;
  total_gratifications: number;
  gratification_count: number;
  average_per_gratification: number;
  average_monthly: number;
  projection_annual: number;
  by_month: Record<string, { total: number; count: number }>;
  by_type: Record<string, { total: number; count: number }>;
}

export interface ComparisonStats {
  months: { month: string; total: number; count: number }[];
}

export const GRATIFICATION_LABELS: Record<GratificationType, string> = {
  hora_extra: 'Hora Extra',
  gratificacao: 'Gratificação',
  premio: 'Prémio',
};

export const GRATIFICATION_COLORS: Record<GratificationType, string> = {
  hora_extra: '#3B82F6',
  gratificacao: '#10B981',
  premio: '#F59E0B',
};
