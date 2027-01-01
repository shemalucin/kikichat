import { useState } from 'react'
import useSWR from 'swr'
import { FileImage, Trash2 } from 'lucide-react'
import { adminFetcher, request } from '../api'
import type { AdminRole, PostRow } from '../types'
import { EmptyState, ErrorBanner, LoadingState, PageTitle, SearchField } from './shared'

export function ContentPage({ token, role }: { token: string; role: AdminRole }) {
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const key = ['/admin/posts', token] as const
  const posts = useSWR<PostRow[]>(key, adminFetcher<PostRow[]>, { revalidateOnFocus: false })
  const rows = (posts.data ?? []).filter((post) => `${post.caption ?? ''} ${post.user_id} ${post.media_type ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()))

  const moderate = async (post: PostRow, status: 'approved' | 'review' | 'removed') => {
    if (status === 'removed' && !window.confirm('Remove this post from the platform?')) return
    try {
      await request(`/admin/posts/${post.id}/moderation`, token, { method: 'PATCH', body: JSON.stringify({ status }) })
      setNotice(`Post marked ${status}.`)
      await posts.mutate()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Moderation could not be saved.')
    }
  }

  const remove = async (post: PostRow) => {
    if (!window.confirm('Permanently delete this post? This cannot be undone.')) return
    try {
      await request(`/admin/posts/${post.id}`, token, { method: 'DELETE' })
      setNotice('Post deleted.')
      await posts.mutate()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The post could not be deleted.')
    }
  }

  return <>
    <PageTitle title="Content moderation" description="Review the latest posts and apply moderation actions through the existing KikiChat API. Media URLs are not exposed as downloadable links in this console." />
    <ErrorBanner error={posts.error} onRetry={() => void posts.mutate()} />
    {notice && <p className="notice-line is-accent" role="status">{notice}</p>}
    <section className="panel">
      <div className="panel-toolbar"><SearchField value={query} onChange={setQuery} placeholder="Search loaded posts by caption, creator ID or type" /><span className="cell-muted">Latest 200 records</span></div>
      {posts.isLoading && !posts.data ? <LoadingState /> : rows.length === 0 ? <EmptyState title="No matching content" detail="The backend returned no posts for this filter." icon={FileImage} /> : (
        <div className="table-wrap"><table><thead><tr><th>Post</th><th>Creator</th><th>Type</th><th>Published</th><th>Actions</th></tr></thead><tbody>
          {rows.map((post) => <tr key={post.id}><td><strong>{post.caption || 'Untitled post'}</strong><small>{post.id}</small></td><td><span className="cell-muted">{post.user_id}</span></td><td>{post.media_type || 'Post'}</td><td>{new Date(post.created_at).toLocaleString()}</td><td><div className="button-row">
            <button className="button button-small button-ghost" onClick={() => void moderate(post, 'approved')}>Approve</button>
            <button className="button button-small button-ghost" onClick={() => void moderate(post, 'review')}>Review</button>
            {(role === 'super_admin' || role === 'moderator') && <button className="button button-small button-danger" onClick={() => void moderate(post, 'removed')}><Trash2 size={13} /> Remove</button>}
            {role === 'super_admin' && <button className="button button-small button-danger" onClick={() => void remove(post)}>Delete</button>}
          </div></td></tr>)}
        </tbody></table></div>
      )}
    </section>
  </>
}
