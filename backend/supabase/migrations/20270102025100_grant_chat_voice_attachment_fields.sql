grant insert (storage_url, duration_seconds) on public.messages to authenticated;
notify pgrst, 'reload schema';
