import { z } from 'zod'

const required = (name: string) =>
  z.string({ error: `${name} is missing` })
    .trim()
    .min(1, `${name} is empty`)
    .refine((value) => !value.includes('REPLACE_ME'), `${name} still has the placeholder value`)

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(10000),
  ADMIN_EMAIL: z.email().default('shemakiki1@gmail.com'),
  SUPABASE_URL: required('SUPABASE_URL').pipe(z.url('SUPABASE_URL must be a URL')),
  SUPABASE_PUBLISHABLE_KEY: required('SUPABASE_PUBLISHABLE_KEY'),
  SUPABASE_SECRET_KEY: required('SUPABASE_SECRET_KEY'),
  BREVO_API_KEY: required('BREVO_API_KEY')
    .refine((value) => !value.startsWith('xsmtpsib-'), 'BREVO_API_KEY is an SMTP key. Create an API key (starts with xkeysib-) in Brevo'),
  BREVO_SENDER_EMAIL: required('BREVO_SENDER_EMAIL').pipe(z.email('BREVO_SENDER_EMAIL must be a valid email')),
  BREVO_SENDER_NAME: z.string().trim().min(1).default('KikiChat'),
  OTP_HMAC_SECRET: z.string()
    .min(32, 'OTP_HMAC_SECRET must contain at least 32 characters')
    .refine((value) => !value.includes('REPLACE'), 'OTP_HMAC_SECRET must be replaced with a random secret'),
  OTP_TTL_SECONDS: z.coerce.number().int().min(300).max(900).default(600),
  APP_URL: z.url().default('https://kikichat.onrender.com'),
  CLIENT_ORIGINS: z.string().default('https://kikichat.onrender.com,https://www.kikichat.onrender.com,http://localhost:5173'),
  GOOGLE_CLIENT_ID: z.string().trim().optional(),
  GOOGLE_CLIENT_SECRET: z.string().trim().optional(),
  GOOGLE_REDIRECT_URI: z.url().optional(),
  GOOGLE_TOKEN_ENCRYPTION_KEY: z.string().trim().min(32).optional(),
  NVIDIA_API_KEY: z.string().trim().optional(),
  NVIDIA_MODEL: z.string().trim().min(1).default('nvidia/nemotron-3.5-lightning-30b-a3b'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
})

const parsed = schema.safeParse(process.env)
if (!parsed.success) {
  console.error('\\nThe backend cannot start. Set these environment variables in Render:')
  for (const issue of parsed.error.issues) console.error(`  - ${issue.message}`)
  console.error('')
  process.exit(1)
}

const productionOrigins = [
  'https://kikichat.onrender.com',
  'https://www.kikichat.onrender.com',
  'https://kikichat-admin-fixed.onrender.com',
]

export const env = {
  ...parsed.data,
  // Render hosts the public frontend and API as separate services.
  clientOrigins: [...new Set([...parsed.data.CLIENT_ORIGINS.split(','), ...productionOrigins]
    .map((origin) => origin.trim().replace(/\\/+$/, '')).filter(Boolean))],
}
