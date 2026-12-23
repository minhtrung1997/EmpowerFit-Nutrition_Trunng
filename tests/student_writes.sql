-- Run on a test database after student_access.sql and the API migration.
do $test$
declare
    uid_a uuid := gen_random_uuid();
    uid_b uuid := gen_random_uuid();
    doc jsonb := jsonb_build_object('plan_id', gen_random_uuid(), 'title', 'Demo',
        'target_formula', 'normal', 'calibration_mode', 'raw', 'items',
        jsonb_build_array(jsonb_build_object('item_id', gen_random_uuid(), 'food', 'Rice',
        'meal', 'lunch', 'quantity', 100, 'unit', 'g', 'position', 0, 'cooking_method', 'fresh')));
begin
    begin
        insert into auth.users (id) values (uid_a), (uid_b);
        set local role authenticated;
        perform set_config('request.jwt.claim.sub', uid_a::text, true);
        perform public.student_put_profile(jsonb_build_object('name','Test','user_id',uid_b));
        perform public.student_put_profile('{"name":"Test A","age":30}');
        if not exists (select from public.student_profiles where user_id=uid_a and age=30)
            then raise exception 'Profile upsert failed'; end if;
        begin
            perform public.student_create_plan(jsonb_set(doc, '{items,0,quantity}', '-1'));
            raise exception 'Bad item accepted';
        exception when check_violation then null;
        end;
        if exists (select from public.student_meal_plans) then raise exception 'Partial plan'; end if;
        perform public.student_create_plan(doc);
        begin
            perform public.student_create_plan(doc);
            raise exception 'Duplicate plan accepted';
        exception when unique_violation then null;
        end;
        if (select count(*) from public.student_meal_plan_items) <> 1 then raise exception 'Bad item count'; end if;
        perform set_config('request.jwt.claim.sub', uid_b::text, true);
        if exists (select from public.student_profiles) or exists (select from public.student_meal_plans)
            then raise exception 'Cross-account data'; end if;
        if has_function_privilege('anon','public.student_create_plan(jsonb)','execute')
            or has_function_privilege('anon','public.student_put_profile(jsonb)','execute')
            then raise exception 'Unexpected anon grant'; end if;
        raise sqlstate 'Z0002';
    exception when sqlstate 'Z0002' then null;
    end;
end;
$test$;
