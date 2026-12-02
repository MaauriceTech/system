-- 0001: lookup tables and core tables (SPEC Section 7).
-- Names are snake_case; the API maps them to camelCase.

create extension if not exists pgcrypto;

-- Lookup tables: changing a list is a data change, not a migration.
create table public.ref_service_types (name text primary key);
create table public.ref_areas (name text primary key);

insert into public.ref_service_types (name) values
  ('Shopping'), ('Delivery'), ('Document collection'), ('Queueing');
insert into public.ref_areas (name) values
  ('Nyeri CBD'), ('Karatina'), ('Ruringu'), ('Kamakwa'), ('Mukurweini'), ('Othaya');

-- Keeps updated_at current.
create function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  email text not null unique check (email = lower(email)),
  phone text check (phone ~ '^\+254[0-9]{9}$'),
  role text not null check (role in ('customer', 'provider', 'admin')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now()
);

-- The role never changes after registration.
create function public.users_role_immutable() returns trigger
language plpgsql as $$
begin
  if new.role is distinct from old.role then
    raise exception 'The role of a user cannot be changed';
  end if;
  return new;
end;
$$;

create trigger users_role_immutable
  before update on public.users
  for each row execute function public.users_role_immutable();

create table public.provider_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users (id) on delete cascade,
  service_type text not null references public.ref_service_types (name),
  area text not null references public.ref_areas (name),
  price integer not null check (price between 50 and 5000),
  express_fee integer,
  is_available boolean not null default true,
  express_eligible boolean not null default false,
  admin_verified boolean not null default false,
  verification_requested boolean not null default false,
  verification_requested_at timestamptz,
  accepts_express boolean not null default false,
  commission_owed integer not null default 0 check (commission_owed >= 0),
  commission_blocked boolean not null default false,
  rating numeric(2, 1) not null default 0 check (rating between 0 and 5),
  rating_count integer not null default 0 check (rating_count >= 0),
  completed_count integer not null default 0 check (completed_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint express_fee_range check (
    express_fee is null or (express_fee >= price and express_fee <= 10000)
  )
);

create index provider_profiles_listing_idx
  on public.provider_profiles (service_type, area);

create trigger provider_profiles_updated_at
  before update on public.provider_profiles
  for each row execute function public.set_updated_at();

create table public.errands (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.users (id),
  provider_id uuid not null references public.users (id),
  retry_of uuid references public.errands (id),
  service_type text not null references public.ref_service_types (name),
  area text not null references public.ref_areas (name),
  urgency text not null check (urgency in ('standard', 'scheduled', 'express')),
  scheduled_for timestamptz,
  description text not null check (char_length(description) between 10 and 500),
  status text not null default 'pending' check (
    status in ('pending', 'accepted', 'rejected', 'in_progress', 'completed', 'confirmed', 'cancelled')
  ),
  service_fee integer not null check (service_fee > 0),
  commission_amount integer check (commission_amount >= 0),
  completed_at timestamptz,
  auto_confirmed boolean not null default false,
  proof_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint scheduled_for_matches_urgency check (
    (urgency = 'scheduled' and scheduled_for is not null)
    or (urgency <> 'scheduled' and scheduled_for is null)
  )
);

create index errands_customer_idx on public.errands (customer_id, created_at desc);
create index errands_provider_idx on public.errands (provider_id, created_at desc);
create index errands_status_idx on public.errands (status);
create index errands_retry_of_idx on public.errands (retry_of);

-- Stops a second identical pending request.
create unique index errands_no_duplicate_pending
  on public.errands (customer_id, provider_id, service_type, area, md5(description))
  where status = 'pending';

create trigger errands_updated_at
  before update on public.errands
  for each row execute function public.set_updated_at();

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  errand_id uuid not null references public.errands (id) on delete cascade,
  sender_id uuid not null references public.users (id),
  text text not null check (char_length(text) between 1 and 1000),
  sent_at timestamptz not null default now()
);

create index messages_errand_idx on public.messages (errand_id, sent_at);

create table public.ratings (
  id uuid primary key default gen_random_uuid(),
  errand_id uuid not null unique references public.errands (id) on delete cascade,
  customer_id uuid not null references public.users (id),
  provider_id uuid not null references public.users (id),
  score integer not null check (score between 1 and 5),
  comment text check (comment is null or char_length(comment) <= 300),
  created_at timestamptz not null default now()
);

create index ratings_provider_idx on public.ratings (provider_id, created_at desc);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  errand_id uuid not null unique references public.errands (id) on delete cascade,
  service_fee integer not null,
  commission_amount integer not null,
  provider_earnings integer not null,
  created_at timestamptz not null default now()
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  errand_id uuid not null references public.errands (id) on delete cascade,
  reporter_id uuid not null references public.users (id),
  reason text not null check (char_length(reason) between 10 and 500),
  status text not null default 'open' check (status in ('open', 'upheld', 'dismissed')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.users (id)
);

create index reports_errand_idx on public.reports (errand_id);
create index reports_status_idx on public.reports (status);

create table public.commission_payments (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.users (id),
  amount integer not null check (amount > 0),
  phone text not null,
  checkout_request_id text unique,
  merchant_request_id text,
  status text not null default 'pending' check (status in ('pending', 'success', 'failed', 'cancelled')),
  mpesa_receipt text,
  result_code integer,
  result_desc text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index commission_payments_provider_idx
  on public.commission_payments (provider_id, created_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  errand_id uuid references public.errands (id) on delete cascade,
  kind text not null check (
    kind in ('scheduled_reminder_24h', 'scheduled_reminder_1h', 'request_rejected')
  ),
  message text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  -- A notification is never created twice. A null errand counts as its own value.
  constraint notifications_unique unique nulls not distinct (user_id, errand_id, kind)
);

create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- Used only for the dev clock offset and the mock Daraja outcome.
create table public.app_settings (
  key text primary key,
  value jsonb not null
);
