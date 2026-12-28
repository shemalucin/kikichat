// mountKikiAI({ tabBar, panel, supabase, api: 'https://YOUR-APP.onrender.com/api' })
const LOOKS = { nova: ['✦', '#7c3aed'], orbit: ['◎', '#0891b2'], aurora: ['❋', '#059669'], luna: ['☾', '#c026d3'] };
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const CSS = `
.kk{background:#0f1020;color:#eef;border:1px solid #2b2d55;border-radius:18px;padding:18px;font:15px system-ui;max-width:460px;margin:auto}
.kk input{width:100%;box-sizing:border-box;background:#191a33;color:#eef;border:1px solid #34366a;border-radius:12px;padding:11px;margin:6px 0}
.kk button,.kk-tab{background:linear-gradient(135deg,#7c3aed,#2563eb);color:#fff;border:0;border-radius:999px;padding:9px 16px;cursor:pointer}
.kk-tab{box-shadow:0 0 12px #7c3aed99}
.kk button.kk-look{width:52px;height:52px;padding:0;font-size:24px;margin:6px 8px 6px 0;border:3px solid transparent}
.kk button.kk-look[aria-pressed=true]{border-color:#fff}
.kk-head{display:flex;gap:10px;align-items:center}.kk-head b{display:block}.kk-head small{color:#86efac}.kk-head details{margin-left:auto}
.kk-av{width:42px;height:42px;border-radius:50%;display:grid;place-items:center;object-fit:cover;font-size:20px}
.kk-log{height:320px;overflow:auto;display:flex;flex-direction:column;gap:8px;margin:14px 0}
.kk-log p{margin:0;padding:9px 13px;border-radius:14px;background:#222447;align-self:flex-start;max-width:80%;white-space:pre-wrap}
.kk-log p.me{background:#4c1d95;align-self:flex-end}
.kk-over{position:fixed;inset:0;background:#0f1020;color:#fff;display:grid;place-items:center;text-align:center;padding:30px;font:18px system-ui;z-index:9999}
.kk-toast{position:fixed;left:16px;right:16px;bottom:20px;max-width:460px;margin:auto;background:#7f1d1d;color:#fff;padding:14px;border-radius:12px;font:15px system-ui;z-index:9998}`;
const style = () => document.getElementById('kk-css') || document.head.append(el('style', { id: 'kk-css', textContent: CSS }));
export function toast(text, ms = 8000) {
  style(); const t = el('div', { className: 'kk-toast', role: 'alert', textContent: text, onclick: () => t.remove() });
  document.body.append(t); if (ms) setTimeout(() => t.remove(), ms);
}

