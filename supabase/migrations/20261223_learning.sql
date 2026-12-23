create table public.learning_events (
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 id uuid not null,
 payload jsonb not null,
 primary key(owner_id,id),
 check (payload->>'id' = id::text and length(payload::text) <= 100000)
);
alter table public.learning_events enable row level security;
revoke all on public.learning_events from anon, authenticated;
grant select, insert on public.learning_events to authenticated;
create policy read_own on public.learning_events for select to authenticated using (owner_id=auth.uid());
create policy append_own on public.learning_events for insert to authenticated with check (owner_id=auth.uid());
