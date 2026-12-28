"""Additional read-only native detail/settings analogues; restore system mode."""
import asyncio
from pathlib import Path
from playwright.async_api import async_playwright
from cdp_raw import CDP
from capture_run import record
ROOT=Path(__file__).parent
async def main():
    async with async_playwright() as p:
        b=await p.chromium.connect_over_cdp('http://localhost:9222')
        page=b.contexts[0].pages[0]
        await page.set_viewport_size({'width':1440,'height':900})
        async def settings():
            await page.get_by_role('link',name='Settings',exact=True).click()
            if not await page.get_by_role('link',name='Appearance',exact=True).count():
                await page.get_by_role('link',name='preferences',exact=True).click()
            await page.get_by_role('link',name='Appearance',exact=True).click()
        async def theme(old,new):
            await settings()
            await page.get_by_role('button',name=old,exact=True).first.click()
            await page.get_by_role('button',name=new,exact=True).last.click()
            await page.wait_for_timeout(1000)
        async def shot(name):
            await page.wait_for_timeout(700)
            c=CDP('page'); c.shot(name+'.png');record(name,c);c.ws.close()
            print(name,flush=True)
        try:
            await theme('system','light')
            for t in ['light','dark']:
                if t=='dark': await theme('light','dark')
                await shot('preferences-appearance-'+t+'-native')
                await page.get_by_role('link',name='Containers',exact=True).click()
                await page.get_by_role('button',name='atlassian RUNNING',exact=True).click()
                await page.get_by_role('link',name='Summary',exact=True).click()
                print(await page.locator('body').aria_snapshot())
                await shot('container-detail-'+t+'-native')
        finally:
            await theme('dark','system')
            c=CDP('page');c.shot('appearance-restored-system-native.png');c.ws.close()
            await page.get_by_role('link',name='Volumes',exact=True).click()
asyncio.run(main())
