import asyncio,json,base64,uuid
from pathlib import Path
from urllib.parse import urlsplit,parse_qs
from playwright.async_api import async_playwright,expect
ROOT='http://localhost:5190'
SHOTS=Path(__file__).parent/'screenshots';SHOTS.mkdir(parents=True,exist_ok=True)
ME='00000000-0000-4000-8000-000000000001'
GROUP='00000000-0000-4000-8000-000000000003'
PIX=base64.b64decode('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7')
async def main():
 errors=[];drafts=[]
 profile={'id':ME,'username':'kiki_test','full_name':'Kiki Test','avatar_url':None}
 group={'id':GROUP,'name':'Weekend Crew','description':'Test group','owner_id':ME,'avatar_url':None,'created_at':'2026-12-30T00:00:00Z'}
 async def route(r):
  u=urlsplit(r.request.url);p=u.path;q=parse_qs(u.query);method=r.request.method
  if u.hostname in ('media.giphy.com','fonts.googleapis.com','fonts.gstatic.com','api.dicebear.com') or method=='GET' and p.endswith(('.gif','.jpg','.png')) and not p.startswith('/src/'):
   return await r.fulfill(status=200,content_type='image/gif',body=PIX) if u.hostname!='fonts.googleapis.com' else await r.fulfill(status=200,content_type='text/css',body='')
  if u.hostname=='test.supabase.invalid':
   data=[]
   if '/auth/v1/user' in p:data=profile
   elif '/storage/v1/object/' in p:
    if method=='POST':data={'Key':p,'Id':str(uuid.uuid4())}
    else:return await r.fulfill(status=200,content_type='image/gif',body=PIX)
   elif p.endswith('/profiles'):data=profile if 'application/vnd.pgrst.object+json' in r.request.headers.get('accept','') else [profile]
   elif p.endswith('/chat_group_members'):data=[{'group':group}] if 'group:' in q.get('select',[''])[0] else [{'group_id':GROUP,'user_id':ME,'role':'owner'}]
   elif p.endswith('/chat_group_messages'):data=[{'id':'test-message','group_id':GROUP,'sender_id':ME,'content':'**Hello team**','message_type':'text','media_path':None,'created_at':'2026-12-30T00:00:00Z'}]
   elif '/rpc/' in p:data=[]
   return await r.fulfill(status=200,content_type='application/json',body=json.dumps(data))
  if p.startswith('/api/content/drafts'):
   if method=='GET':data={'drafts':drafts}
   elif method=='POST' and p.endswith('/publish'):
    d=next(d for d in drafts if d['id']==p.split('/')[-2]);d['status']='published';data={'draft':d}
   elif method in ('POST','PATCH'):
    b=r.request.post_data_json
    d=next((d for d in drafts if d['id']==p.split('/')[-1]),None) if method=='PATCH' else None
    if d is None:d={'id':str(uuid.uuid4()),'created_at':'2026-12-30T00:00:00Z','updated_at':'2026-12-30T00:00:00Z'};drafts.insert(0,d)
    for a,k in [('caption','caption'),('mediaType','media_type'),('targetType','target_type'),('mediaUrl','media_url'),('mediaUrls','media_urls'),('audience','audience'),('scheduledAt','scheduled_at')]:d[k]=b.get(a)
    d['status']='scheduled' if b.get('scheduledAt') else 'draft';d['last_error']=None;data={'draft':d}
   elif method=='DELETE':drafts[:]=[d for d in drafts if d['id']!=p.split('/')[-1]];data={'ok':True}
   return await r.fulfill(status=200,content_type='application/json',body=json.dumps(data))
  return await r.continue_()
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(headless=True)
  ctx=await browser.new_context(viewport={'width':1280,'height':1800})
  await ctx.route('**/*',route)
  def attach(page):
   page.on('pageerror',lambda e:errors.append(str(e)))
   page.on('response',lambda r:errors.append(f'HTTP {r.status} {r.url}') if r.status>=400 and r.url.startswith(ROOT) else None)
   page.on('requestfailed',lambda r:errors.append(f'failed {r.url}') if r.url.startswith(ROOT) and 'ERR_ABORTED' not in (r.failure or '') else None)
  ctx.on('page',attach);page=await ctx.new_page()
  async def overflow():
   assert await page.evaluate('document.documentElement.scrollWidth<=window.innerWidth'), 'horizontal page overflow'
  try:
   await page.goto(ROOT+'/tests/ui.html',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='Add GIF or emoji')).to_be_visible()
   await expect(page.get_by_role('button',name='Add GIF or emoji')).to_have_count(1)
   for width,height in [(320,640),(360,720),(390,844),(430,932),(844,390),(768,1024),(1280,1800)]:
    await page.set_viewport_size({'width':width,'height':height})
    await page.get_by_role('button',name='Add GIF or emoji').click()
    await expect(page.get_by_role('dialog',name='GIF and emoji picker')).to_be_visible()
    await page.get_by_role('button',name='GIFs',exact=True).click()
    await page.get_by_role('searchbox',name='Search GIFs').fill('cat')
    await expect(page.get_by_role('button',name='Cat typing work busy',exact=True)).to_be_visible()
    b=await page.get_by_role('dialog',name='GIF and emoji picker').bounding_box()
    assert b['x']>=0 and b['x']+b['width']<=width+1 and b['y']>=0 and b['y']+b['height']<=height+1,str(b)
    await overflow()
    if width==390:await page.screenshot(path=str(SHOTS/'picker-390.png'))
    await page.keyboard.press('Escape')
    await expect(page.get_by_role('dialog')).to_have_count(0)
    print('picker viewport ok:',width,height)
   await page.set_viewport_size({'width':390,'height':844})
   await page.get_by_role('button',name='Add GIF or emoji').click()
   await page.get_by_role('button',name='GIFs',exact=True).click()
   await page.get_by_role('searchbox',name='Search GIFs').fill('cat')
   await page.get_by_role('button',name='Cat typing work busy',exact=True).click()
   await expect(page.get_by_label('Message',exact=True)).to_have_value(__import__('re').compile(r'!\[GIF\]'))
   await expect(page.get_by_label('GIF preview')).to_be_visible()
   await page.get_by_label('Message',exact=True).fill('hello')
   await page.get_by_role('button',name='Text formatting').click()
   for name,prefix in [('Bold','**'),('Italic','*'),('Underline','__'),('Strikethrough','~~'),('Code','`'),('Quote','> ')]:
    field=page.get_by_label('Message',exact=True);await field.fill('hello');await field.evaluate('(el)=>{el.focus();el.setSelectionRange(0,5)}')
    await page.get_by_role('button',name=name,exact=True).click()
    await expect(field).to_have_value(prefix+'hello'+('' if name=='Quote' else prefix))
   await overflow();await page.screenshot(path=str(SHOTS/'formatting-390.png'));print('GIF insertion, preview, search exclusion and all six styles ok')
   await page.goto(ROOT+'/tests/ui.html?screen=drafts',wait_until='domcontentloaded')
   await expect(page.get_by_role('heading',name='Draft studio')).to_be_visible()
   await page.get_by_label('Caption or story text').fill('My image draft')
   await page.set_input_files('input[type=file]',{'name':'photo.jpg','mimeType':'image/jpeg','buffer':PIX})
   await expect(page.get_by_text('Media uploaded and attached to this draft.',exact=True)).to_be_visible()
   await page.get_by_role('button',name='Save draft',exact=True).click()
   await expect(page.get_by_text('My image draft',exact=True)).to_be_visible()
   await page.get_by_role('button',name='Edit draft').click()
   await expect(page.get_by_label('Caption or story text')).to_have_value('My image draft')
   await page.get_by_label('Caption or story text').fill('Updated image draft')
   await page.get_by_role('button',name='Save draft',exact=True).click()
   await expect(page.get_by_text('Updated image draft',exact=True)).to_be_visible()
   await page.get_by_role('button',name='Publish draft now').click()
   await expect(page.get_by_text('Published successfully',exact=True)).to_be_visible()
   await page.get_by_role('button',name='Story',exact=True).click()
   await page.get_by_label('Caption or story text').fill('Scheduled story')
   await page.set_input_files('input[type=file]',{'name':'story.jpg','mimeType':'image/jpeg','buffer':PIX})
   await expect(page.get_by_text('Media uploaded and attached to this draft.',exact=True)).to_be_visible()
   await page.get_by_label('Schedule publishing date and time').fill('2027-01-01T12:00')
   await page.get_by_role('button',name='Schedule',exact=True).click()
   await expect(page.get_by_text('Your content is scheduled.',exact=True)).to_be_visible()
   assert drafts[0]['target_type']=='story' and drafts[0]['media_urls']==[] and drafts[0]['scheduled_at'].endswith('Z')
   await page.get_by_label('Caption or story text').fill('Video draft')
   await page.set_input_files('input[type=file]',{'name':'video.mp4','mimeType':'video/mp4','buffer':b'isolated-test-video'})
   await expect(page.get_by_text('Media uploaded and attached to this draft.',exact=True)).to_be_visible()
   await page.get_by_role('button',name='Save draft',exact=True).click()
   await expect(page.get_by_text('Video draft',exact=True)).to_be_visible()
   for w,h in [(320,640),(360,720),(390,844),(430,932),(844,390),(768,1024),(1280,1800)]:
    await page.set_viewport_size({'width':w,'height':h});await overflow()
   await page.set_viewport_size({'width':390,'height':844});await page.screenshot(path=str(SHOTS/'drafts-390.png'))
   print('draft image/video/story save/edit/publish/schedule UI and seven viewport widths ok (isolated responses)')
   await page.goto(ROOT+'/tests/ui.html?screen=chat',wait_until='domcontentloaded')
   await expect(page.get_by_role('link',name='Groups Conversations with your people ›')).to_be_visible()
   await expect(page.get_by_role('searchbox',name='Search chats')).to_be_visible()
   await expect(page.get_by_role('button',name='Add GIF or emoji')).to_have_count(0)
   await overflow();await page.screenshot(path=str(SHOTS/'chat-390.png'));print('Groups inside Chat and plain chat search ok')
   await page.goto(ROOT+'/tests/ui.html?screen=groups',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='Weekend Crew Test group ›')).to_be_visible()
   await page.get_by_role('button',name='Weekend Crew Test group ›').click()
   await expect(page.get_by_label('Group message')).to_be_visible()
   await expect(page.locator('.gc-bubble strong')).to_have_text('Hello team')
   await page.get_by_role('button',name='Add GIF or emoji').click()
   await expect(page.get_by_role('dialog',name='GIF and emoji picker')).to_be_visible()
   await overflow();await page.screenshot(path=str(SHOTS/'groups-390.png'));print('Group rich messages and inline picker ok')
   if errors:raise AssertionError('; '.join(errors[:10]))
  except Exception:
   print('FAILED at',page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(SHOTS/'failure.png'));raise
  finally:await browser.close()
asyncio.run(main())
