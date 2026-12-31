export type HelpFaq = {
  /** Matches the slug of the built-in backend article so AI sources can open the right answer. */
  id: string
  category: string
  question: string
  summary: string
  steps: string[]
  tip?: string
}

export const HELP_FAQ: HelpFaq[] = [
  {
    id: 'create-account',
    category: 'Getting started',
    question: 'How do I create a KikiChat account?',
    summary: 'Sign up with your email, verify the six-digit code and choose your username.',
    steps: [
      'Open KikiChat and choose “Create account” on the sign-in screen.',
      'Enter your email address and a strong password.',
      'Check your inbox for a six-digit verification code from KikiChat and enter it to confirm your email.',
      'Add your name and pick a username, then finish the short welcome steps.',
      'Your Home feed opens — you’re ready to post, chat and follow people.',
    ],
    tip: 'You must be at least 13 years old to use KikiChat. Never share your password or verification codes.',
  },
  {
    id: 'login-or-recover',
    category: 'Account help',
    question: 'How do I log in or recover my account?',
    summary: 'Sign in normally, reset a forgotten password, or report an account you cannot access.',
    steps: [
      'On the sign-in screen enter your email or username and your password, then choose “Sign in”.',
      'Forgot your password but still have your email? Choose “Forgot password?” and follow the emailed reset instructions.',
      'Lost access to your email or think someone took over your account? Choose “Lost access to your email?” on the sign-in screen, or open Help Center → Report a problem.',
      'Step 1 asks for your previously registered email, the phone number on the account, your username and a short account verification note — for example when you joined and recent posts.',
      'Step 2 opens automatically: upload a photo of a valid ID and a clear photo of yourself, confirm your information and submit. You’ll receive a reference number such as KC-1A2B3C.',
      'Reviews take at least 5 days. Follow progress any time in Help Center → Track report with your reference number and email.',
    ],
    tip: 'KikiChat will never ask for your password. Don’t include passwords, one-time codes or full ID numbers in any form.',
  },
  {
    id: 'edit-profile-photo',
    category: 'Your profile',
    question: 'How do I edit my profile and change my profile picture?',
    summary: 'Use Profile → Edit profile to update your name, username, bio, links and avatar.',
    steps: [
      'Open Profile from the menu (left sidebar on a computer, bottom bar on a phone).',
      'Choose “Edit profile”.',
      'Update your name, username, bio or links, and choose a new profile picture (avatar). Use a JPG, PNG or WebP image.',
      'Save your changes — they appear on your profile straight away.',
    ],
    tip: 'Usernames are 3–30 letters, numbers, periods or underscores. A period can’t be first, last or doubled. The same fields are also under Settings → Edit profile.',
  },
  {
    id: 'create-publish-post',
    category: 'Posts & videos',
    question: 'How do I create and publish a post?',
    summary: 'Open Post, add a caption and media, then publish now, save a draft or schedule it.',
    steps: [
      'Choose Post from the menu.',
      'Write your caption and optionally pick a background.',
      'Add photos, a video or a link.',
      'Choose “Publish post” to share it now, or “Save to Drafts” to keep it for later.',
      'To schedule a post, open Drafts, choose the draft and set a future date and time under “Publish automatically”.',
    ],
    tip: 'A draft can hold up to 10 photos or one video up to 100 MB.',
  },
  {
    id: 'upload-share-video',
    category: 'Posts & videos',
    question: 'How do I upload and share videos?',
    summary: 'Add an MP4, WebM or MOV file up to 100 MB to a post, and reach Spotlight with short videos.',
    steps: [
      'Choose Post from the menu and add the video option: MP4, WebM or MOV, up to 100 MB.',
      'Wait for the upload to finish, write a caption and choose “Publish post”.',
      'Short videos (Reels) appear on Home and in Spotlight — the full-screen feed of community videos.',
      'To publish later, choose “Save to Drafts” and set a date and time under “Publish automatically”.',
    ],
    tip: 'If your connection is slow, save the video to Drafts first and publish once the upload completes.',
  },
  {
    id: 'follow-and-followers',
    category: 'People & messaging',
    question: 'How do I follow users and manage followers?',
    summary: 'Follow from any profile, review your followers and following lists, and manage who you connect with.',
    steps: [
      'Open a person’s profile and choose “Follow”. Suggested people on Home and search results also have a Follow button.',
      'Open your own profile and choose Followers or Following to see your lists and open any account.',
      'To stop following someone, open their profile and choose “Following” to unfollow.',
      'To stop someone contacting you, block them from their profile or manage your list in Settings → Blocked accounts.',
      'You can start chatting with people you follow.',
    ],
    tip: 'You can follow up to 10 new accounts per day. The limit resets the next day.',
  },
  {
    id: 'real-time-messaging',
    category: 'People & messaging',
    question: 'How does the real-time messaging system work?',
    summary: 'Chat delivers messages instantly with typing indicators, online status and Sent/Seen receipts.',
    steps: [
      'Choose Chat from the menu.',
      'Use the Primary, General and Requests tabs. Requests holds messages from people you don’t follow yet.',
      'Choose “New message”, pick someone you follow and start typing.',
      'Send text, voice messages, photos or files. You can set a wallpaper for each conversation.',
      'Messages arrive in real time with typing indicators, online status and Sent/Seen receipts.',
      'For groups, open Groups, choose “New group”, invite people and chat together in one conversation.',
    ],
  },
  {
    id: 'manage-notifications',
    category: 'Settings & safety',
    question: 'How do I manage notifications?',
    summary: 'Filter notifications in one place and fine-tune push, email and in-app alerts in Settings.',
    steps: [
      'Open Notifications from the menu to see everything in one place.',
      'Filter with All, Unread, Warnings & system or Mentions, and use “Mark all as read” to clear the badge.',
      'For push, email and in-app preferences, open Settings → Notifications and switch each type on or off.',
      'Settings → Interactions controls comments, tags, mentions and hidden words.',
    ],
    tip: 'If notifications seem delayed, check that your browser or device allows notifications for KikiChat.',
  },
  {
    id: 'settings-and-language',
    category: 'Settings & safety',
    question: 'How do I change my account settings and language?',
    summary: 'Settings covers your profile, privacy, security, appearance and language in one place.',
    steps: [
      'Open Settings from the menu.',
      'Edit your profile, personal info, email, password, privacy, blocked accounts, two-factor authentication, sessions, playback and notifications from their sections.',
      'Open Language & accessibility to choose your language.',
      'Appearance sets the Dark, Light or Device theme, text size and layout. On a computer you can also use the sidebar “More” button → Switch appearance.',
      'Your changes are saved as you make them.',
    ],
  },
  {
    id: 'report-problem-contact-admin',
    category: 'Account help',
    question: 'How do I report a problem or contact the administrator?',
    summary: 'Report an account problem with ID verification, or send a general issue straight to the administrators.',
    steps: [
      'Open Help Center from the menu.',
      'For an account problem — lost access, account taken over and similar — choose Report a problem. Complete Step 1 with your account details, then Step 2 with a photo of your ID, a photo of yourself and your confirmation.',
      'Your report goes directly to KikiChat administrators, who can review it and approve, reject or ask for more information.',
      'You receive a unique reference number such as KC-1A2B3C. Use Track report with your reference number and email to see the status, the submission date and any message from the administrator.',
      'For general questions or bugs choose Contact us, pick a topic, describe the issue and send it. Replies appear in the same thread and in your notifications.',
      'When an administrator responds to your report you get an in-app notification and, when possible, an email.',
    ],
    tip: 'Reviews take at least 5 days. The five-day period is an estimated minimum, not a guaranteed resolution deadline.',
  },
  {
    id: 'reset-password-change-email',
    category: 'Account help',
    question: 'How do I reset my password or change my email?',
    summary: 'Reset from the sign-in screen, or change both in Settings while you are signed in.',
    steps: [
      'Forgot your password: on the sign-in screen choose “Forgot password?” and follow the emailed link to set a new one.',
      'Signed in and know your current password: open Settings → Password to change it.',
      'To change your email: open Settings → Email and confirm the new address with the verification code sent to it.',
      'No longer able to use your email? Choose Report a problem in the Help Center instead.',
    ],
    tip: 'Never reuse the same password on other sites, and never share your password or codes with anyone.',
  },
  {
    id: 'privacy-safety',
    category: 'Settings & safety',
    question: 'How do I stay safe and control my privacy?',
    summary: 'Use privacy controls, blocking, two-factor authentication and reporting tools to protect your account.',
    steps: [
      'Open Settings → Privacy to make your account private and control activity status and who can message you.',
      'Settings → Blocked accounts and Settings → Muted & restricted control who can reach you. Use the report tools on posts, comments and messages when something breaks the rules.',
      'Settings → Two-factor authentication adds a second step when you sign in, and Settings → Sessions can sign you out of other devices.',
      'Never share your password or verification codes. KikiChat staff will never ask for them.',
      'If you think your account was taken over, change your password and submit a Report a problem in the Help Center.',
    ],
  },
]

export const SUGGESTED_AI_QUESTIONS = [
  'How do I recover my account?',
  'How long does a report review take?',
  'How do I upload and share a video?',
  'How do I change my language?',
]

export const REPORT_MINIMUM_DAYS = 5

export function reportEarliestDate(submittedAt: string | Date): Date {
  const date = new Date(submittedAt)
  date.setDate(date.getDate() + REPORT_MINIMUM_DAYS)
  return date
}

export function formatDate(value: string | Date): string {
  return new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatDateTime(value: string | Date): string {
  return new Date(value).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
