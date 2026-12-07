begin;

create table if not exists public.candidate_resumes (
  profile_id uuid primary key references public.profiles(id) on delete cascade default auth.uid(),
  title text not null default '' check (char_length(title) <= 120),
  city text not null default '' check (char_length(city) <= 80),
  skills text[] not null default '{}' check (cardinality(skills) <= 20 and char_length(array_to_string(skills, ',')) <= 800),
  summary text not null default '' check (char_length(summary) <= 1200),
  experience text not null default '' check (char_length(experience) <= 2000),
  education text not null default '' check (char_length(education) <= 300),
  is_published boolean not null default false,
  updated_at timestamptz not null default now(),
  check (not is_published or (btrim(title) <> '' and btrim(array_to_string(skills, ' ')) <> ''))
);

alter table public.candidate_resumes enable row level security;
revoke all on public.candidate_resumes from public, anon, authenticated;
grant select, insert, update on public.candidate_resumes to authenticated;

drop policy if exists candidate_resumes_owner on public.candidate_resumes;
create policy candidate_resumes_owner on public.candidate_resumes for all to authenticated
  using (profile_id = auth.uid() and public.my_role() = 'seeker')
  with check (profile_id = auth.uid() and public.my_role() = 'seeker');

create index if not exists candidate_resumes_published_idx
on public.candidate_resumes (updated_at desc, profile_id) where is_published;

create or replace function public.search_candidate_resumes(
  p_query text default '',
  p_skills text[] default '{}',
  p_offset integer default 0
) returns table (
  profile_id uuid, full_name text, title text, city text, skills text[],
  summary text, experience text, education text
)
language sql stable security definer set search_path = '' as $$
  with filters as (
    select translate(lower(btrim(left(coalesce(p_query, ''), 160), ' ')), 'ё', 'е') as query
  )
  select r.profile_id, coalesce(nullif(btrim(p.full_name), ''), 'Соискатель'),
    r.title, r.city, r.skills, r.summary, r.experience, r.education
  from public.candidate_resumes r
  join public.profiles p on p.id = r.profile_id
  cross join filters f
  where public.my_role() = 'employer' and r.is_published and p.role = 'seeker' and not p.blocked
    and strpos(translate(lower(concat_ws(' ', p.full_name, r.title, r.city, array_to_string(r.skills, ' '))), 'ё', 'е'), f.query) > 0
    and not exists (
      select 1 from unnest(p_skills[1:20]) as requested(term)
      where btrim(requested.term) <> '' and not exists (
        select 1 from unnest(r.skills) as actual(skill)
        where strpos(translate(lower(actual.skill), 'ё', 'е'),
          translate(lower(btrim(left(requested.term, 80))), 'ё', 'е')) > 0
      )
    )
  order by r.updated_at desc, r.profile_id
  offset greatest(coalesce(p_offset, 0), 0)
  limit 21
$$;

revoke all on function public.search_candidate_resumes(text, text[], integer) from public, anon, authenticated;
grant execute on function public.search_candidate_resumes(text, text[], integer) to authenticated;
notify pgrst, 'reload schema';

commit;
