import { createClient } from '@supabase/supabase-js'
import { createDemoSupabase } from './demoSupabase'

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim()
const key = (import.meta.env.VITE_SUPABASE_KEY as string | undefined)?.trim()
const demoFlag = import.meta.env.VITE_DEMO_MODE === 'true'

export const isDemoMode = demoFlag && (!url || !key)

if (!isDemoMode && (!url || !key)) {
  throw new Error('VITE_SUPABASE_URL / VITE_SUPABASE_KEY belum diisi di .env.local')
}

export const supabase = isDemoMode ? createDemoSupabase() : createClient(url!, key!)

export const isProduction = !isDemoMode && import.meta.env.VITE_ENV === 'production'
