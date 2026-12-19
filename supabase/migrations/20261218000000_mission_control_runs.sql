-- One row each time a workflow starts working; feeds the homepage activity chart.
create table public.mission_control_runs (
  id bigint generated always as identity primary key,
  workflow_key text not null,
  started_at timestamptz not null default now()
);
create index mission_control_runs_started_at_idx on public.mission_control_runs (started_at desc);

alter table public.mission_control_runs enable row level security;
revoke all on table public.mission_control_runs from anon, authenticated;
grant select (started_at) on table public.mission_control_runs to anon, authenticated;
create policy "Public can read run times" on public.mission_control_runs for select to anon, authenticated using (true);

create function private.log_mission_control_run() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'working' and (tg_op = 'INSERT' or old.status is distinct from 'working') then
    insert into public.mission_control_runs (workflow_key) values (new.workflow_key);
  end if;
  return new;
end $$;

create trigger mission_control_log_run
  after insert or update of status on public.mission_control_activity
  for each row execute function private.log_mission_control_run();
