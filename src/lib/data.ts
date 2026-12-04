// Typed helpers around supabase-js for the app.
import { supabase } from './supabase'
import { DEFAULT_RULES, mergeRules, type RulesConfig } from '../../supabase/functions/_shared/core/rules'
import type { Zone } from '../../supabase/functions/_shared/core/types'

export interface SettingsRow {
  hr_max: number | null
  zones: Zone[] | null
  easy_hr_min: number | null
  easy_hr_max: number | null
  location_name: string | null
  latitude: number | null
  longitude: number | null
  timezone: string
  football_days: number[]
  inhaler_reminder_enabled: boolean
  inhaler_reminder_minutes: number
  morning_check_time: string | null
  morning_check_mode: 'changes' | 'daily'
}

export const EMPTY_SETTINGS: SettingsRow = {
  hr_max: null, zones: null, easy_hr_min: null, easy_hr_max: null, location_name: null, latitude: null, longitude: null,
  timezone: 'Europe/Amsterdam', football_days: [], inhaler_reminder_enabled: false, inhaler_reminder_minutes: 30, morning_check_time: null, morning_check_mode: 'changes',
}

export async function getSettings(): Promise<SettingsRow> {
  const { data, error } = await supabase.from('settings').select('*').maybeSingle()
  if (error) throw error
  return { ...EMPTY_SETTINGS, ...(data ?? {}) }
}

export async function saveSettings(s: Partial<SettingsRow>): Promise<void> {
  const { data: u } = await supabase.auth.getUser()
  const { error } = await supabase.from('settings').upsert({ user_id: u.user!.id, ...s })
  if (error) throw error
}

export async function getRules(): Promise<RulesConfig> {
  const { data, error } = await supabase.from('rules').select('config').maybeSingle()
  if (error) throw error
  return mergeRules(data?.config)
}

export async function saveRules(r: RulesConfig): Promise<void> {
  const { data: u } = await supabase.auth.getUser()
  // only store values that differ from the defaults
  const diff = Object.fromEntries(Object.entries(r).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify((DEFAULT_RULES as never)[k])))
  const { error } = await supabase.from('rules').upsert({ user_id: u.user!.id, config: diff })
  if (error) throw error
}

export interface PolarLink { polar_user_id: number | null; linked_at: string | null; token_expires_at: string | null; last_sync_at: string | null; last_sync_status: string | null }

export async function getPolarLink(): Promise<PolarLink | null> {
  const { data, error } = await supabase.from('polar_link').select('*').maybeSingle()
  if (error) throw error
  return data
}

export async function polarAction<T = Record<string, unknown>>(action: 'start' | 'disconnect' | 'sync'): Promise<T> {
  const { data, error } = await supabase.functions.invoke('polar-auth', { body: { action } })
  if (error) {
    let msg = 'Er ging iets mis.'
    try { msg = (await (error as { context?: Response }).context?.json())?.error ?? msg } catch { /* ignore */ }
    throw new Error(msg)
  }
  return data as T
}
