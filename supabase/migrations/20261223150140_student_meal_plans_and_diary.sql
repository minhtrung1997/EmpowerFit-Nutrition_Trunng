-- student_profiles already exists. Keep existing rows and owner policies.
alter table public.student_profiles
    add column age smallint check (age between 1 and 120),
    add column sex text check (sex in ('male', 'female')),
    add column notes text check (length(notes) <= 2000);
grant update (age, sex, notes) on public.student_profiles to authenticated;

-- Null day denotes a reusable template. Client-generated IDs can be reused on retry.
create table public.student_meal_plans (
    user_id uuid not null default auth.uid() references public.student_profiles(user_id) on delete cascade,
    plan_id uuid not null default gen_random_uuid(),
    title text not null check (length(btrim(title)) between 1 and 120),
    day date check (isfinite(day)),
    target_formula text not null default 'herbalife' check (target_formula in ('herbalife', 'normal')),
    custom_calories numeric check (custom_calories > 0 and custom_calories <= 20000),
    calibration_mode text not null default 'coach' check (calibration_mode in ('coach', 'raw')),
    moderate_calorie_factor numeric check (moderate_calorie_factor >= 0 and moderate_calorie_factor < 'Infinity'),
    moderate_protein_factor numeric check (moderate_protein_factor >= 0 and moderate_protein_factor < 'Infinity'),
    intense_calorie_factor numeric check (intense_calorie_factor >= 0 and intense_calorie_factor < 'Infinity'),
    intense_protein_factor numeric check (intense_protein_factor >= 0 and intense_protein_factor < 'Infinity'),
    created_at timestamptz not null default now(),
    primary key (user_id, plan_id),
    check (num_nonnulls(moderate_calorie_factor, moderate_protein_factor,
                        intense_calorie_factor, intense_protein_factor) in (0, 4))
);
create index student_meal_plans_by_day on public.student_meal_plans (user_id, day, created_at);

create table public.student_meal_plan_items (
    user_id uuid not null default auth.uid(),
    plan_id uuid not null,
    item_id uuid not null default gen_random_uuid(),
    meal text not null check (meal in ('breakfast', 'snack1', 'lunch', 'snack2', 'dinner', 'snack3')),
    position integer not null default 0 check (position >= 0),
    food text not null check (length(btrim(food)) between 1 and 300),
    quantity numeric not null check (quantity > 0 and quantity < 'Infinity'),
    unit text not null check (unit in ('g', 'serving')),
    cooking_method text not null default 'fresh' check (cooking_method in ('fresh', 'moderate', 'intense')),
    primary key (user_id, plan_id, item_id),
    foreign key (user_id, plan_id) references public.student_meal_plans(user_id, plan_id) on delete cascade
);

-- Snapshot of actual intake, independent of plan edits and deletions.
create table public.student_diary_entries (
    user_id uuid not null default auth.uid() references public.student_profiles(user_id) on delete cascade,
    entry_id uuid not null default gen_random_uuid(),
    day date not null check (isfinite(day)),
    meal text not null check (meal in ('breakfast', 'snack1', 'lunch', 'snack2', 'dinner', 'snack3')),
    food text not null check (length(btrim(food)) between 1 and 120),
    amount text check (length(btrim(amount)) between 1 and 80),
    calories numeric check (calories between 0 and 20000),
    protein_g numeric check (protein_g between 0 and 1000),
    notes text check (length(notes) <= 600),
    created_at timestamptz not null default now(),
    primary key (user_id, entry_id)
);
create index student_diary_entries_by_day on public.student_diary_entries (user_id, day, created_at, entry_id);

alter table public.student_meal_plans enable row level security;
alter table public.student_meal_plan_items enable row level security;
alter table public.student_diary_entries enable row level security;

revoke all on public.student_meal_plans, public.student_meal_plan_items, public.student_diary_entries
    from public, anon, authenticated;
grant select, delete on public.student_meal_plans, public.student_meal_plan_items, public.student_diary_entries
    to authenticated;

grant insert (plan_id, title, day, target_formula, custom_calories, calibration_mode,
              moderate_calorie_factor, moderate_protein_factor, intense_calorie_factor, intense_protein_factor),
      update (title, day, target_formula, custom_calories, calibration_mode,
              moderate_calorie_factor, moderate_protein_factor, intense_calorie_factor, intense_protein_factor)
    on public.student_meal_plans to authenticated;
grant insert (plan_id, item_id, meal, position, food, quantity, unit, cooking_method),
      update (meal, position, food, quantity, unit, cooking_method)
    on public.student_meal_plan_items to authenticated;
grant insert (entry_id, day, meal, food, amount, calories, protein_g, notes),
      update (day, meal, food, amount, calories, protein_g, notes)
    on public.student_diary_entries to authenticated;

create policy own_plans on public.student_meal_plans for all to authenticated
    using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_items on public.student_meal_plan_items for all to authenticated
    using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_entries on public.student_diary_entries for all to authenticated
    using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
