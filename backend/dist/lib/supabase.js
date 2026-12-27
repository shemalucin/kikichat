import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
/** Secret-key client. Bypasses row level security, so it never leaves the server. */
export const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, options);
/** A fresh client per request, so one visitor's session can never leak into another's. */
export const publicClient = () => createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, options);
