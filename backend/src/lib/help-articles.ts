/**
 * Built-in Help Center answers. They power the FAQ shown in the app and the retrieval
 * context given to KIKI AI, so the assistant works even before the optional
 * help_center_articles table exists or when it is empty.
 */
export type HelpArticle = {
  slug: string
  category: string
  title: string
  summary: string
  content: string
  keywords: string[]
  sort_order: number
}

export const HELP_ARTICLES: HelpArticle[] = [
  {
    slug: 'create-account',
    category: 'Getting started',
    title: 'How do I create a KikiChat account?',
    summary: 'Sign up with your email, verify the six-digit code and choose your username.',
    content: [
      '1. Open KikiChat and choose "Create account" on the sign-in screen.',
      '2. Enter your email address and a strong password.',
      '3. Check your inbox for a six-digit verification code from KikiChat and enter it to confirm your email.',
      '4. Add your name and pick a username, then finish the short welcome steps.',
      '5. Your Home feed opens — you are ready to post, chat and follow people.',
      'Tip: You must be at least 13 years old to use KikiChat. Never share your password or verification codes.',
    ].join('\n'),
    keywords: ['sign up', 'signup', 'register', 'registration', 'new account', 'create account', 'verification code', 'otp'],
    sort_order: 1,
  },
  {
    slug: 'login-or-recover',
    category: 'Account help',
    title: 'How do I log in or recover my account?',
    summary: 'Sign in normally, reset a forgotten password, or report an account you cannot access.',
    content: [
      '1. On the sign-in screen enter your email or username and your password, then choose "Sign in".',
      '2. Forgot your password but still have your email? Choose "Forgot password?" and follow the emailed reset instructions.',
      '3. Lost access to your email or think someone took over your account? Choose "Lost access to your email?" on the sign-in screen, or open Help Center and choose Report a problem.',
      '4. Step 1 asks for your previously registered email, the phone number on the account, your username and a short account verification note (for example when you joined and recent posts).',
      '5. Step 2 opens automatically: upload a photo of a valid ID and a clear photo of yourself, confirm your information and submit. You will receive a reference number such as KC-1A2B3C.',
      '6. Reviews take at least 5 days. Follow progress any time in Help Center > Track report with your reference number and email.',
      'Tip: KikiChat will never ask for your password. Do not include passwords, one-time codes or full ID numbers in any form.',
    ].join('\n'),
    keywords: ['login', 'log in', 'sign in', 'forgot password', 'recover', 'recovery', 'locked out', 'hacked', 'lost access', 'cannot login'],
    sort_order: 2,
  },
  {
    slug: 'edit-profile-photo',
    category: 'Your profile',
    title: 'How do I edit my profile and change my profile picture?',
    summary: 'Use Profile > Edit profile to update your name, username, bio, links and avatar.',
    content: [
      '1. Open Profile from the menu (left sidebar on a computer, bottom bar on a phone).',
      '2. Choose "Edit profile".',
      '3. Update your name, username, bio or links, and choose a new profile picture (avatar). Use a JPG, PNG or WebP image.',
      '4. Save your changes — they appear on your profile straight away.',
      'Tip: Usernames are 3–30 letters, numbers, periods or underscores. A period cannot be first, last or doubled. The same fields are also under Settings > Edit profile.',
    ].join('\n'),
    keywords: ['profile', 'edit profile', 'avatar', 'profile picture', 'photo', 'username', 'bio', 'name'],
    sort_order: 3,
  },
  {
    slug: 'create-publish-post',
    category: 'Posts & videos',
    title: 'How do I create and publish a post?',
    summary: 'Open Post, add a caption and media, then publish now, save a draft or schedule it.',
    content: [
      '1. Choose Post from the menu.',
      '2. Write your caption and optionally pick a background.',
      '3. Add photos, a video or a link.',
      '4. Choose "Publish post" to share it now, or "Save to Drafts" to keep it for later.',
      '5. To schedule a post, open Drafts, choose the draft and set a future date and time under "Publish automatically".',
      'Tip: A draft can hold up to 10 photos or one video up to 100 MB.',
    ].join('\n'),
    keywords: ['post', 'publish', 'create post', 'new post', 'caption', 'draft', 'drafts', 'schedule', 'share'],
    sort_order: 4,
  },
  {
    slug: 'upload-share-video',
    category: 'Posts & videos',
    title: 'How do I upload and share videos?',
    summary: 'Add an MP4, WebM or MOV file up to 100 MB to a post, and reach Spotlight with short videos.',
    content: [
      '1. Choose Post from the menu and add the video option: MP4, WebM or MOV, up to 100 MB.',
      '2. Wait for the upload to finish, write a caption and choose "Publish post".',
      '3. Short videos (Reels) appear on Home and in Spotlight, the full-screen feed of community videos.',
      '4. To publish later, choose "Save to Drafts" and set a date and time under "Publish automatically".',
      'Tip: If your connection is slow, save the video to Drafts first and publish once the upload completes.',
    ].join('\n'),
    keywords: ['video', 'upload', 'upload video', 'reels', 'spotlight', 'mp4', 'share video', 'record'],
    sort_order: 5,
  },
  {
    slug: 'follow-and-followers',
    category: 'People & messaging',
    title: 'How do I follow users and manage followers?',
    summary: 'Follow from any profile, review your followers and following lists, and manage the people you connect with.',
    content: [
      '1. Open a person’s profile and choose "Follow". Suggested people on Home and search results also have a Follow button.',
      '2. Open your own profile and choose Followers or Following to see your lists and open any account.',
      '3. To stop following someone, open their profile and choose "Following" to unfollow.',
      '4. To stop someone contacting you, block them from their profile or manage your list in Settings > Blocked accounts.',
      '5. You can start chatting with people you follow.',
      'Tip: You can follow up to 10 new accounts per day. The limit resets the next day.',
    ].join('\n'),
    keywords: ['follow', 'unfollow', 'followers', 'following', 'block', 'people', 'friends', 'connections'],
    sort_order: 6,
  },
  {
    slug: 'real-time-messaging',
    category: 'People & messaging',
    title: 'How does the real-time messaging system work?',
    summary: 'Chat delivers messages instantly with typing indicators, online status and Sent/Seen receipts.',
    content: [
      '1. Choose Chat from the menu.',
      '2. Use the Primary, General and Requests tabs. Requests holds messages from people you do not follow yet.',
      '3. Choose "New message", pick someone you follow and start typing.',
      '4. Send text, voice messages, photos or files. You can set a wallpaper for each conversation.',
      '5. Messages arrive in real time with typing indicators, online status and Sent/Seen receipts.',
      '6. For groups, open Groups, choose "New group", invite people and chat together in one conversation.',
    ].join('\n'),
    keywords: ['chat', 'message', 'messages', 'messaging', 'real-time', 'realtime', 'voice message', 'group', 'groups', 'seen', 'typing'],
    sort_order: 7,
  },
  {
    slug: 'manage-notifications',
    category: 'Settings & safety',
    title: 'How do I manage notifications?',
    summary: 'Filter notifications in one place and fine-tune push, email and in-app alerts in Settings.',
    content: [
      '1. Open Notifications from the menu to see everything in one place.',
      '2. Filter with All, Unread, Warnings & system or Mentions, and use "Mark all as read" to clear the badge.',
      '3. For push, email and in-app preferences, open Settings > Notifications and switch each type on or off.',
      '4. Settings > Interactions controls comments, tags, mentions and hidden words.',
      'Tip: If notifications seem delayed, check that your browser or device allows notifications for KikiChat.',
    ].join('\n'),
    keywords: ['notification', 'notifications', 'alerts', 'push', 'email', 'badge', 'mentions', 'unread'],
    sort_order: 8,
  },
  {
    slug: 'settings-and-language',
    category: 'Settings & safety',
    title: 'How do I change my account settings and language?',
    summary: 'Settings covers your profile, privacy, security, appearance and language in one place.',
    content: [
      '1. Open Settings from the menu.',
      '2. Edit your profile, personal info, email, password, privacy, blocked accounts, two-factor authentication, sessions, playback and notifications from their sections.',
      '3. Open Language & accessibility to choose your language.',
      '4. Appearance sets the Dark, Light or Device theme, text size and layout. On a computer you can also use the sidebar "More" button > Switch appearance.',
      '5. Your changes are saved as you make them.',
    ].join('\n'),
    keywords: ['settings', 'language', 'translate', 'theme', 'dark mode', 'light mode', 'appearance', 'password', 'email', 'account settings'],
    sort_order: 9,
  },
  {
    slug: 'report-problem-contact-admin',
    category: 'Account help',
    title: 'How do I report a problem or contact the administrator?',
    summary: 'Report an account problem with ID verification, or send a general issue straight to the administrators.',
    content: [
      '1. Open Help Center from the menu.',
      '2. For an account problem (lost access, account taken over and similar) choose Report a problem. Complete Step 1 with your account details, then Step 2 with a photo of your ID, a photo of yourself and your confirmation.',
      '3. Your report goes directly to KikiChat administrators, who can review it and approve, reject or ask for more information.',
      '4. You receive a unique reference number such as KC-1A2B3C. Use Track report with your reference number and email to see the status, the submission date and any message from the administrator.',
      '5. For general questions or bugs choose Contact us, pick a topic, describe the issue and send it. Replies appear in the same thread and in your notifications.',
      '6. When an administrator responds to your report you get an in-app notification and, when possible, an email.',
      'Reviews take at least 5 days. The five-day period is an estimated minimum, not a guaranteed resolution deadline.',
    ].join('\n'),
    keywords: ['report', 'problem', 'admin', 'administrator', 'contact', 'support', 'ticket', 'bug', 'help', 'complaint'],
    sort_order: 10,
  },
  {
    slug: 'reset-password-change-email',
    category: 'Account help',
    title: 'How do I reset my password or change my email?',
    summary: 'Reset from the sign-in screen, or change both in Settings while you are signed in.',
    content: [
      '1. Forgot your password: on the sign-in screen choose "Forgot password?" and follow the emailed link to set a new one.',
      '2. Signed in and know your current password: open Settings > Password to change it.',
      '3. To change your email: open Settings > Email and confirm the new address with the verification code sent to it.',
      '4. No longer able to use your email? Choose Report a problem in the Help Center instead.',
      'Tip: Never reuse the same password on other sites, and never share your password or codes with anyone.',
    ].join('\n'),
    keywords: ['password', 'reset password', 'change password', 'forgot', 'email', 'change email', 'verification'],
    sort_order: 11,
  },
  {
    slug: 'privacy-safety',
    category: 'Settings & safety',
    title: 'How do I stay safe and control my privacy?',
    summary: 'Use privacy controls, blocking, two-factor authentication and reporting tools to protect your account.',
    content: [
      '1. Open Settings > Privacy to make your account private and control activity status and who can message you.',
      '2. Settings > Blocked accounts and Settings > Muted & restricted control who can reach you. Use the report tools on posts, comments and messages when something breaks the rules.',
      '3. Settings > Two-factor authentication adds a second step when you sign in, and Settings > Sessions can sign you out of other devices.',
      '4. Never share your password or verification codes. KikiChat staff will never ask for them.',
      '5. If you think your account was taken over, change your password and submit a Report a problem in the Help Center.',
    ].join('\n'),
    keywords: ['privacy', 'safe', 'safety', 'security', 'block', 'mute', 'two-factor', '2fa', 'private account', 'hacked', 'report user'],
    sort_order: 12,
  },
]
