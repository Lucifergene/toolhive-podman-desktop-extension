"""Validate coverage, paired geometry, provenance and evidence image dimensions."""
import hashlib,json,struct,sys
from pathlib import Path
sys.dont_write_bytecode=True
OUT=Path(__file__).resolve().parent
base=['servers-'+s for s in ['all','running','transitioning','stopped','attention','type-local','type-remote','group-default']]
base+=['registry-'+s for s in ['cards','list','type-local','type-remote']]
base+=['settings-'+s for s in ['connection','registry','secrets','diagnostics']]
base+=['detail-'+s for s in ['overview','tools','configuration','logs']]
native=['containers','pods','images','volumes','preferences-appearance','container-detail']
matrix=[f'{n}-{t}-app' for n in base for t in ['light','dark']]
matrix+=[f'{n}-{t}-native' for n in native for t in ['light','dark']]
result={'required_app_pairs':len(base),'native_pairs':len(native),'matrix_pngs':len(matrix),'pngs':{},'geometry':{}}
for p in sorted(OUT.glob('*.png')):
 data=p.read_bytes(); assert data[:8]==b'\x89PNG\r\n\x1a\n'
 dims=struct.unpack('>II',data[16:24]); assert dims==(1440,900),(p.name,dims)
 result['pngs'][p.name]={'dimensions':dims,'sha256':hashlib.sha256(data).hexdigest()}
for n in matrix:
 assert (OUT/(n+'.png')).exists(),n
 d=json.loads((OUT/(n+'.json')).read_text())
 if n.endswith('-app'):
  assert '--0hufMTT' in d['assets'][0],n
  assert 'px-5' in d['nav'],n
 t='light' if '-light-' in n else 'dark'
 assert d['tokens']['--pd-content-bg']=={'light':'#f6f6f6','dark':'#222222'}[t],n
for n in base:
 a,b=[json.loads((OUT/(f'{n}-{t}-app.json')).read_text()) for t in ['light','dark']]
 # Compare stable shell geometry, not dynamic registry names or log contents.
 def shell(d):
  return [e for e in d['items'] if e['tag']=='H1' or e.get('label')=='Tab Content' or e['cls'].split(' ')[0] in ['registry-grid','registry-list','detail-content','settings-tabs','page-content']]
 aa,bb=shell(a),shell(b)
 assert len(aa)==len(bb),n
 diffs=[abs(e[k]-f[k]) for e,f in zip(aa,bb) for k in ['x','y','w']]
 # Registry grid/list height is intentionally content dependent.
 if not n.startswith('registry'):diffs += [abs(e['h']-f['h']) for e,f in zip(aa,bb)]
 maxdiff=max(diffs,default=0); assert maxdiff<=1,(n,maxdiff)
 result['geometry'][n]={'max_stable_shell_delta_css_px':maxdiff}
for t in ['light','dark']:
 d=json.loads((OUT/(f'keyboard-sort-descending-{t}-app.json')).read_text())
 assert any(e['ariaSort']=='descending' for e in d['items'])
 d=json.loads((OUT/(f'keyboard-selection-checked-{t}-app.json')).read_text())
 assert any(e.get('text')=='Start selected (4)' for e in d['items'])
 d=json.loads((OUT/(f'registry-list-400-{t}-app.json')).read_text());assert d['width']==400
print(json.dumps({'required_app_pairs':len(base),'native_pairs':len(native),'matrix_pngs':len(matrix),'total_pngs':len(result['pngs']),'maximum_theme_geometry_delta':max(x['max_stable_shell_delta_css_px'] for x in result['geometry'].values())},indent=2))
(OUT/'verification.json').write_text(json.dumps(result,indent=2))
