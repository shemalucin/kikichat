import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

const envFile = fileURLToPath(new URL('../../.env', import.meta.url))
if (existsSync(envFile)) process.loadEnvFile(envFile)

const required = (name: string) =>
  z.string({ error: `${name} is missing` })
    .trim()
    .min(1, `${name} is empty`)
    .refine((value) => !value.includes('REPLACE_ME'), `${name} still has the placeholder value`)

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  SUPABASE_URL: required('SUPABASE_URL').pipe(z.url('SUPABASE_URL must be a URL')),
  SUPABASE_PUBLISHABLE_KEY: required('SUPABASE_PUBLISHABLE_KEY'),
  SUPABASE_SECRET_KEY: required('SUPABASE_SECRET_KEY'),
  BREVO_API_KEY: required('BREVO_API_KEY'),
  BREVO_SENDER_EMAIL: required('BREVO_SENDER_EMAIL').pipe(z.email('BREVO_SENDER_EMAIL must be a valid email')),
  BREVO_SENDER_NAME: z.string().trim().min(1).default('KikiChat'),
  OTP_HMAC_SECRET: z.string()
    .min(32, 'OTP_HMAC_SECRET must contain at least 32 characters')
    .refine((value) => !value.includes('REPLACE'), 'OTP_HMAC_SECRET must be replaced with a random secret'),
  OTP_TTL_SECONDS: z.coerce.number().int().min(300).max(900).default(600),
  APP_URL: z.url().default('http://localhost:5173'),
  CLIENT_ORIGINS: z.string().default('http://localhost:5173'),
  // Set to the number of reverse proxies in front of the server when deployed.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
})

const parsed = schema.safeParse(process.env)
if (!parsed.success) {
  console.error('\nThe backend cannot start. Fix backend/.env (see backend/.env.example):')
  for (const issue of parsed.error.issues) console.error(`  - ${issue.message}`)
  console.error('')
  process.exit(1)
}

export const env = {
  ...parsed.data,
  clientOrigins: parsed.data.CLIENT_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean),
}
