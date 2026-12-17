drop policy if exists "Authenticated users can read platform features" on public.platform_features;
create policy "Authenticated users can read platform features"
  on public.platform_features for select to authenticated
  using (true);