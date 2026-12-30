# KikiChat Admin

Standalone administration site for KikiChat.

- The admin frontend uses the KikiChat backend API.
- Authentication and authorization are enforced on the backend.
- Only accounts in `public.admin_users` may access the console.
- Never put passwords, Supabase service-role keys, or secrets in this folder.

Render static site:
- Root directory: `admin`
- Build command: `echo "KikiChat Admin static site"`
- Publish directory: `.`

Payment controls remain disabled until KikiChat connects a real payment provider and transaction ledger.