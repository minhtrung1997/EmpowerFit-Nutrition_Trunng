begin;
create table public.student_profiles (
    user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
    name text not null check (length(trim(name)) between 1 and 120),
    height numeric check (height > 0 and height <= 300),
    weight numeric check (weight > 0 and weight <= 600),
    activity text check (length(activity) <= 120),
    goal text check (length(goal) <= 120)
);
alter table public.student_profiles enable row level security;
revoke all on public.student_profiles from public, anon, authenticated;
grant select, insert on public.student_profiles to authenticated;
grant update (name, height, weight, activity, goal) on public.student_profiles to authenticated;

create policy read_own on public.student_profiles for select to authenticated
    using (user_id = (select auth.uid()));
create policy insert_own on public.student_profiles for insert to authenticated
    with check (user_id = (select auth.uid()));
create policy update_own on public.student_profiles for update to authenticated
    using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
commit;
