-- All writes run with the caller's grants and row policies.
create function public.student_put_profile(payload jsonb)
returns void language sql security invoker set search_path = ''
as $$
    insert into public.student_profiles (name, age, sex, height, weight, activity, goal, notes)
    select name, age, sex, height, weight, activity, goal, notes
    from jsonb_populate_record(null::public.student_profiles, payload)
    on conflict (user_id) do update set
        name = excluded.name, age = excluded.age, sex = excluded.sex,
        height = excluded.height, weight = excluded.weight, activity = excluded.activity,
        goal = excluded.goal, notes = excluded.notes;
$$;

-- PostgREST executes this function in a single transaction. No partial plans.
create function public.student_create_plan(payload jsonb)
returns void language plpgsql security invoker set search_path = ''
as $$
declare
    plan public.student_meal_plans;
begin
    if jsonb_typeof(payload->'items') is distinct from 'array'
       or jsonb_array_length(payload->'items') not between 1 and 100 then
        raise exception 'Expected 1 to 100 items' using errcode = '22023';
    end if;
    plan := jsonb_populate_record(null::public.student_meal_plans, payload);
    insert into public.student_meal_plans
        (plan_id, title, day, target_formula, custom_calories, calibration_mode,
         moderate_calorie_factor, moderate_protein_factor, intense_calorie_factor, intense_protein_factor)
    values
        (plan.plan_id, plan.title, plan.day, plan.target_formula, plan.custom_calories, plan.calibration_mode,
         plan.moderate_calorie_factor, plan.moderate_protein_factor, plan.intense_calorie_factor, plan.intense_protein_factor);
    insert into public.student_meal_plan_items
        (plan_id, item_id, meal, position, food, quantity, unit, cooking_method)
    select plan.plan_id, i.item_id, i.meal, i.position, i.food, i.quantity, i.unit, i.cooking_method
    from jsonb_populate_recordset(null::public.student_meal_plan_items, payload->'items') i;
end;
$$;

revoke all on function public.student_put_profile(jsonb), public.student_create_plan(jsonb)
    from public, anon, authenticated;
grant execute on function public.student_put_profile(jsonb), public.student_create_plan(jsonb)
    to authenticated;
