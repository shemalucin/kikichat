-- OPTIONAL. The original schema lets anyone holding the publishable key READ profiles, posts,
-- likes, comments, replies and follows, even without signing in (writing already requires it).
-- Run this to require sign-in for reading too. Uploaded files in the public storage buckets
-- remain reachable by their URL.
alter policy "Profiles are public" on public.profiles to authenticated;
alter policy "Posts are public" on public.posts to authenticated;
alter policy "Likes are public" on public.likes to authenticated;
alter policy "Comments are public" on public.comments to authenticated;
alter policy "Comment likes are public" on public.comment_likes to authenticated;
alter policy "Replies are public" on public.replies to authenticated;
alter policy "Follows are public" on public.follows to authenticated;
