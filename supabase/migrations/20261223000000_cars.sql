-- One row per physical car. The car signs in as its own auth user (device_user_id),
-- so the board never holds the owner's password or a secret key.
create table public.cars (
  id uuid primary key default gen_random_uuid(),
  topic text not null unique generated always as ('car:' || id::text) stored,
  owner_id uuid not null references auth.users (id) on delete cascade,
  device_user_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  max_power smallint not null default 60 check (max_power between 20 and 100),
  trim smallint not null default 0 check (trim between -30 and 30),
  created_at timestamptz not null default now()
);
create index cars_owner_id_idx on public.cars (owner_id);

alter table public.cars enable row level security;

-- Cars are created and removed only by the car-device function.
revoke all on public.cars from anon, authenticated;
grant select on public.cars to authenticated;
grant update (name, max_power, trim) on public.cars to authenticated;
grant select, insert, update, delete on public.cars to service_role;

create policy "Owners read their cars" on public.cars
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Owners tune their cars" on public.cars
  for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- Only a car and its owner may use that car's Realtime channel.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create function private.can_use_car_channel(channel_topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.cars
    where topic = channel_topic and (select auth.uid()) in (owner_id, device_user_id)
  );
$$;
revoke all on function private.can_use_car_channel(text) from public;
grant execute on function private.can_use_car_channel(text) to authenticated;

create policy "Car channel: receive" on realtime.messages
  for select to authenticated
  using (extension = 'broadcast' and private.can_use_car_channel((select realtime.topic())));
create policy "Car channel: send" on realtime.messages
  for insert to authenticated
  with check (extension = 'broadcast' and private.can_use_car_channel((select realtime.topic())));
