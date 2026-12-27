import { EmojiField } from '../emoji/EmojiField'
import { useEffect, useState } from 'react'
import { Search, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { onChange, type Profile } from './data'
import { PersonRow } from './ui'

type FollowPanelProps = {
  me: string
  profileId: string
  type: 'followers' | 'following'
  onClose: () => void
}

export function FollowPanel({ me, profileId, type, onClose }: FollowPanelProps) {
  const [users, setUsers] = useState<Profile[]>([])
  const [filteredUsers, setFilteredUsers] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')

  const loadUsers = async () => {
    setLoading(true)
    try {
      let query
      if (type === 'followers') {
        query = supabase
          .from('follows')
          .select('profiles!follows_follower_id_fkey(*)')
          .eq('following_id', profileId)
      } else {
        query = supabase
          .from('follows')
          .select('profiles!follows_following_id_fkey(*)')
          .eq('follower_id', profileId)
      }

      const { data, error } = await query
      if (error) throw error

      const profiles = (data as unknown as { profiles: Profile }[])
        .map((row) => row.profiles)
        .filter(Boolean) as Profile[]

      setUsers(profiles)
      setFilteredUsers(profiles)
    } catch (error) {
      console.error('Error loading users:', error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadUsers()
    const stop = onChange(loadUsers)
    return stop
  }, [profileId, type])

  useEffect(() => {
    if (!searchQuery.trim()) {
      setFilteredUsers(users)
      return
    }

    const query = searchQuery.toLowerCase()
    const filtered = users.filter(
      (user) =>
        user.username.toLowerCase().includes(query) ||
        user.full_name.toLowerCase().includes(query)
    )
    setFilteredUsers(filtered)
  }, [searchQuery, users])

  return (
    <div className="follow-panel-overlay" onClick={onClose}>
      <div className="follow-panel" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>{type === 'followers' ? 'Followers' : 'Following'}</h2>
          <button className="close-button" onClick={onClose}>
            <X size={20} />
          </button>
        </header>

        <div className="search-box">
          <Search size={18} className="search-icon" />
          <EmojiField grow><input
            type="text"
            placeholder={`Search ${type}...`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="search-input"
          /></EmojiField>
        </div>

        <div className="follow-list">
          {loading ? (
            <div className="loading-state">Loading...</div>
          ) : filteredUsers.length === 0 ? (
            <div className="empty-state">
              {searchQuery ? `No ${type} match your search` : `No ${type} yet`}
            </div>
          ) : (
            filteredUsers.map((user) => (
              <PersonRow key={user.id} me={me} person={user} />
            ))
          )}
        </div>
      </div>
    </div>
  )
}
