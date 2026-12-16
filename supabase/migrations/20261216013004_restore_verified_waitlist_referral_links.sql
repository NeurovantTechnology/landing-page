-- Re-capture waitlist intent when an existing Auth user updates their waitlist
-- metadata, and when a pending email confirmation completes. This keeps
-- already-verified users from getting stuck without a referral member row.
drop trigger if exists on_waitlist_signup_intent_created on auth.users;
drop trigger if exists on_waitlist_signup_intent_updated on auth.users;
drop trigger if exists on_waitlist_email_verified on auth.users;

create trigger on_waitlist_signup_intent_created
  after insert on auth.users
  for each row execute function private.capture_waitlist_signup_intent();

create trigger on_waitlist_signup_intent_updated
  after update of raw_user_meta_data, email_confirmed_at on auth.users
  for each row execute function private.capture_waitlist_signup_intent();
