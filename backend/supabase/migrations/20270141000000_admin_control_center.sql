-- KikiChat Admin Control Center: verification applications, suspension appeals, Help Center tracking
-- and the AI Management Center. Additive and idempotent; apply after 20270140000000_admin_panel.sql.
-- Every table here is read and written only by the Express backend (service role).

begin;

-- 1. Verification applications carry more detail for review ----------------------------------------
alter table public.verification_requests add column if not exists category text not null default 'creator';
alter table public.verification_requests drop constraint if exists verification_requests_category_check;
alter table public.verification_requests add constraint verification_requests_category_check
  check (category in ('creator', 'public_figure', 'brand', 'organization', 'journalist', 'other'));
alter table public.verification_requests add column if not exists links text[] not null default '{}';
alter table public.verification_requests add column if not exists known_as text not null default '';

-- 2. Appeals from suspended, banned or shadowbanned accounts ---------------------------------------
create table if not exists public.account_appeals (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default ('AP-' || upper(substr(md5(gen_random_uuid()::text), 1, 8))),
  user_id uuid not null references public.profiles(id) on delete cascade,
  email text not null default '',
  account_status text not null default '',
  message text not null check (char_length(btrim(message)) between 20 and 3000),
  status text not null default 'pending' check (status in ('pending', 'more_info', 'approved', 'rejected')),
  admin_response text not null default '',
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists account_appeals_one_open_idx
  on public.account_appeals(user_id) where status in ('pending', 'more_info');
create index if not exists account_appeals_status_created_idx on public.account_appeals(status, created_at desc);
alter table public.account_appeals enable row level security;
revoke all on public.account_appeals from anon, authenticated;

-- 3. Help Center tracking ------------------------------------------------------------------------------
alter table public.help_support_tickets add column if not exists resolved_at timestamptz;
alter table public.help_support_tickets add column if not exists internal_note text not null default '';
create index if not exists help_support_tickets_status_updated_idx on public.help_support_tickets(status, updated_at desc);

-- 4. AI Management Center --------------------------------------------------------------------------------
-- Providers speak the OpenAI-compatible chat completions API. A key comes either from a named server
-- environment variable or from an encrypted value saved by a Super Admin (AES-256-GCM, never returned).
create table if not exists public.ai_providers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(btrim(name)) between 2 and 60),
  base_url text not null check (base_url ~* '^https://'),
  api_key_env text not null default '' check (api_key_env ~ '^[A-Z0-9_]{0,64}$'),
  api_key_ciphertext text,
  api_key_last4 text not null default '',
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_models (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.ai_providers(id) on delete cascade,
  model text not null check (char_length(btrim(model)) between 2 and 160),
  label text not null check (char_length(btrim(label)) between 2 and 80),
  enabled boolean not null default true,
  is_default boolean not null default false,
  priority integer not null default 100 check (priority between 0 and 1000),
  created_at timestamptz not null default now(),
  unique (provider_id, model)
);
create unique index if not exists ai_models_single_default_idx on public.ai_models(is_default) where is_default;

create table if not exists public.ai_features (
  key text primary key check (key ~ '^[a-z_]{3,40}$'),
  name text not null,
  description text not null default '',
  enabled boolean not null default true,
  locked boolean not null default false,
  model_id uuid references public.ai_models(id) on delete set null,
  auto_select boolean not null default true,
  instructions text not null default '' check (char_length(instructions) <= 8000),
  temperature numeric(3, 2) not null default 0.3 check (temperature between 0 and 2),
  max_tokens integer not null default 1200 check (max_tokens between 50 and 8000),
  daily_limit_per_user integer not null default 0 check (daily_limit_per_user between 0 and 10000),
  audience text not null default 'everyone' check (audience in ('everyone', 'verified', 'premium', 'staff')),
  use_knowledge boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_knowledge_sources (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 140),
  kind text not null default 'document' check (kind in ('document', 'faq', 'policy', 'instructions')),
  content text not null check (char_length(btrim(content)) between 10 and 20000),
  feature_keys text[] not null default '{}',
  enabled boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_training_examples (
  id uuid primary key default gen_random_uuid(),
  feature_key text not null references public.ai_features(key) on delete cascade,
  prompt text not null check (char_length(btrim(prompt)) between 2 and 2000),
  ideal_response text not null check (char_length(btrim(ideal_response)) between 2 and 4000),
  enabled boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists ai_training_examples_feature_idx on public.ai_training_examples(feature_key, created_at desc);

create table if not exists public.ai_request_logs (
  id bigint generated always as identity primary key,
  feature_key text not null,
  provider_slug text not null default '',
  model text not null default '',
  user_id uuid references auth.users(id) on delete set null,
  status text not null check (status in ('ok', 'error', 'blocked', 'limited', 'disabled')),
  latency_ms integer not null default 0,
  error text not null default '',
  is_test boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists ai_request_logs_created_idx on public.ai_request_logs(created_at desc);
create index if not exists ai_request_logs_user_feature_idx on public.ai_request_logs(user_id, feature_key, created_at desc);

alter table public.ai_providers enable row level security;
alter table public.ai_models enable row level security;
alter table public.ai_features enable row level security;
alter table public.ai_knowledge_sources enable row level security;
alter table public.ai_training_examples enable row level security;
alter table public.ai_request_logs enable row level security;
revoke all on public.ai_providers, public.ai_models, public.ai_features, public.ai_knowledge_sources,
  public.ai_training_examples, public.ai_request_logs from anon, authenticated;

-- Seed the provider and model the backend already uses, plus disabled OpenAI-compatible options.
insert into public.ai_providers(slug, name, base_url, api_key_env, enabled) values
  ('nvidia', 'NVIDIA NIM', 'https://integrate.api.nvidia.com/v1', 'NVIDIA_API_KEY', true),
  ('vercel-ai-gateway', 'Vercel AI Gateway', 'https://ai-gateway.vercel.sh/v1', 'AI_GATEWAY_API_KEY', false),
  ('openai', 'OpenAI', 'https://api.openai.com/v1', 'OPENAI_API_KEY', false),
  ('groq', 'Groq', 'https://api.groq.com/openai/v1', 'GROQ_API_KEY', false)
on conflict(slug) do nothing;

insert into public.ai_models(provider_id, model, label, enabled, is_default, priority)
select p.id, 'nvidia/nemotron-3.5-lightning-30b-a3b', 'Nemotron 3.5 Lightning 30B', true,
  not exists (select 1 from public.ai_models where is_default), 10
from public.ai_providers p where p.slug = 'nvidia'
on conflict(provider_id, model) do nothing;

insert into public.ai_features(key, name, description, enabled, locked, temperature, max_tokens, daily_limit_per_user, use_knowledge) values
  ('writing_assistant', 'Writing assistant', 'AI assist in the post, caption, bio and group composers: draft from an idea, rewrite and translate.', true, false, 0.40, 4000, 0, false),
  ('help_center_assistant', 'KIKI AI (Help Center)', 'The Help Center assistant that answers questions about KikiChat using the help articles and knowledge base.', true, false, 0.25, 1200, 0, true),
  ('safety_screen', 'Safety screening', 'Screens every AI input and output for sexual content and appearance remarks. Always on to protect members.', true, true, 0.00, 150, 0, false)
on conflict(key) do nothing;

notify pgrst, 'reload schema';
commit;
