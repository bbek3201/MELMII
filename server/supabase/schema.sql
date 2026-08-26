-- Optional schema for future use. The MVP does not require login and does
-- not persist chat history (see README limitations), so this is not on the
-- critical path of the app today. Provided so Supabase can be extended
-- later (e.g. a settings screen for editing the SOS contact) without
-- redesigning storage from scratch.

create table if not exists emergency_contacts (
  id uuid primary key default gen_random_uuid(),
  device_id text not null unique,
  phone_number text not null,
  sms_message text not null default 'Надад тусламж хэрэгтэй байна. Энэ бол миний одоогийн байршил.',
  created_at timestamptz not null default now()
);
