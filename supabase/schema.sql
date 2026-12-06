-- ============================================================
-- «Работа под учёбу»: база для входа, работодателей, работников и админа.
-- Как запустить: Supabase → SQL Editor → New query → вставить весь файл → Run.
-- Скрипт можно запускать повторно: он ничего не ломает и не удаляет данные.
-- ============================================================

begin;

-- ---------- Таблицы ----------

-- Профиль: одна строка на каждого зарегистрированного человека
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text,
  role        text not null default 'seeker' check (role in ('seeker', 'employer', 'admin')),
  full_name   text not null default '',
  company     text not null default '',   -- для работодателя
  phone       text not null default '',
  about       text not null default '',   -- для работника: пара слов о себе
  blocked     boolean not null default false,
  created_at  timestamptz not null default now()
);

-- Вакансии, которые размещают работодатели
create table if not exists public.jobs (
  id           bigint generated always as identity primary key,
  employer_id  uuid not null references public.profiles (id) on delete cascade,
  title        text not null check (length(trim(title)) between 2 and 120),
  company      text not null default '',
  city         text not null default '',
  pay          text not null default '',
  schedule     text not null default '',
  description  text not null default '' check (length(description) <= 4000),
  status       text not null default 'open' check (status in ('open', 'closed')),
  created_at   timestamptz not null default now()
);

-- Отклики работников на вакансии
create table if not exists public.applications (
  id          bigint generated always as identity primary key,
  job_id      bigint not null references public.jobs (id) on delete cascade,
  seeker_id   uuid not null references public.profiles (id) on delete cascade,
  message     text not null default '' check (length(message) <= 2000),
  status      text not null default 'new' check (status in ('new', 'invited', 'rejected')),
  created_at  timestamptz not null default now(),
  unique (job_id, seeker_id)               -- на одну вакансию откликаются один раз
);

create index if not exists jobs_employer_idx on public.jobs (employer_id);
create index if not exists apps_job_idx on public.applications (job_id);
create index if not exists apps_seeker_idx on public.applications (seeker_id);

-- ---------- Вспомогательные функции ----------
-- security definer: функция читает profiles в обход RLS, иначе правила зацикливаются

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select case when blocked then 'blocked' else role end from public.profiles where id = auth.uid()
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'admin', false)
$$;

-- Работодатель видит профиль работника, только если тот откликнулся на его вакансию
create or replace function public.applied_to_me(p_seeker uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.applications a join public.jobs j on j.id = a.job_id
    where a.seeker_id = p_seeker and j.employer_id = auth.uid())
$$;

-- Хозяин вакансии / откликался ли я — через функции, чтобы правила jobs и applications не ссылались друг на друга по кругу
create or replace function public.owns_job(p_job bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.jobs where id = p_job and employer_id = auth.uid())
$$;

create or replace function public.i_applied(p_job bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.applications where job_id = p_job and seeker_id = auth.uid())
$$;

create or replace function public.job_is_open(p_job bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.jobs where id = p_job and status = 'open')
$$;

-- ---------- Профиль создаётся сам при регистрации ----------
-- Роль берётся из формы регистрации, но стать админом так нельзя: только 'seeker' или 'employer'.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, role, full_name, company)
  values (
    new.id,
    new.email,
    case when new.raw_user_meta_data ->> 'role' = 'employer' then 'employer' else 'seeker' end,
    coalesce(left(new.raw_user_meta_data ->> 'full_name', 120), ''),
    coalesce(left(new.raw_user_meta_data ->> 'company', 120), '')
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

insert into public.profiles (id, email, role, full_name, company)
select id, email,
  case when raw_user_meta_data ->> 'role' = 'employer' then 'employer' else 'seeker' end,
  coalesce(left(raw_user_meta_data ->> 'full_name', 120), ''),
  coalesce(left(raw_user_meta_data ->> 'company', 120), '')
from auth.users
on conflict (id) do nothing;

-- ---------- Защита: роль и блокировку меняет только админ ----------
-- (из SQL Editor Supabase тоже можно — там нет пользователя, auth.uid() пустой)
create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.blocked is distinct from old.blocked
       or new.email is distinct from old.email or new.id is distinct from old.id then
      raise exception 'Менять роль, почту и блокировку может только админ';
    end if;
  end if;
  -- админ не может случайно снять админку сам с себя или заблокировать себя
  if auth.uid() is not null and old.id = auth.uid() and old.role = 'admin'
     and (new.role <> 'admin' or new.blocked) then
    raise exception 'Нельзя снять админку или заблокировать самого себя';
  end if;
  return new;
end $$;

drop trigger if exists protect_profile on public.profiles;
create trigger protect_profile
  before update on public.profiles
  for each row execute function public.protect_profile();

-- Работодатель меняет у отклика только статус (не текст и не автора)
create or replace function public.protect_application() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.job_id is distinct from old.job_id or new.seeker_id is distinct from old.seeker_id
       or new.message is distinct from old.message then
      raise exception 'У отклика можно менять только статус';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists protect_application on public.applications;
create trigger protect_application
  before update on public.applications
  for each row execute function public.protect_application();

-- Вакансию нельзя «передать» другому работодателю
create or replace function public.protect_job() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() and new.employer_id is distinct from old.employer_id then
    raise exception 'Нельзя менять владельца вакансии';
  end if;
  return new;
end $$;

drop trigger if exists protect_job on public.jobs;
create trigger protect_job
  before update on public.jobs
  for each row execute function public.protect_job();

-- ---------- Права доступа (Row Level Security) ----------
alter table public.profiles enable row level security;
alter table public.jobs enable row level security;
alter table public.applications enable row level security;

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin()
         or (public.my_role() = 'employer' and public.applied_to_me(id)));

