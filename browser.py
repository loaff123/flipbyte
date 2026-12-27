"""Run the same interaction tests on a staged project subpath and the published site."""
import argparse
import base64
from PIL import Image
import subprocess
import io
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import sys
import tempfile
from threading import Thread
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from release import WEB, ROOT, get


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


def check(browser,url,w,h,out):
    errors=[]
    seen=set()

    def open_page():
        page=browser.new_page(viewport=dict(width=w,height=h),has_touch=w<=390)
        page.set_default_timeout(10000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text) if m.type in ('warning','error') else None)
        page.on('requestfailed',lambda r:errors.append(r.url) if r.failure!='net::ERR_ABORTED' else None)
        page.on('response',lambda r:seen.add(r.url) if r.ok or r.status==304 else errors.append(str(r.status)))
        return page,page.locator

    page,L=open_page()

    def click(id):
        L('#'+id).click()

    def check_layout():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert not page.evaluate("""[...document.querySelectorAll('button,select,input,textarea')].some(
        e=>e.offsetWidth>0 && !(e.textContent.trim() || e.labels?.length || e.getAttribute('aria-label')))""")
        assert not page.evaluate("""[...document.querySelectorAll('input,select,button')].some(
        e=>e.offsetWidth && e.getBoundingClientRect().right > innerWidth+0.5)""")

    def ready():
        expect(L('#studio')).to_be_visible(timeout=15000)
        expect(L('#save')).to_be_enabled()
        check_layout()

    def download(id):
        with page.expect_download() as d:
            click(id)
        return d.value.path().read_bytes()

    def load(name,blob,kind='image/png'):
        L('#file').set_input_files(dict(name=name,mimeType=kind,buffer=blob))
        click('load')

    def sheet(alpha=False,many=False):
        im=Image.new('RGBA',(64,32),(255,80,110,255))
        for y in range(32):
            for x in range(64):
                if many:
                    im.putpixel((x,y),(x,y,0,255))
                elif x%16 < x//16+1:
                    im.putpixel((x,y),(12,17,38,0 if alpha else 255))
        b=io.BytesIO()
        im.save(b,format='PNG')
        return b.getvalue()

    def check_gif(raw,p):
        with Image.open(io.BytesIO(raw)) as im:
            assert im.info['loop']==0 and im.n_frames==len(p['frames'])
            assert im.size==(p['w'],p['h'])
            palette=[bytes.fromhex(c[1:])+bytes([255]) for c in p['colors']]
            for i,frame in enumerate(p['frames']):
                im.seek(i)
                assert im.info['duration']==p['delays'][i]*10
                assert im.convert('RGBA').tobytes()==b''.join(map(palette.__getitem__,frame))

        # Also exercise the browser's native GIF decoder, separate from the app preview.
        if w==1366:
            encode=lambda b:base64.b64encode(b).decode()
            page.evaluate("""async ({gif,indices,delays,pal,width,height})=>{
              const unpack=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
              const decoder=new ImageDecoder({type:'image/gif',data:unpack(gif)})
              await decoder.completed
              await decoder.tracks.ready
              if(decoder.tracks.selectedTrack.frameCount!==delays.length)throw Error('count')
              const expected=unpack(indices),colors=pal.map(c=>parseInt(c.slice(1),16))
              const canvas=document.createElement('canvas')
              canvas.width=width;canvas.height=height
              const ctx=canvas.getContext('2d',{willReadFrequently:true})
              for(let i=0;i<delays.length;i++){
                const {image}=await decoder.decode({frameIndex:i})
                if(image.duration!==delays[i]*10000)throw Error('duration')
                ctx.drawImage(image,0,0)
                image.close()
                const data=ctx.getImageData(0,0,width,height).data
                for(let k=0;k<width*height;k++){
                  const c=colors[expected[width*height*i+k]]
                  if((data[4*k]<<16|data[4*k+1]<<8|data[4*k+2])!==c||data[4*k+3]!==255)
                    throw Error('pixel mismatch at frame '+i)
                }
                ctx.clearRect(0,0,width,height)
              }
              decoder.close()
            }""",dict(gif=encode(raw),indices=encode(b''.join(map(bytes,p['frames']))),
                       delays=p['delays'],pal=p['colors'],width=p['w'],height=p['h']))

    def clean():
        assert not errors,errors
        assert all(u.startswith(url) for u in seen)
        assert {url+x for x in ('style.css','scenes.mjs','app.mjs','gif.mjs')}<=seen
        page.close()

    page.goto(url,wait_until='networkidle')
    for lang,title in [('en','Pixel GIF studio'),('zh','像素动画工作台')]:
        ready()
        assert L('html').get_attribute('lang').startswith(lang)
        expect(L('h1')).to_have_text(title)
        expect(L('#bytes')).to_have_text('9,403 B')
        page.evaluate('window.scrollTo(0,0)')
        page.screenshot(path=out/f'{lang}-{w}.png',full_page=True)
        L('#lang').press('Enter')
    project=download('project')
    assert project==subprocess.check_output(['node',str(ROOT/'cli.mjs'),'sample','bay'])
    assert json.loads(download('audit'))==json.loads(get('evidence/bay.json'))
    gif=download('save')
    assert len(gif)==9403
    check_gif(gif,json.loads(project))
    L('#frame').press('ArrowRight')
    expect(L('#counter')).to_have_text('02 / 25')
    click('delta')
    assert L('#canvas').evaluate("e=>e.getContext('2d').getImageData(0,0,1,1).data[3]")==0
    click('base')
    assert L('#canvas').evaluate("e=>e.getContext('2d').getImageData(0,0,1,1).data[3]")==255
    click('composite')
    L('#play').press('Enter')
    expect(L('#counter')).not_to_have_text('02 / 25')
    click('play')
    click('zero')
    ready()
    expect(L('#bytes')).to_have_text('9,979 B')
    zero_gif=download('save')
    check_gif(zero_gif,json.loads(project))
    zero_project=download('project')
    assert json.loads(zero_project)['cap']==0
    L('#cap').press('ArrowRight')
    expect(L('#area')).to_have_text('884 px')
    click('best')
    expect(L('#bytes')).to_have_text('9,403 B')
    for name,expected in [('radar','6,101 B'),('sparks','3,221 B')]:
        L('#scene').select_option(name)
        ready()
        expect(L('#bytes')).to_have_text(expected)
        check_gif(download('save'),json.loads(download('project')))
    L('#delay').fill('31')
    click('apply')
    ready()
    L('#scene').select_option('bay')
    ready()
    L('#scene').select_option('sparks')
    ready()
    assert L('#delay').input_value()=='31'
    clean()
    page,L=open_page()
    page.goto(url,wait_until='networkidle')
    ready()
    click('open')
    check_layout()
    load('alpha.png',sheet(alpha=True))
    expect(L('#problem')).to_contain_text('Flatten')
    load('many.png',sheet(many=True))
    expect(L('#problem')).to_contain_text('255')
    L('#cols').fill('3')
    load('grid.png',sheet())
    expect(L('#problem')).to_contain_text('grid')
    L('#cols').fill('4')
    load('ok.png',sheet())
    ready()
    expect(L('#counter')).to_have_text('01 / 4')
    click('next')
    L('#delay').fill('17')
    click('apply')
    ready()
    p=json.loads(download('project'))
    assert p['delays']==[10,17,10,10]
    assert p['colors']==['#0c1126','#ff506e'] and p['w']==16 and p['h']==32
    assert p['frames']==[([0]*(i+1)+[1]*(15-i))*32 for i in range(4)]
    check_gif(download('save'),p)
    L('#delay').fill('8')
    click('all')
    ready()
    p['delays']=[8]*4
    check_gif(download('save'),p)
    click('open')
    load('bad.json',b'{}','application/json')
    expect(L('#problem')).to_contain_text('Invalid')
    page.keyboard.press('Escape')
    expect(L('dialog')).to_be_hidden()
    click('open')
    load('saved.json',project,'application/json')
    ready()
    assert download('save')==gif
    click('open')
    load('no-restore.json',zero_project,'application/json')
    ready()
    assert download('save')==zero_gif
    page.reload(wait_until='networkidle')
    ready()
    assert L('#scene').input_value()=='bay'
    clean()
    print('PASS',w,h,'languages, keyboard, layout, timeline, limits, play, PNG, errors, delay, GIF, JSON, reload',flush=True)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('output',type=Path)
    ap.add_argument('--live',action='store_true')
    args=ap.parse_args()
    args.output.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
        if args.live:
            url='https://loaff123.github.io/flipbyte/'
        else:
            stage=Path(temp)/'flipbyte'
            stage.mkdir()
            for f in WEB:
                shutil.copyfile(ROOT/f,stage/f)
            srv=ThreadingHTTPServer(('127.0.0.1',0),lambda *a:Quiet(*a,directory=temp))
            Thread(target=srv.serve_forever,daemon=True).start()
            url=f'http://127.0.0.1:{srv.server_port}/flipbyte/'
        for f in WEB:
            if f!='.nojekyll':
                with urlopen(url+('' if f=='index.html' else f),timeout=25) as r:
                    assert r.read()==get(f),f
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        print(url,browser.version,flush=True)
        for w,h in [(1366,900),(390,844),(320,720),(768,1024)]:
            check(browser,url,w,h,args.output)
        browser.close()
        if not args.live:
            srv.shutdown()
            srv.server_close()


if __name__=='__main__':
    main()
