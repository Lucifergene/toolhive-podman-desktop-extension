"""Keyboard/hover/dialog/narrow-layout evidence; no submit or workload action."""
import asyncio,base64,json,time
from review_capture import OUT,js,call,click,select,METRICS,CDP
from playwright.async_api import async_playwright

def key(name):
    codes={'Tab':9,'Escape':27,'Enter':13,' ':32,'ArrowDown':40}
    for t in ['keyDown','keyUp']:
        params={'type':t,'key':name,'code':'Space' if name==' ' else name,'windowsVirtualKeyCode':codes[name],'nativeVirtualKeyCode':codes[name]}
        if name=='Enter' and t=='keyDown':params.update(text='\r',unmodifiedText='\r')
        call('Input.dispatchKeyEvent',params)
def hover(selector):
    pos=js(f'''(()=>{{let e=document.querySelector({json.dumps(selector)}),r=e.getBoundingClientRect();return {{x:r.x+r.width/2,y:r.y+r.height/2}}}})()''')
    call('Input.dispatchMouseEvent',dict(pos,type='mouseMoved'))

async def main():
 async with async_playwright() as p:
  b=await p.chromium.connect_over_cdp('http://localhost:9222'); page=b.contexts[0].pages[0]
  await page.set_viewport_size({'width':1440,'height':900})
  async def guest():
    await page.get_by_role('link',name='MCP Servers',exact=True).click(); await page.wait_for_timeout(900)
    call('Page.reload'); await page.wait_for_timeout(900)
    bounds=await page.locator('webview').evaluate('(e)=>{let r=e.getBoundingClientRect();return {width:Math.round(r.width*devicePixelRatio),height:Math.round(r.height*devicePixelRatio)}}')
    call('Emulation.setDeviceMetricsOverride',dict(bounds,deviceScaleFactor=0,mobile=False))
    return bounds
  async def appearance(current,new):
    await page.get_by_role('link',name='Settings',exact=True).click()
    if not await page.get_by_role('link',name='Appearance',exact=True).count():await page.get_by_role('link',name='preferences',exact=True).click()
    await page.get_by_role('link',name='Appearance',exact=True).click()
    await page.get_by_role('button',name=current,exact=True).first.click(); await page.get_by_role('button',name=new,exact=True).last.click(); await page.wait_for_timeout(1000)
    if new in ['light','dark']:
      expected={'light':'#f6f6f6','dark':'#222222'}[new]
      await page.wait_for_function('(v)=>getComputedStyle(document.documentElement).getPropertyValue("--pd-content-bg").trim()===v',arg=expected)
  async def capture(name,kind='webview'):
    await page.wait_for_timeout(150)
    (OUT/(name+'.png')).write_bytes(base64.b64decode(call('Page.captureScreenshot',{'format':'png','captureBeyondViewport':False},'page')['data']))
    (OUT/(name+'.json')).write_text(json.dumps(js(METRICS,kind),indent=2)); print(name,flush=True)
  current='system'
  try:
   for theme in ['light','dark']:
    await appearance(current,theme); current=theme
    await page.get_by_role('link',name='Containers',exact=True).click()
    await page.get_by_text('atlassian',exact=True).first.click()
    await page.get_by_text('Summary',exact=True).click(); await page.wait_for_timeout(300)
    await capture('container-detail-'+theme+'-native','page')
    bounds=await guest(); click('MCP Servers'); click('All')
    # Actual keyboard navigation from the first route button; no scripted focus().
    click('MCP Servers'); seen=set(); walk=[]
    for i in range(45):
      key('Tab')
      a=js('(()=>{let e=document.activeElement,s=getComputedStyle(e),r=e.getBoundingClientRect();return {tag:e.tagName,text:e.innerText?.slice(0,60),label:e.getAttribute("aria-label"),title:e.title,type:e.type,cls:e.className,outline:s.outline,offset:s.outlineOffset,focusVisible:e.matches(":focus-visible"),x:r.x,y:r.y,w:r.width,h:r.height}})()'); walk.append(a)
      category=None
      if a['text']=='Registry':category='route'
      elif a['text']=='Running':category='filter'
      elif a['tag']=='INPUT' and a.get('type')=='checkbox':category='selection'
      elif 'sort-button' in str(a.get('cls')):category='sort'
      elif a.get('label') and any(x in a['label'].lower() for x in ['stop ','start ','restart ']):category='rowaction'
      elif a['tag']=='INPUT' and a.get('type')=='text':category='search-input'
      if category and category not in seen:
        seen.add(category); await capture('focus-'+category+'-'+theme+'-app')
        if category=='selection':
          key(' '); await capture('keyboard-selection-checked-'+theme+'-app'); key(' ')
        if category=='sort':
          key('Enter'); await capture('keyboard-sort-descending-'+theme+'-app'); key('Enter')
      if category=='rowaction':break
    (OUT/('keyboard-walk-'+theme+'.json')).write_text(json.dumps(walk,indent=2))
    # Hover on a native row action without invoking it.
    hover('button[aria-label^="Stop "]'); await capture('hover-rowaction-'+theme+'-app')
    # Opening only the overflow menu is read-only; Escape must return focus.
    pos=js('(()=>{let r=document.querySelector("button[aria-label=\\"More actions for atlassian\\"]").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()')
    for t in ['mousePressed','mouseReleased']:call('Input.dispatchMouseEvent',dict(pos,type=t,button='left',clickCount=1))
    key('ArrowDown'); await capture('row-menu-keyboard-'+theme+'-app'); key('Escape')
    # Inspect header/icon alignment, row geometry and contrast mapping.
    extra=js('''(()=>{const box=e=>{let r=e.getBoundingClientRect(),s=getComputedStyle(e);return {x:r.x,y:r.y,w:r.width,h:r.height,padding:s.padding,bg:s.backgroundColor,color:s.color,display:s.display,border:s.border,outline:s.outline}};return {table:box(document.querySelector('[role="table"]')),headers:[...document.querySelectorAll('.srv-header-row>[role="columnheader"]')].map(box),rows:[...document.querySelectorAll('[role="row"]')].filter(e=>e.querySelector('[role="cell"]')).slice(0,3).map(e=>({row:box(e),cells:[...e.children].map(box)})),sort:[...document.querySelectorAll('.sort-button')].map(e=>{let r=document.createRange();r.selectNode(e.firstChild);let t=r.getBoundingClientRect();return {label:e.getAttribute('aria-label'),button:box(e),text:{x:t.x,y:t.y,w:t.width,h:t.height},icon:box(e.querySelector('svg'))}}),statuses:[...document.querySelectorAll('.status-tile')].map(e=>({label:e.title,...box(e)}))}})()''')
    (OUT/('precise-servers-'+theme+'.json')).write_text(json.dumps(extra,indent=2))
    click('Manage groups'); key('Tab'); await capture('focus-dialog-'+theme+'-app'); key('Escape')
    click('Settings'); click('Registry',last=True)
    # Click source selector, then Tab enters the adjacent OAuth input without editing.
    pos=js('(()=>{let r=document.querySelector("select").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()')
    for t in ['mousePressed','mouseReleased']:call('Input.dispatchMouseEvent',dict(pos,type=t,button='left',clickCount=1))
    key('Escape'); key('Tab'); await capture('focus-oauth-input-'+theme+'-app')
    hover('.field-shell'); await capture('hover-oauth-field-'+theme+'-app')
    click('MCP Servers'); click('All'); click('atlassian','a'); click('Overview'); key('Tab'); await capture('focus-detail-tab-'+theme+'-app')
    click('Edit configuration'); key('Tab'); await capture('edit-dialog-native-selects-'+theme+'-app'); key('Escape')
    # Stress the real, naturally multiline Configuration in a shorter guest.
    stress_c=CDP('webview'); dpr=js('devicePixelRatio')
    stress_c.call('Emulation.setDeviceMetricsOverride',{'width':round(700*dpr),'height':round(500*dpr),'deviceScaleFactor':0,'mobile':False})
    click('Configuration')
    call('Input.dispatchMouseEvent',{'type':'mouseWheel','x':450,'y':360,'deltaX':0,'deltaY':500})
    await capture('detail-configuration-short-scroll-'+theme+'-app')
    click('Logs'); await capture('detail-logs-short-'+theme+'-app')
    stress_c.call('Emulation.clearDeviceMetricsOverride'); stress_c.ws.close()
    click('MCP Servers'); click('Registry'); click('List')
    narrow_c=CDP('webview')
    dpr=js('devicePixelRatio')
    narrow_c.call('Emulation.setDeviceMetricsOverride',{'width':round(400*dpr),'height':round(763*dpr),'deviceScaleFactor':0,'mobile':False})
    await capture('registry-list-400-'+theme+'-app')
    narrow=js('''(()=>{let es=[...document.querySelectorAll('.registry-card')].slice(0,5);return es.map(e=>({name:e.dataset.name,text:e.innerText,height:e.getBoundingClientRect().height,width:e.getBoundingClientRect().width,children:[...e.querySelectorAll('h2,p,button,.registry-card-foot>span')].map(x=>{let r=x.getBoundingClientRect(),s=getComputedStyle(x);return {text:x.innerText,x:r.x,y:r.y,w:r.width,h:r.height,line:s.lineHeight,padding:s.padding}})}))})()''')
    (OUT/('narrow-content-'+theme+'.json')).write_text(json.dumps(narrow,indent=2))
    assert abs(js('innerWidth')-400)<=1
    narrow_c.call('Emulation.clearDeviceMetricsOverride'); narrow_c.ws.close()
    call('Emulation.setDeviceMetricsOverride',dict(bounds,deviceScaleFactor=0,mobile=False))
  finally:
    await appearance(current,'system')
    await capture('appearance-restored-system-final-native','page')
    await guest(); click('MCP Servers'); click('All')
    call('Emulation.clearDeviceMetricsOverride'); call('Emulation.clearDeviceMetricsOverride',kind='page')
    (OUT/'restoration-final.json').write_text(json.dumps({'appearance':'system','host':await page.evaluate('({width:innerWidth,height:innerHeight,dpr:devicePixelRatio})'),'guest':js('({url:location.href,nav:[...document.querySelectorAll("nav button")].map(e=>({text:e.innerText,selected:e.getAttribute("aria-pressed")}))})')},indent=2))
if __name__=='__main__':asyncio.run(main())
