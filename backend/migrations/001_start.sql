create table stores (
  id text primary key,
  name text not null,
  owner text not null,
  email text not null default '',
  phone text not null default '',
  alerts jsonb not null default '{"whatsapp":true,"email":true,"opened":true,"three_days":true,"one_day":true,"result":true}',
  setup_done boolean not null default false,
  demo boolean not null default false,
  expires_at timestamptz,
  -- Results from before this store used ChargeGuard, as {"2026-11": {"won": 5, "lost": 1}}
  past_results jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- Supabase Auth keeps emails and passwords. The id is the one it gave the person.
create table users (
  id uuid primary key,
  store_id text not null unique references stores on delete cascade,
  created_at timestamptz not null default now()
);

create table sessions (
  token_hash text primary key,
  store_id text not null references stores on delete cascade,
  user_id uuid references users on delete cascade,
  expires_at timestamptz not null
);
create index on sessions (store_id);

create table connections (
  id text primary key,
  store_id text not null references stores on delete cascade,
  service text not null,
  sample boolean not null,
  secrets bytea,
  details jsonb not null default '{}',
  state text not null default 'working' check (state in ('working', 'failing')),
  error text,
  checked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (store_id, service)
);

create table files (
  id text primary key,
  store_id text not null references stores on delete cascade,
  name text not null,
  type text not null,
  size int not null,
  body bytea not null,
  created_at timestamptz not null default now()
);
create index on files (store_id);

create table orders (
  store_id text not null references stores on delete cascade,
  number text not null,
  amount bigint,
  email text,
  phone text,
  customer text,
  item text,
  ordered_on date,
  courier text,
  tracking text,
  primary key (store_id, number)
);

create table disputes (
  id text primary key,
  store_id text not null references stores on delete cascade,
  gateway text not null,
  external_id text not null,
  sample boolean not null default false,
  number text not null,
  customer text not null,
  email text,
  phone text,
  reason text not null,
  claim text not null default '',
  amount bigint not null,
  currency text not null,
  stage text not null default 'open' check (stage in ('open', 'bank', 'closed')),
  outcome text check (outcome in ('Won', 'Lost', 'Closed')),
  flag text check (flag in ('more', 'failed', 'again', 'unclear', 'order')),
  note text,
  -- What is happening right now, shown while a job runs.
  working text check (working in ('draft', 'send', 'accept')),
  draft text not null default '',
  typed_order jsonb,
  -- Payment facts from the gateway, as label and value.
  payment jsonb,
  opened_at timestamptz not null,
  reply_by timestamptz,
  changed_at timestamptz,
  reminded smallint not null default 0,
  version int not null default 1,
  unique (store_id, gateway, external_id)
);
create index on disputes (store_id, stage, reply_by);

create table proof (
  id text primary key,
  dispute_id text not null references disputes on delete cascade,
  position int not null,
  name text not null,
  source text not null,
  found boolean not null,
  size int not null default 0,
  file_id text references files on delete cascade,
  unique (dispute_id, name)
);

create table policies (
  store_id text not null references stores on delete cascade,
  id text not null,
  position int not null,
  name text not null,
  text text not null default '',
  updated_at timestamptz,
  primary key (store_id, id)
);

-- The exact copy of every reply. Text, policies and proof stay as they were when it was approved.
create table submissions (
  id text primary key,
  store_id text not null references stores on delete cascade,
  dispute_id text not null references disputes on delete cascade,
  kind text not null check (kind in ('send', 'accept', 'by_hand')),
  state text not null check (state in ('scheduled', 'sending', 'sent', 'undone', 'failed')),
  packet jsonb not null,
  before jsonb not null,
  undo_until timestamptz not null,
  error text,
  created_at timestamptz not null default now()
);
create index on submissions (dispute_id, created_at desc);

create table activity (
  id bigint generated always as identity primary key,
  store_id text not null references stores on delete cascade,
  dispute_id text references disputes on delete cascade,
  at timestamptz not null default now(),
  kind text not null check (kind in ('new', 'proof', 'sent', 'won', 'lost', 'edit', 'warn')),
  text text not null,
  who text not null
);
create index on activity (store_id, at desc, id desc);
create index on activity (dispute_id);

create table webhook_events (
  connection_id text not null references connections on delete cascade,
  event_id text not null,
  type text not null,
  received_at timestamptz not null default now(),
  primary key (connection_id, event_id)
);

create table jobs (
  id bigint generated always as identity primary key,
  store_id text references stores on delete cascade,
  kind text not null,
  payload jsonb not null default '{}',
  due_at timestamptz not null default now(),
  state text not null default 'waiting' check (state in ('waiting', 'running', 'done', 'failed')),
  tries int not null default 0,
  locked_until timestamptz,
  error text,
  created_at timestamptz not null default now()
);
create index on jobs (due_at) where state in ('waiting', 'running');
create index on jobs (store_id) where state in ('waiting', 'running');

-- Answers to past actions, so a repeated request runs once.
create table answers (
  store_id text not null references stores on delete cascade,
  key text not null,
  answer jsonb,
  created_at timestamptz not null default now(),
  primary key (store_id, key)
);

-- Counters for rate limits and daily caps.
create table counters (
  key text not null,
  starts_at timestamptz not null,
  n int not null default 1,
  primary key (key, starts_at)
);
