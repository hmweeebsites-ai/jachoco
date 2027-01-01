-- Shop pictures are shown to every visitor, so the server can read them with the publishable key.
-- Only the folders the dashboard uploads shop pictures to: customer logos stay closed.
create policy "Visitors read shop pictures" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'media' and split_part(name, '/', 1) in ('products', 'categories', 'home', 'brand'));