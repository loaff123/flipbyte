"""Paired compression experiment. Needs Pillow, Node and ImageMagick 7 on PATH."""
import io
import json
from pathlib import Path
import os
import subprocess
import tempfile
import time
from PIL import Image, __version__

ROOT = Path(__file__).resolve().parent
SEED = 91485


def check(blob, clip):
    palette = bytes.fromhex(''.join(c[1:] for c in clip['colors'])).ljust(768,b'\0')
    with Image.open(io.BytesIO(blob)) as im:
        if im.info.get('loop') != 0:
            return 'loop'
        if im.size != (clip['w'], clip['h']):
            return 'size'
        if im.n_frames != len(clip['frames']):
            return 'count'
        for i, pixels in enumerate(clip['frames']):
            im.seek(i)
            if im.info.get('duration') != clip['delays'][i]*10:
                return 'delay'
            expected = Image.frombytes('P', im.size, bytes(pixels))
            expected.putpalette(palette)
            if im.convert('RGBA').tobytes() != expected.convert('RGBA').tobytes():
                return 'pixels'
    return 'ok'


def trial(arg):
    limit = 15 if arg in (48,49,50) else 5
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp)
        t = time.monotonic()
        row = json.loads(subprocess.check_output(['node','--max-old-space-size=256',
                          str(ROOT/'benchcase.mjs'),str(arg)],cwd=temp,timeout=limit))
        row['harnessMs'] = round((time.monotonic()-t)*1000,3)
        clip = json.loads((path/'input.json').read_text())
        row.update(case=arg,w=clip['w'],h=clip['h'],frames=len(clip['frames']),colors=len(clip['colors']))
        for name in ('selected','keep','full','crop','reserved'):
            raw = (path/(name+'.gif')).read_bytes()
            assert len(raw)==row['bytes' if name=='selected' else name]
            assert check(raw,clip)=='ok', (arg,name)
        assert row['bytes'] <= row['keep'] <= min(row['full'],row['crop'])
        assert row['bytes'] <= row['reserved']
        if arg in ('bay','sparks'):
            assert row['bytes'] < row['keep']
        raw=(path/'full.gif').read_bytes()
        rgb = bytes.fromhex(''.join(c[1:] for c in clip['colors']))
        (path/'map.ppm').write_bytes(f"P6\n{len(clip['colors'])} 1\n255\n".encode()+rgb)
        variants={}
        for name,opts in [('opt','-layers Optimize'),
                          ('trans','-layers OptimizeFrame -layers OptimizeTransparency'),
                          ('map','-layers OptimizeFrame -layers OptimizeTransparency +dither -remap map.ppm')]:
            t=time.monotonic()
            result=subprocess.run(['magick','gif:-','-coalesce',*opts.split(),'gif:-'],
                                  cwd=temp,input=raw,stdout=subprocess.PIPE,stderr=subprocess.PIPE,
                                  timeout=limit,check=True)
            elapsed=round((time.monotonic()-t)*1000,3)
            variants[name]=dict(ms=elapsed,bytes=len(result.stdout),decoded=check(result.stdout,clip))
        row['variants']=variants
        row['magick']=min((v['bytes'] for v in variants.values() if v['decoded']=='ok'),default=None)
        row['decoded']='ok' if row['magick'] else 'no valid result'
        return row


def summary(rows):
    valid=[r for r in rows if r['decoded']=='ok']
    return dict(count=len(rows), validMagick=len(valid),
                smaller=sum(r['bytes']<r['magick'] for r in valid),
                equal=sum(r['bytes']==r['magick'] for r in valid),
                larger=sum(r['bytes']>r['magick'] for r in valid),
                gainsOverReserved=sum(r['bytes']<r['reserved'] for r in rows),
                gainsOverKeep=sum(r['bytes']<r['keep'] for r in rows),
                totals={k:sum(r[k] for r in valid) for k in ('full','crop','keep','reserved','bytes','magick')})


if __name__=='__main__':
    assert __debug__
    os.environ['MAGICK_THREAD_LIMIT']='1'
    if hasattr(os,'sched_setaffinity'):
        os.sched_setaffinity(0,{min(os.sched_getaffinity(0))})
    holdout=[trial(i) for i in range(100,120)]
    rows=[trial(i) for i in range(48)]
    out=dict(seed=SEED,holdout=holdout,validation=summary(holdout), node=subprocess.check_output(['node','-v'],text=True).strip(),
             magick=subprocess.check_output(['magick','-version'],text=True).splitlines()[0],
             pillow=__version__, summary=summary(rows), rows=rows,
             examples=[trial(k) for k in ['bay','radar','sparks']],stress=[trial(i) for i in range(48,51)])
    print(json.dumps(out,indent=2))
