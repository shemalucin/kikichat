/** Red count pinned to the corner of an icon. Renders nothing once everything is read. */
export function UnreadBadge({ count, what }: { count: number; what: string }) {
  if (count <= 0) return null
  return <b className="nav-badge" role="status" aria-label={`${count} unread ${what}`}>{count > 9 ? '9+' : count}</b>
}
