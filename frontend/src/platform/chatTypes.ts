export type Conversation = {
  id: string
  user1_id: string
  user2_id: string
  created_at: string
  updated_at: string
  last_message_id: string | null
  user1?: Profile
  user2?: Profile
  last_message?: Message
}

export type Message = {
  id: string
  conversation_id: string
  sender_id: string
  content: string
  message_type: 'text' | 'image' | 'video' | 'file' | 'voice'
  media_url: string | null
  storage_url?: string | null
  duration_seconds?: number | null
  attachment_name?: string | null
  file_size?: number | null
  opened_at?: string | null
  reply_to_id: string | null
  is_edited: boolean
  is_deleted: boolean
  created_at: string
  updated_at: string
  read_at: string | null
  delivered_at: string | null
  sender?: Profile
  reply_to?: Message
}

export type Profile = {
  id: string
  username: string
  full_name: string
  biography: string | null
  avatar_url: string | null
  website?: string
}
