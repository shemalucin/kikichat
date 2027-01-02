-- Optimize RLS policy auth.uid() lookups without changing their predicates.
-- Preserve already wrapped scalar subqueries; wrap only direct auth.uid() calls.
begin;

do $migration$
declare
  policy_row record;
  new_qual text;
  new_check text;
  statement text;
begin
  for policy_row in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (
        coalesce(qual, '') ilike '%auth.uid()%'
        or coalesce(with_check, '') ilike '%auth.uid()%'
      )
  loop
    new_qual := policy_row.qual;
    new_check := policy_row.with_check;

    if new_qual is not null then
      new_qual := replace(new_qual, '( SELECT auth.uid() AS uid)', '__KC_AUTH_UID_SCALAR__');
      new_qual := replace(new_qual, 'auth.uid()', '(select auth.uid())');
      new_qual := replace(new_qual, '__KC_AUTH_UID_SCALAR__', '( SELECT auth.uid() AS uid)');
    end if;

    if new_check is not null then
      new_check := replace(new_check, '( SELECT auth.uid() AS uid)', '__KC_AUTH_UID_SCALAR__');
      new_check := replace(new_check, 'auth.uid()', '(select auth.uid())');
      new_check := replace(new_check, '__KC_AUTH_UID_SCALAR__', '( SELECT auth.uid() AS uid)');
    end if;

    if new_qual is distinct from policy_row.qual
       or new_check is distinct from policy_row.with_check then
      statement := format(
        'alter policy %I on %I.%I',
        policy_row.policyname,
        policy_row.schemaname,
        policy_row.tablename
      );

      if new_qual is not null then
        statement := statement || format(' using (%s)', new_qual);
      end if;

      if new_check is not null then
        statement := statement || format(' with check (%s)', new_check);
      end if;

      execute statement;
    end if;
  end loop;
end
$migration$;

commit;
