"""Read-only CDP acceptance captures; user-specified 1440x900 supersedes defaults."""
import asyncio, base64, json, sys, time
sys.dont_write_bytecode = True
from pathlib import Path
from playwright.async_api import async_playwright
OUT = Path(__file__).resolve().parent
sys.path.insert(0, str(OUT.parent))
from cdp_raw import CDP

METRICS = r'''(()=>{
const props=['--pd-content-bg','--pd-content-card-bg','--pd-content-card-hover-bg','--pd-content-card-selected-bg','--pd-content-table-border','--pd-details-bg','--pd-tab-text','--pd-tab-text-highlight','--pd-tab-highlight','--pd-button-tab-text','--pd-button-tab-border-selected','--pd-status-running','--pd-status-starting','--pd-status-degraded','--pd-status-not-running','--pd-status-contrast','--pd-state-error','--pd-state-warning','--pd-input-field-stroke','--pd-input-field-hover-stroke','--pd-input-field-focused-bg','--pd-button-focus-ring'];
const style=e=>{let s=getComputedStyle(e),r=e.getBoundingClientRect();return {tag:e.tagName,cls:typeof e.className==='string'?e.className:'',label:e.getAttribute('aria-label'),testid:e.getAttribute('data-testid'),text:e.matches('h1,h2,th,button,dt,.row-status')?e.innerText?.slice(0,80):undefined,x:r.x,y:r.y,w:r.width,h:r.height,size:s.fontSize,weight:s.fontWeight,line:s.lineHeight,padding:s.padding,margin:s.margin,gap:s.gap,minHeight:s.minHeight,bg:s.backgroundColor,color:s.color,border:s.border,borderRadius:s.borderRadius,outline:s.outline,outlineOffset:s.outlineOffset,display:s.display,overflow:s.overflow,scrollHeight:e.scrollHeight,clientHeight:e.clientHeight,ariaSort:e.getAttribute('aria-sort'),pressed:e.getAttribute('aria-pressed'),disabled:e.getAttribute('aria-disabled')||e.disabled,focusVisible:e.matches(':focus-visible')}};
return {url:location.href,width:innerWidth,height:innerHeight,dpr:devicePixelRatio,assets:[...document.scripts].map(e=>e.src),nav:document.querySelector('nav')?.firstElementChild?.className,tokens:Object.fromEntries(props.map(p=>[p,getComputedStyle(document.documentElement).getPropertyValue(p).trim()])),active:document.activeElement?style(document.activeElement):null,items:[...document.querySelectorAll('h1,h2,th,td,thead,tbody tr,[role="row"],[role="columnheader"],[role="cell"],button,input,select,nav,.page-content,.table-controls,.registry-controls,.registry-grid,.registry-list,.registry-card,.registry-symbol,.registry-description,.status-tile,.field-shell,.detail-content,.meta,dt,dd,.settings-tabs,.filters,[aria-label="Tab Content"],[aria-label="Tab Content"]>div,[data-testid="filter-empty"],[data-testid="filter-empty"] svg,[role="dialog"],.secrets-table,.row-name,.row-status')].filter(e=>e.getBoundingClientRect().width&&e.getBoundingClientRect().height).slice(0,900).map(style)}})()'''

def js(code, kind='webview'):
    c=CDP(kind)
    try: return c.js(code)
    finally: c.ws.close()
def call(method, params=None, kind='webview'):
    c=CDP(kind)
    try:return c.call(method,params)
    finally:c.ws.close()
def click(text, tag='button', last=False):
    result=js(f'''(()=>{{let es=[...document.querySelectorAll({json.dumps(tag)})].filter(e=>e.innerText.trim()==={json.dumps(text)});let e=es.at({-1 if last else 0});if(!e)throw Error('Missing '+{json.dumps(text)});let r=e.getBoundingClientRect();return {{x:r.x+r.width/2,y:r.y+r.height/2}}}})()''')
    for event in ['mousePressed','mouseReleased']:
        call('Input.dispatchMouseEvent',dict(result,type=event,button='left',clickCount=1))
    time.sleep(.25)
def select(index,value,selector='select'):
    return js(f'''(()=>{{let e=document.querySelectorAll({json.dumps(selector)})[{index}];e.value={json.dumps(value)};e.dispatchEvent(new Event('change',{{bubbles:true}}));return e.value}})()''')

