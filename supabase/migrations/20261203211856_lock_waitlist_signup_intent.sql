-- Capture referral intent only when a Supabase Auth user is first created.
-- Finalize the waitlist row after email verification, using the captured values
-- rather than mutable user metadata.

create table private.waitlist_signup_intents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  referral_code text not null default '',
  created_at timestamptz not null default now()
);

alter table private.waitlist_signup_intents enable row level security;
revoke all on table private.waitlist_signup_intents from public, anon, authenticated, service_role;

create or replace function private.provision_verified_waitlist_member(
  member_user_id uuid,
  member_verified_at timestamptz
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  signup_intent private.waitlist_signup_intents%rowtype;
  referral_code_value text;
  referrer_id uuid;
begin
  if member_user_id is null or member_verified_at is null then
    return;
  end if;

  select * into signup_intent
  from private.waitlist_signup_intents
  where user_id = member_user_id;

  if not found then
    return;
  end if;

  select m.user_id into referrer_id
  from public.waitlist_members m
  where m.referral_code = signup_intent.referral_code
    and m.user_id <> member_user_id;

  referral_code_value := substr(md5(gen_random_uuid()::text), 1, 16);
  insert into public.waitlist_members(user_id, display_name, referral_code, referred_by_user_id, verified_at)
  values (member_user_id, signup_intent.display_name, referral_code_value, referrer_id, member_verified_at)
  on conflict (user_id) do nothing;

  delete from private.waitlist_signup_intents
  where user_id = member_user_id;
end;
$$;
revoke all on function private.provision_verified_waitlist_member(uuid, timestamptz)
  from public, anon, authenticated, service_role;

create or replace function private.capture_waitlist_signup_intent() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  display_name_value text;
  referral_code_value text;
begin
  if new.raw_user_meta_data ->> 'signup_context' is distinct from 'waitlist' then
    return new;
  end if;

  display_name_value := left(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 40);
  if display_name_value = '' then
    display_name_value := 'Neurovant member';
  end if;

  referral_code_value := lower(trim(coalesce(new.raw_user_meta_data ->> 'referral_code', '')));
  if referral_code_value !~ '^[a-f0-9]{16}$' then
    referral_code_value := '';
  end if;

  insert into private.waitlist_signup_intents(user_id, display_name, referral_code)
  values (new.id, display_name_value, referral_code_value)
  on conflict (user_id) do nothing;

  if new.email_confirmed_at is not null then
    perform private.provision_verified_waitlist_member(new.id, new.email_confirmed_at);
  end if;

  return new;
end;
$$;
revoke all on function private.capture_waitlist_signup_intent() from public, anon, authenticated, service_role;

create or replace function private.finalize_waitlist_signup_intent() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null then
    perform private.provision_verified_waitlist_member(new.id, new.email_confirmed_at);
  end if;
  return new;
end;
$$;
revoke all on function private.finalize_waitlist_signup_intent() from public, anon, authenticated, service_role;

drop trigger if exists on_waitlist_email_verified on auth.users;
drop function if exists private.provision_verified_waitlist_member();
create trigger on_waitlist_signup_intent_created
  after insert on auth.users
  for each row execute function private.capture_waitlist_signup_intent();

create trigger on_waitlist_email_verified
  after update of email_confirmed_at on auth.users
  for each row execute function private.finalize_waitlist_signup_intent();
