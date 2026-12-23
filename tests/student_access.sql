-- Run as postgres in a test database with both migrations installed.
-- The nested block always rolls back its fixtures, including on success.
do $test$
declare
    a uuid := gen_random_uuid();
    b uuid := gen_random_uuid();
    plan uuid := gen_random_uuid();
    entry uuid := gen_random_uuid();
    rel text;
begin
    begin
        insert into auth.users (id) values (a), (b);
        set local role authenticated;
        perform set_config('request.jwt.claim.sub', a::text, true);
        insert into public.student_profiles (name) values ('Fixture A');
        update public.student_profiles set age = 30, sex = 'male', notes = 'Test' where user_id = a;
        if not found then raise exception 'Cannot edit own profile'; end if;

        insert into public.student_meal_plans (plan_id, title) values (plan, 'Test');
        insert into public.student_meal_plan_items (plan_id, meal, food, quantity, unit)
            values (plan, 'snack1', 'F1', 1, 'serving');
        insert into public.student_diary_entries (entry_id, day, meal, food, amount, calories, protein_g)
            values (entry, current_date, 'snack1', 'F1', '1 serving', 90, 9);
        update public.student_meal_plans set day = current_date where plan_id = plan;
        if not found then raise exception 'Cannot edit own plan'; end if;
        update public.student_meal_plan_items set position = 1 where plan_id = plan;
        if not found then raise exception 'Cannot edit own item'; end if;
        update public.student_diary_entries set notes = 'Test' where entry_id = entry;
        if not found then raise exception 'Cannot edit own diary'; end if;

        begin
            insert into public.student_diary_entries (entry_id, day, meal, food)
                values (entry, current_date, 'snack1', 'F1');
            raise exception 'Duplicate diary ID accepted';
        exception when unique_violation then null;
        end;
        begin
            insert into public.student_meal_plan_items (plan_id, meal, food, quantity, unit)
                values (plan, 'lunch', 'Rice', -10, 'g');
            raise exception 'Invalid quantity accepted';
        exception when check_violation then null;
        end;

        perform set_config('request.jwt.claim.sub', b::text, true);
        insert into public.student_profiles (name) values ('Fixture B');
        if (select count(*) from public.student_profiles) <> 1 or
            not exists (select from public.student_profiles where user_id = b) or
            exists (select from public.student_meal_plans) or
            exists (select from public.student_meal_plan_items) or
            exists (select from public.student_diary_entries)
        then raise exception 'Cross-account read or missing profile'; end if;

        update public.student_profiles set name = 'Test' where user_id = a;
        if found then raise exception 'Cross-account profile update'; end if;
        update public.student_meal_plans set title = 'Test' where plan_id = plan;
        if found then raise exception 'Cross-account plan update'; end if;
        update public.student_meal_plan_items set quantity = 2 where plan_id = plan;
        if found then raise exception 'Cross-account item update'; end if;
        update public.student_diary_entries set calories = 0 where entry_id = entry;
        if found then raise exception 'Cross-account diary update'; end if;
        delete from public.student_meal_plan_items where plan_id = plan;
        if found then raise exception 'Cross-account item deletion'; end if;
        delete from public.student_meal_plans where plan_id = plan;
        if found then raise exception 'Cross-account plan deletion'; end if;
        delete from public.student_diary_entries where entry_id = entry;
        if found then raise exception 'Cross-account diary deletion'; end if;
        begin
            insert into public.student_meal_plan_items (plan_id, meal, food, quantity, unit)
                values (plan, 'lunch', 'Rice', 100, 'g');
            raise exception 'Linked item to someone else''s plan';
        exception when foreign_key_violation then null;
        end;
        begin
            insert into public.student_diary_entries (user_id, day, meal, food)
                values (a, current_date, 'lunch', 'Rice');
            raise exception 'Forged diary owner';
        exception when insufficient_privilege then null;
        end;

        perform set_config('request.jwt.claim.sub', a::text, true);
        delete from public.student_meal_plans where plan_id = plan;
        if not found or exists (select from public.student_meal_plan_items)
            or not exists (select from public.student_diary_entries where entry_id = entry and calories = 90)
        then raise exception 'Invalid cascade or diary changed'; end if;
        delete from public.student_diary_entries where entry_id = entry;
        if not found then raise exception 'Cannot remove own entry'; end if;

        reset role;
        set local role anon;
        perform set_config('request.jwt.claim.sub', '', true);
        foreach rel in array array['student_profiles','student_meal_plans',
                                    'student_meal_plan_items','student_diary_entries'] loop
            if has_any_column_privilege('anon', 'public.' || rel, 'SELECT,INSERT,UPDATE')
                or has_table_privilege('anon', 'public.' || rel, 'DELETE')
            then raise exception 'Anonymous access to %', rel; end if;
        end loop;
        raise exception using errcode = 'Z0001', message = 'Rollback fixtures';
    exception when sqlstate 'Z0001' then null;
    end;
    if exists (select from auth.users where id in (a,b)) then raise exception 'Fixture cleanup failed'; end if;
end;
$test$;
