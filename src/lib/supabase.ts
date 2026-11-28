import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
// Publishable key: public by design, all data is protected by RLS.
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

export const configOk = Boolean(url && key)

// Captured before supabase-js consumes the URL fragment: a link from a
// "set/forgot password" e-mail lands here with type=recovery or type=invite.
export const arrivedForPassword = /type=(recovery|invite)/.test(window.location.hash)

export const supabase: SupabaseClient = createClient(url ?? 'http://invalid.local', key ?? 'missing', {
  // implicit flow: e-mail links also work when opened in another browser than
  // the one that requested them (iPhone home-screen app → Safari).
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
})

export const functionsUrl = (name: string) => `${url}/functions/v1/${name}`
