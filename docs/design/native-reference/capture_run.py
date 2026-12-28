"""Paired captures; only navigation, filtering and explicitly authorized theme changes.

Original appearance=system (effective light), zoom=0.5, sidebar=187 CSS px.
No workloads or extension settings are submitted by this script.
"""
import asyncio,json,time
from pathlib import Path
from playwright.async_api import async_playwright
from cdp_raw import CDP
ROOT=Path(__file__).parent
LOG=[]

def record(name,c):
    data=c.js('''(()=>{const style=e=>{let s=getComputedStyle(e),r=e.getBoundingClientRect();return {tag:e.tagName,text:e.innerText?.slice(0,100),x:r.x,y:r.y,w:r.width,h:r.height,font:s.fontFamily,size:s.fontSize,weight:s.fontWeight,line:s.lineHeight,padding:s.padding,gap:s.gap,bg:s.backgroundColor,color:s.color,border:s.border,borderRadius:s.borderRadius}};return {url:location.href,width:innerWidth,height:innerHeight,dpr:devicePixelRatio,contentBg:getComputedStyle(document.documentElement).getPropertyValue('--pd-content-bg'),items:[...document.querySelectorAll('h1,h2,thead,tbody tr,th,td,button,input,nav,[role="region"]')].filter(e=>e.getBoundingClientRect().width).slice(0,160).map(style)}})()''')
    (ROOT/'metrics').mkdir(exist_ok=True)
    (ROOT/'metrics'/f'{name}.json').write_text(json.dumps(data,indent=2))

def wclick(text,tag='button'):
    c=CDP('webview')
    result=c.js(f'''(()=>{{let e=[...document.querySelectorAll({json.dumps(tag)})].find(e=>e.innerText.trim()==={json.dumps(text)});if(!e) return false;let r=e.getBoundingClientRect();return {{x:r.x+r.width/2,y:r.y+r.height/2}}}})()''')
    if not result: raise RuntimeError('No control '+text)
    for event in ['mousePressed','mouseReleased']:
        c.call('Input.dispatchMouseEvent',{'type':event,'x':result['x'],'y':result['y'],'button':'left','clickCount':1})
    c.ws.close()
    time.sleep(.45)

