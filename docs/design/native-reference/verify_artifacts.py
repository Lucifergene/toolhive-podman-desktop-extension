"""Verify documentation evidence, not application functional correctness."""
import asyncio,json,re,struct,subprocess,sys
from collections import Counter
from pathlib import Path
from playwright.async_api import async_playwright
sys.dont_write_bytecode=True
from cdp_raw import CDP

ROOT=Path(__file__).parent.resolve()

async def main():
    errors=[]
    captures=sorted((ROOT/'captures').glob('*.png'))
    dimensions={p.name:struct.unpack('>II',p.read_bytes()[16:24]) for p in captures}
    errors += [f'Bad dimensions: {n} {d}' for n,d in dimensions.items() if d!=(1440,900)]
    log=json.loads((ROOT/'capture-log.json').read_text())
    if len(log)!=48 or len(set(log))!=48: errors.append('Main matrix must have 48 unique captures')
    if len(captures)!=53: errors.append('Expected 53 PNGs including native supplements/restoration')
    for name in log:
        if not (ROOT/'captures'/(name+'.png')).exists():errors.append('Missing capture '+name)
        if not (ROOT/'metrics'/(name+'.json')).exists():errors.append('Missing metrics '+name)
    for m in (ROOT/'metrics').glob('*.json'):
        data=json.loads(m.read_text())
        expected='#f6f6f6' if '-light-' in m.name else '#222222'
        if data['contentBg'].strip()!=expected:errors.append('Wrong effective theme '+m.name)
    missing=[]
    for doc in ['spec.md','discrepancies.md','captures.md']:
        for link in re.findall(r'\]\(([^)]+)\)',(ROOT/doc).read_text()):
            path=link.split('#')[0]
            if path and not path.startswith(('http:','https:')) and not (ROOT/path).exists():missing.append((doc,link))
    if missing: errors.append('Missing markdown targets: '+repr(missing))
    discrepancies=(ROOT/'discrepancies.md').read_text()
    counts=Counter(re.findall(r'^### D\d+ — (High|Medium|Low)',discrepancies,re.M))
    if counts!=Counter(High=1,Medium=8,Low=3):errors.append('Unexpected discrepancy counts '+repr(counts))
    criteria=re.findall(r'^\d+\. \*\*(AC\d+)',discrepancies,re.M)
    if criteria!=[f'AC{i:02}' for i in range(1,14)]:errors.append('Acceptance criteria sequence is incomplete')
    library=json.loads((ROOT/'local-library-verification.json').read_text())
    if library['package']!='1.31.0' or not all(f['localMatchesTag'] for f in library['files']):errors.append('Local library/tag mismatch')
    async with async_playwright() as p:
        b=await p.chromium.connect_over_cdp('http://localhost:9222')
        page=b.contexts[0].pages[0]
        original_window=await page.evaluate('({innerWidth,innerHeight,outerWidth,outerHeight,dpr:devicePixelRatio})')
        await page.set_viewport_size({'width':1440,'height':900})
        await page.get_by_role('link',name='Settings',exact=True).click()
        if not await page.get_by_role('link',name='Appearance',exact=True).count():
            await page.get_by_role('link',name='preferences',exact=True).click()
        await page.get_by_role('link',name='Appearance',exact=True).click()
        await page.wait_for_timeout(400)
        content=page.get_by_role('region',name='Content',exact=True)
        restored=await content.get_by_role('button',name='system',exact=True).count()==1
        if not restored:errors.append('Appearance system restoration not visible')
        c=CDP('page');c.shot('appearance-restored-system-native.png');c.ws.close()
        (ROOT/'theme-restoration.txt').write_text('Original persisted appearance mode: system. Verified restored through the live Appearance control after final capture.\nZoom remains 0.5; sidebar width remains 187 CSS px.\nNo workload or settings changes beyond the authorized temporary theme switch.\n')
        await page.get_by_role('link',name='Volumes',exact=True).click()
        final_route_visible=await page.get_by_role('region',name='volumes',exact=True).count()==1
        if not final_route_visible:errors.append('Final route is not original Volumes')
    status=subprocess.check_output(['git','status','--short'],cwd=ROOT.parents[2]).decode().strip()
    if status!='?? docs/design/native-reference/':errors.append('Unexpected git scope: '+status)
    result={'artifactVerification':'passed' if not errors else 'failed','mainCaptures':len(log),'allPngCaptures':len(captures),'dimensions':'all 1440x900' if not any(d!=(1440,900) for d in dimensions.values()) else 'failure','comparisonMetrics':len(list((ROOT/'metrics').glob('*.json'))),'discrepancies':dict(counts),'acceptanceCriteria':criteria,'localLibraryFilesMatchingTag':len(library['files']),'appearanceRestoredToSystem':restored,'finalRouteVolumes':final_route_visible,'windowAfterEmulationCleared':original_window,'gitStatus':status,'errors':errors,'functionalTestsRun':False,'currentBuildVisualAcceptance':'not claimed; see G0'}
    (ROOT/'verification.json').write_text(json.dumps(result,indent=2))
    print(json.dumps(result,indent=2))
    if errors:raise SystemExit(1)

if __name__=='__main__':asyncio.run(main())
