-- The shop only ever fetches one picture by its address, so the public key needs nothing more than that:
-- it can no longer list what is in the picture folders.
alter policy "Visitors read shop pictures" on storage.objects
  using (
    bucket_id = 'media'
    and split_part(name, '/', 1) in ('products', 'categories', 'home', 'brand')
    and storage.allow_only_operation('object.get_authenticated')
  );