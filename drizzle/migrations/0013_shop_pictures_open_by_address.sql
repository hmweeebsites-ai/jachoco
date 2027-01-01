-- The previous rule expected the wrong name for "fetch one picture". Any kind of fetch is allowed; listing is not.
alter policy "Visitors read shop pictures" on storage.objects
  using (
    bucket_id = 'media'
    and split_part(name, '/', 1) in ('products', 'categories', 'home', 'brand')
    and coalesce(storage.operation(), '') ~ 'object\.(get|info|head)'
  );