drop policy if exists profiles_select_employers on public.profiles;

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using ((id = auth.uid() and not blocked) or public.is_admin())
  with check ((id = auth.uid() and not blocked) or public.is_admin());

drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles for delete to authenticated
  using (public.is_admin());

-- jobs: открытые вакансии видят все, даже без входа
drop policy if exists jobs_select on public.jobs;
create policy jobs_select on public.jobs for select to anon, authenticated
  using (status = 'open' or employer_id = auth.uid() or public.is_admin()
         or public.i_applied(id));

drop policy if exists jobs_insert on public.jobs;
create policy jobs_insert on public.jobs for insert to authenticated
  with check (employer_id = auth.uid() and public.my_role() in ('employer', 'admin'));

drop policy if exists jobs_update on public.jobs;
create policy jobs_update on public.jobs for update to authenticated
  using ((employer_id = auth.uid() and public.my_role() in ('employer', 'admin')) or public.is_admin())
  with check ((employer_id = auth.uid() and public.my_role() in ('employer', 'admin')) or public.is_admin());

drop policy if exists jobs_delete on public.jobs;
create policy jobs_delete on public.jobs for delete to authenticated
  using ((employer_id = auth.uid() and public.my_role() in ('employer', 'admin')) or public.is_admin());

-- applications
drop policy if exists apps_select on public.applications;
create policy apps_select on public.applications for select to authenticated
  using (public.is_admin()
         or (public.my_role() = 'seeker' and seeker_id = auth.uid())
         or (public.my_role() = 'employer' and public.owns_job(job_id)));

drop policy if exists apps_insert on public.applications;
create policy apps_insert on public.applications for insert to authenticated
  with check (seeker_id = auth.uid() and public.my_role() = 'seeker' and status = 'new'
              and public.job_is_open(job_id));

drop policy if exists apps_update on public.applications;
create policy apps_update on public.applications for update to authenticated
  using (public.is_admin() or (public.owns_job(job_id) and public.my_role() in ('employer', 'admin')))
  with check (public.is_admin() or (public.owns_job(job_id) and public.my_role() in ('employer', 'admin')));

drop policy if exists apps_delete on public.applications;
create policy apps_delete on public.applications for delete to authenticated
  using ((public.my_role() = 'seeker' and seeker_id = auth.uid()) or public.is_admin());

-- Права на таблицы для ролей Supabase (RLS выше решает, какие строки)
grant select on public.jobs to anon;
grant select, insert, update, delete on public.profiles, public.jobs, public.applications to authenticated;
grant execute on function public.my_role(), public.is_admin(), public.applied_to_me(uuid),
  public.owns_job(bigint), public.i_applied(bigint), public.job_is_open(bigint) to anon, authenticated;

commit;

-- ============================================================
-- КАК СДЕЛАТЬ СЕБЯ АДМИНОМ (один раз, после того как зарегистрируешься на сайте):
-- впиши свою почту вместо ПОЧТА и запусти только эту строку в SQL Editor:
--
--   update public.profiles set role = 'admin' where email = 'ПОЧТА';
--
-- Дальше других админов можно назначать прямо на сайте, во вкладке «Кабинет».
-- ============================================================