async def main():
  async with async_playwright() as p:
    browser=await p.chromium.connect_over_cdp('http://localhost:9222')
    page=browser.contexts[0].pages[0]
    await page.get_by_role('link',name='MCP Servers',exact=True).click(); await page.wait_for_timeout(900)
    original={'host':await page.evaluate('({url:location.href,width:innerWidth,height:innerHeight,dpr:devicePixelRatio})'),'appearance':'system','guest':js('location.href')}
    (OUT/'original-state.json').write_text(json.dumps(original,indent=2))
    await page.set_viewport_size({'width':1440,'height':900})
    log=[]
    async def capture(name,kind='webview'):
        if kind=='webview':
            bounds=await page.locator('webview').evaluate('(e)=>{let r=e.getBoundingClientRect();return {width:Math.round(r.width*devicePixelRatio),height:Math.round(r.height*devicePixelRatio)}}')
            call('Emulation.setDeviceMetricsOverride',dict(bounds,deviceScaleFactor=0,mobile=False))
        await page.wait_for_timeout(500)
        data=call('Page.captureScreenshot',{'format':'png','captureBeyondViewport':False},'page')['data']
        (OUT/(name+'.png')).write_bytes(base64.b64decode(data))
        (OUT/(name+'.json')).write_text(json.dumps(js(METRICS,kind),indent=2))
        log.append(name); (OUT/'capture-log.json').write_text(json.dumps(log,indent=2)); print(name,flush=True)
    async def appearance(current,new):
        await page.get_by_role('link',name='Settings',exact=True).click()
        if not await page.get_by_role('link',name='Appearance',exact=True).count():
            await page.get_by_role('link',name='preferences',exact=True).click()
        await page.get_by_role('link',name='Appearance',exact=True).click()
        await page.get_by_role('button',name=current,exact=True).first.click()
        await page.get_by_role('button',name=new,exact=True).last.click()
        await page.wait_for_timeout(500)
    current='system'
    try:
      for theme in ['light','dark']:
        await appearance(current,theme); current=theme
        await capture('preferences-appearance-'+theme+'-native','page')
        for label in ['Containers','Pods','Images','Volumes']:
            await page.get_by_role('link',name=label,exact=True).click(); await capture(label.lower()+'-'+theme+'-native','page')
        await page.get_by_role('link',name='MCP Servers',exact=True).click()
        await page.wait_for_timeout(1000)
        call('Page.reload'); await page.wait_for_timeout(1100)
        marker=js('({nav:document.querySelector("nav")?.firstElementChild?.className,tiles:document.querySelectorAll(".status-tile").length,assets:[...document.scripts].map(e=>e.src)})')
        assert marker['tiles']>0 and 'px-5' in marker['nav'] and '--0hufMTT' in marker['assets'][0],marker
        click('MCP Servers')
        for label,name in [('All','all'),('Running','running'),('Starting / stopping','transitioning'),('Stopped','stopped'),('Needs attention','attention')]:
            click(label); await capture('servers-'+name+'-'+theme+'-app')
        click('All')
        for val in ['local','remote']:
            select(0,val); await capture('servers-type-'+val+'-'+theme+'-app')
        select(0,'all'); select(1,'default'); await capture('servers-group-default-'+theme+'-app'); select(1,'all')
        click('Starting / stopping'); click('Clear filter'); await capture('servers-cleared-'+theme+'-app')
        click('Registry'); click('Cards'); await capture('registry-cards-'+theme+'-app')
        click('List'); await capture('registry-list-'+theme+'-app')
        for val in ['local','remote']:
            select(0,val,'select[aria-label="Registry type filter"]'); await capture('registry-type-'+val+'-'+theme+'-app')
        select(0,'all','select[aria-label="Registry type filter"]')
        click('More details →'); await capture('registry-details-dialog-'+theme+'-app'); click('Close')
        click('Settings')
        for label,name in [('Connection & startup','connection'),('Registry','registry'),('ToolHive Secrets','secrets'),('Diagnostics','diagnostics')]:
            click(label,last=label=='Registry'); await capture('settings-'+name+'-'+theme+'-app')
        click('MCP Servers'); click('All'); click('atlassian','a')
        for label in ['Overview','Tools','Configuration','Logs']:
            click(label); await capture('detail-'+label.lower()+'-'+theme+'-app')
    finally:
      await appearance(current,'system'); await capture('appearance-restored-system-native','page')
      await page.get_by_role('link',name='MCP Servers',exact=True).click(); await page.wait_for_timeout(1000); call('Page.reload'); await page.wait_for_timeout(700)
      call('Emulation.clearDeviceMetricsOverride'); call('Emulation.clearDeviceMetricsOverride',kind='page')
      (OUT/'restoration.json').write_text(json.dumps({'appearance':'system','host':await page.evaluate('({width:innerWidth,height:innerHeight,dpr:devicePixelRatio})'),'guest':js('location.href')},indent=2))
if __name__=='__main__': asyncio.run(main())
