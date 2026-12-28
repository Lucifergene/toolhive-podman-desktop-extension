"""CDP helper for Electron webview targets Playwright does not enumerate."""
import base64,json,sys,time,urllib.request
from pathlib import Path
import websocket
ROOT=Path(__file__).parent
class CDP:
    def __init__(self,kind):
        targets=json.load(urllib.request.urlopen('http://localhost:9222/json/list'))
        target=next(t for t in targets if t['type']==kind)
        self.ws=websocket.create_connection(target['webSocketDebuggerUrl'],suppress_origin=True)
        self.n=0
    def call(self,method,params=None):
        self.n+=1
        self.ws.send(json.dumps({'id':self.n,'method':method,'params':params or {}}))
        while True:
            r=json.loads(self.ws.recv())
            if r.get('id')==self.n:
                if 'error' in r: raise RuntimeError(r['error'])
                return r.get('result',{})
    def js(self,code):
        r=self.call('Runtime.evaluate',{'expression':code,'returnByValue':True,'awaitPromise':True})
        if 'exceptionDetails' in r: raise RuntimeError(r['exceptionDetails'])
        return r.get('result',{}).get('value')
    def shot(self,name):
        data=self.call('Page.captureScreenshot',{'format':'png','captureBeyondViewport':False})['data']
        path=ROOT/'captures'/name
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(base64.b64decode(data))
        return str(path)

if __name__=='__main__':
    c=CDP(sys.argv[1])
    if sys.argv[2]=='js': print(json.dumps(c.js(sys.argv[3]),indent=2))
    if sys.argv[2]=='shot': print(c.shot(sys.argv[3]))