async def main():
    async with async_playwright() as p:
        b=await p.chromium.connect_over_cdp('http://localhost:9222')
        page=b.contexts[0].pages[0]
        await page.set_viewport_size({'width':1440,'height':900})
        async def capture(name,kind):
            c=CDP(kind)
            if kind=='webview':
                bounds=await page.locator('webview').evaluate('(e)=>{let r=e.getBoundingClientRect();return {width:Math.round(r.width*devicePixelRatio),height:Math.round(r.height*devicePixelRatio)}}')
                c.call('Emulation.setDeviceMetricsOverride',dict(bounds,deviceScaleFactor=0,mobile=False))
            await page.wait_for_timeout(650)
            host=CDP('page')
            host.shot(f'{name}.png')
            host.ws.close()
            record(name,c)
            c.ws.close()
            LOG.append(name)
            (ROOT/'capture-log.json').write_text(json.dumps(LOG,indent=2))
            print(name,flush=True)
        async def appearance(current,new):
            await page.get_by_role('link',name='Settings',exact=True).click()
            pref=page.get_by_role('link',name='preferences',exact=True)
            if not await page.get_by_role('link',name='Appearance',exact=True).count(): await pref.click()
            await page.get_by_role('link',name='Appearance',exact=True).click()
            await page.get_by_role('button',name=current,exact=True).first.click()
            await page.get_by_role('button',name=new,exact=True).last.click()
            await page.wait_for_timeout(800)
        try:
            await appearance('system','light')
            for theme in ['light','dark']:
                if theme=='dark': await appearance('light','dark')
                for name in ['Containers','Pods','Images','Volumes']:
                    await page.get_by_role('link',name=name,exact=True).click()
                    await capture(name.lower()+'-'+theme+'-native','page')
                await page.get_by_role('link',name='MCP Servers',exact=True).click()
                await page.wait_for_timeout(1200)
                c=CDP('webview')
                c.call('Page.reload')
                c.ws.close()
                await page.wait_for_timeout(1300)
                # Electron guests inherit host device emulation, not the smaller
                # embedded rectangle. Explicitly emulate their physical bounds.
                bounds=await page.locator('webview').evaluate('(e)=>{let r=e.getBoundingClientRect();return {width:Math.round(r.width*devicePixelRatio),height:Math.round(r.height*devicePixelRatio)}}')
                c=CDP('webview')
                c.call('Emulation.setDeviceMetricsOverride',dict(bounds,deviceScaleFactor=0,mobile=False))
                c.ws.close()
                wclick('MCP Servers')
                for label,name in [('All','all'),('Running','running'),('Starting / stopping','transitioning'),('Stopped','stopped'),('Needs attention','attention')]:
                    wclick(label)
                    await capture('servers-'+name+'-'+theme+'-app','webview')
                wclick('All')
                for value,name in [('local','local'),('remote','remote')]:
                    c=CDP('webview');c.js(f"(()=>{{let e=document.querySelectorAll('select')[0];e.value='{value}';e.dispatchEvent(new Event('change',{{bubbles:true}}));}})()");c.ws.close()
                    await capture('servers-type-'+name+'-'+theme+'-app','webview')
                c=CDP('webview');c.js("(()=>{let e=document.querySelectorAll('select')[0];e.value='all';e.dispatchEvent(new Event('change',{bubbles:true}));let g=document.querySelectorAll('select')[1];g.value='default';g.dispatchEvent(new Event('change',{bubbles:true}));})()");c.ws.close()
                await capture('servers-group-default-'+theme+'-app','webview')
                wclick('Registry')
                wclick('Cards')
                await capture('registry-cards-'+theme+'-app','webview')
                # List is the existing view toggle; do not run registry entries.
                wclick('List')
                await capture('registry-list-'+theme+'-app','webview')
                for value in ['local','remote']:
                    c=CDP('webview');c.js(f"(()=>{{let e=document.querySelector('select[aria-label=\"Registry type filter\"]');e.value='{value}';e.dispatchEvent(new Event('change',{{bubbles:true}}));}})()");c.ws.close()
                    await capture('registry-type-'+value+'-'+theme+'-app','webview')
                wclick('Settings')
                for label,name in [('Connection & startup','connection'),('Registry','registry'),('ToolHive Secrets','secrets'),('Diagnostics','diagnostics')]:
                    # Registry occurs twice: section control must be inside main content.
                    if label=='Registry':
                        c=CDP('webview');r=c.js("(()=>{let r=[...document.querySelectorAll('button')].filter(e=>e.innerText.trim()==='Registry').at(-1).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");c.call('Input.dispatchMouseEvent',dict(r,type='mousePressed',button='left',clickCount=1));c.call('Input.dispatchMouseEvent',dict(r,type='mouseReleased',button='left',clickCount=1));c.ws.close()
                    else: wclick(label)
                    await capture('settings-'+name+'-'+theme+'-app','webview')
                wclick('MCP Servers')
                wclick('All')
                wclick('atlassian','a')
                for label,name in [('Overview','overview'),('Tools','tools'),('Configuration','configuration'),('Logs','logs')]:
                    wclick(label)
                    await capture('detail-'+name+'-'+theme+'-app','webview')
        finally:
            # Always restore original persisted appearance mode, not just its color.
            current=await page.locator('html').get_attribute('class')
            await page.get_by_role('link',name='Settings',exact=True).click()
            if not await page.get_by_role('link',name='Appearance',exact=True).count():
                await page.get_by_role('link',name='preferences',exact=True).click()
            await page.get_by_role('link',name='Appearance',exact=True).click()
            buttons=page.get_by_role('region',name='Content',exact=True).get_by_role('button')
            await buttons.first.click()
            await page.get_by_role('button',name='system',exact=True).last.click()
            await page.wait_for_timeout(600)
            (ROOT/'theme-restoration.txt').write_text('Original appearance: system (effective light). Restored via Appearance dropdown to system.\n'+await page.get_by_role('region',name='Content',exact=True).inner_text())
            await page.get_by_role('link',name='Volumes',exact=True).click()

if __name__=='__main__':
    asyncio.run(main())