export function mountKikiAI({ tabBar, panel, supabase, api }) {
  style();
  const call = async (path, body, method = body ? 'POST' : 'GET') => {
    const { data } = await supabase.auth.getSession();
    const r = await fetch(api + path, { method, body: body && JSON.stringify(body),
      headers: { Authorization: `Bearer ${data.session?.access_token}`, 'Content-Type': 'application/json' } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Connection problem. Try again.');
    return j;
  };
  const note = el('p', { role: 'status' });
  const fail = e => { note.textContent = e.message; };
  const show = (...kids) => panel.replaceChildren(el('div', { className: 'kk' }, ...kids, note));
  async function open() {
    show(); note.textContent = 'Loading…';
    try {
      const { companion, messages } = await call('/ai/companion');
      note.textContent = '';
      companion ? chat(companion, messages) : form();
    } catch (e) { fail(e); }
  }
  function form(c) {
    note.textContent = '';
    let preset = c ? null : 'nova', photo = null;
    const name = el('input', { placeholder: 'Create your AI name (e.g., Kiki, Nova, Aline AI)', maxLength: 30, value: c?.ai_name || '' });
    const looks = Object.entries(LOOKS).map(([key, [icon, color]]) => {
      const b = el('button', { className: 'kk-look', textContent: icon, ariaLabel: key, style: `background:${color}` });
      b.ariaPressed = String(key === preset);
      b.onclick = () => { preset = key; photo = null; file.value = ''; looks.forEach(x => { x.ariaPressed = String(x === b); }); };
      return b;
    });
    const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', onchange: () => {
      const f = file.files[0]; if (!f) return;
      if (f.size > 5 * 1024 * 1024) { file.value = ''; return fail(new Error('Choose an image under 5 MB.')); }
      const r = new FileReader(); r.onload = () => { photo = r.result; preset = null; looks.forEach(x => { x.ariaPressed = 'false'; }); }; r.readAsDataURL(f);
    } });
    const go = el('button', { textContent: c ? 'Save' : 'Start Chatting', onclick: async () => {
      if (name.value.trim().length < 2) return fail(new Error('Choose a name of 2–30 characters.'));
      go.disabled = true;
      try { await call('/ai/companion', { name: name.value, preset, photo }); await open(); } catch (e) { fail(e); }
      go.disabled = false;
    } });
    show(el('h3', { textContent: c ? 'Edit your AI' : 'Create your AI' }), name, el('div', {}, ...looks), el('label', {}, 'Or upload a photo', file), go);
  }
  function chat(c, messages) {
    const [icon, color] = LOOKS[c.avatar_preset] || LOOKS.nova;
    const av = c.avatar ? el('img', { className: 'kk-av', src: c.avatar, alt: '' }) : el('span', { className: 'kk-av', textContent: icon, style: `background:${color}` });
    const log = el('div', { className: 'kk-log' });
    const add = (role, text) => { log.append(el('p', { className: role === 'user' ? 'me' : '', textContent: text })); log.scrollTop = log.scrollHeight; };
    const menu = el('details', {}, el('summary', { textContent: '⋯', ariaLabel: 'Menu' }),
      el('button', { textContent: 'Edit name/photo', onclick: () => form(c) }),
      el('button', { textContent: 'Clear chat', onclick: async () => {
        try { await call('/ai/messages', null, 'DELETE'); log.replaceChildren(); menu.open = false; } catch (e) { fail(e); }
      } }));
    const box = el('input', { placeholder: 'Message…', maxLength: 2000 });
    const send = el('button', { textContent: 'Send' });
    send.onclick = async () => {
      const text = box.value.trim(); if (!text || send.disabled) return;
      send.disabled = true; box.value = ''; add('user', text); note.textContent = `${c.ai_name} is typing…`;
      try { add('assistant', (await call('/ai/companion-chat', { message: text })).reply); note.textContent = ''; }
      catch (e) { log.lastChild.remove(); box.value = text; fail(e); }
      send.disabled = false;
    };
    box.onkeydown = e => { if (e.key === 'Enter') send.onclick(); };
    show(el('div', { className: 'kk-head' }, av, el('div', {}, el('b', { textContent: c.ai_name }), el('small', { textContent: 'AI Assistant • Online' })), menu), log, box, send);
    messages.forEach(m => add(m.role, m.content));
  }
  tabBar.append(el('button', { className: 'kk-tab', textContent: '✨ AI', onclick: open }));
}

// const ok = await handleFollow(supabase.from('follows').insert(row), () => setFollowing(false))
export async function handleFollow(request, revert) {
  const { error } = await request;
  if (!error) return true;
  revert();
  toast(error.message.includes('DAILY_FOLLOW_LIMIT_EXCEEDED')
    ? 'You are not allowed to follow more than 10 users per day. Please try again tomorrow.' : 'Could not follow. Please try again.');
  return false;
}

// Call once after sign-in: locked screen plus live warnings.
export async function guardAccount(supabase, userId) {
  style();
  const check = async () => {
    const { data } = await supabase.rpc('my_account_status');
    const s = data?.[0]?.status;
    const text = s === 'suspended_review' ? '🔒 Your account has been suspended due to repeated policy violations. Your case is currently under review—please wait 15 days for a final decision.'
      : s === 'banned_forever' ? 'Your KikiChat account has been permanently closed due to severe violations of our Terms of Service.' : null;
    if (text && !document.querySelector('.kk-over')) document.body.append(el('div', { className: 'kk-over', role: 'alertdialog', textContent: text }));
  };
  supabase.channel('kk-guard').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${userId}` },
    ({ new: n }) => { if (n.type.startsWith('moderation_')) { toast(n.body, 0); check(); } }).subscribe();
  await check();
}
