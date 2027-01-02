export type NotificationActorSource = {
  actors?: ReadonlyArray<{ id?: string | null } | null> | null
}

/** Return only real actor IDs; system notifications intentionally have no actor. */
export function notificationActorIds(items: readonly NotificationActorSource[]): string[] {
  return [...new Set(items.flatMap((item) => {
    const id = item.actors?.[0]?.id
    return id ? [id] : []
  }))].sort()
}
