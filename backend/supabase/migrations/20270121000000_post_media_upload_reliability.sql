-- Keep the post-media bucket aligned with the formats accepted by the creator.
-- Upload permissions remain owner-scoped by the existing storage.objects RLS policies.
update storage.buckets
set file_size_limit = 104857600,
    allowed_mime_types = array[
      'image/jpeg', 'image/png', 'image/webp', 'image/gif',
      'video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v',
      'video/3gpp', 'video/x-msvideo', 'video/mpeg', 'video/ogg', 'video/x-matroska',
      'audio/wav', 'audio/x-wav', 'audio/mpeg', 'audio/mp4', 'audio/ogg'
    ]::text[]
where id = 'post-media';
