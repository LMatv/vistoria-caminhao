-- Só para testar a migration num Postgres comum (fora do Supabase).
-- Imita o mínimo do Supabase: papéis anon/authenticated, auth.users, auth.uid() e o schema extensions.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, email text, is_anonymous boolean default false);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema extensions;
grant usage on schema public, auth, extensions to anon, authenticated;
grant select on auth.users to authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
