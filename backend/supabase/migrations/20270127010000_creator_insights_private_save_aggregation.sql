-- These narrowly scoped aggregate RPCs validate ownership before reading cross-user save rows.
alter function public.creator_item_insights(uuid) security definer;
alter function public.creator_insights_summary(integer) security definer;
revoke all on function public.creator_item_insights(uuid) from public, anon;
revoke all on function public.creator_insights_summary(integer) from public, anon;
grant execute on function public.creator_item_insights(uuid) to authenticated;
grant execute on function public.creator_insights_summary(integer) to authenticated;
