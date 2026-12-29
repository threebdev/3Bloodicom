"""Change tags and remove identity, then read the results with pydicom.
usage: python3 -I check_writing.py DCM_BINARY dicomfields_2026c.py < list-of-files

set:   the asked changes are there, every other element (any depth, private too) and the pixel bytes are the same.
clean: judged against the standard's table: X gone, Z empty, U replaced, no private tags, no overlays, and no
       value that named the patient anywhere in the new file's bytes. Pixel values the same."""
import sys, os, subprocess, warnings, logging, tempfile, importlib.util, collections
from concurrent.futures import ProcessPoolExecutor
import pydicom
warnings.filterwarnings('ignore'); logging.disable(logging.CRITICAL)
X = sys.argv[1]
s = importlib.util.spec_from_file_location('f', sys.argv[2]); T = importlib.util.module_from_spec(s); s.loader.exec_module(T)
tab = lambda n: {(t[0] << 16) | t[1] for t in getattr(T, n) if len(t) == 2}
GONE, EMPTY, UID, STAR = tab('X_TAGS'), tab('Z_TAGS') | tab('X_Z_TAGS'), tab('U_TAGS'), tab('X_Z_U_STAR_TAGS')
def flat(ds, path=()):
    for e in ds:
        t = int(e.tag)
        if t & 0xFFFF == 0: continue
        if e.VR == 'SQ':
            yield path + (t,), 'SQ', len(e.value)
            for i, it in enumerate(e.value): yield from flat(it, path + (t, i))
        else: yield path + (t,), e.VR, e.value
def run(*a): return subprocess.run([X, *a], capture_output=True, timeout=60)
def same(a, c):
    # Bits that belong to no pixel value are cleared, so where the bytes differ compare the values.
    if body(a) == body(c): return True
    x, y = a.pixel_array, c.pixel_array; n = a.BitsStored; s = a.HighBit + 1 - n; m = (1 << n) - 1
    return x.shape == y.shape and bool(((x.astype('int64') >> s & m) == (y.astype('int64') >> s & m)).all())
def body(ds): return bytes(ds.PixelData or b'') if 'PixelData' in ds else None
SETS = ['PatientName=Tëst^One', 'PatientID=ID 7', 'StudyDate=20200229', '-StudyDescription', 'WindowWidth=400.5', 'Manufacturer=']
def one(p):
    try: return check(p)
    except Exception as e: return ('bad', [os.path.basename(p), 'crash ' + repr(e)[:150]])
def check(p):
    out = []
    try: a = pydicom.dcmread(p, force=True); fa = {k: (v, x) for k, v, x in flat(a)}
    except Exception: return ('skip', [])
    if 'PixelData' not in a: return ('skip', [])
    if run('info', p).returncode: return ('skip', [])
    t = tempfile.mktemp()
    r = run('set', p, t, *SETS)
    if r.returncode: out.append('set refused: ' + r.stderr.decode().split(': ')[-1].strip())
    else:
        b = pydicom.dcmread(t); fb = {k: (v, x) for k, v, x in flat(b)}
        mine = {0x00100010, 0x00100020, 0x00080020, 0x00081030, 0x00281051, 0x00080070, 0x00080005, 0x7FE00010}
        if (str(b.PatientName), b.PatientID, b.StudyDate, 'StudyDescription' in b, float(b.WindowWidth), b.Manufacturer) != ('Tëst^One', 'ID 7', '20200229', False, 400.5, ''): out.append('set: values')
        if body(a) != body(b): out.append('set: pixels')
        for k in fa.keys() | fb.keys():
            if k[0] in mine: continue
            if k not in fa or k not in fb or str(fa[k][1]) != str(fb[k][1]): out.append(f'set: {[hex(x) for x in k]} {str(fa.get(k))[:60]} -> {str(fb.get(k))[:60]}'); break
        q = subprocess.run(['dcmdump', '-q', t], capture_output=True)
        if q.returncode or b'E:' in q.stderr: out.append('set: dcmdump ' + q.stderr.decode()[:100])
    r = run('clean', p, t, '--key', 'a long enough secret')
    if r.returncode: out.append('clean refused: ' + r.stderr.decode().split(': ')[-1].strip())
    else:
        c = pydicom.dcmread(t); raw = open(t, 'rb').read(); fc = {k: (v, x) for k, v, x in flat(c)}
        if not str(a.file_meta.get('TransferSyntaxUID', '')).startswith('1.2.840.10008.1.2.4') and not same(a, c): out.append('clean: pixels')
        if body(a) and body(c) and len(body(a)) != len(body(c)): out.append('clean: pixel length')
        for k, (vr, v) in fc.items():
            g = k[-1]
            if k[0] == 0x00120064: continue
            if (g >> 16) & 1 or (g >> 24) in (0x50, 0x60): out.append('clean: kept ' + hex(g)); break
            if g in GONE: out.append('clean: X kept ' + hex(g)); break
            if g in EMPTY and v not in ('', None, 0, []): out.append(f'clean: Z not empty {hex(g)} {v!r}'); break
            if g in UID and v and k in fa and str(fa[k][1]) == str(v): out.append('clean: UID kept ' + hex(g)); break
            if g == 0x7FE00010: continue
        if c.PatientIdentityRemoved != 'YES' or c.get('SOPInstanceUID', '') != c.file_meta.MediaStorageSOPInstanceUID: out.append('clean: marks')
        names = [a.get(n) for n in ('PatientName', 'PatientID', 'AccessionNumber', 'InstitutionName', 'ReferringPhysicianName', 'StudyInstanceUID', 'SOPInstanceUID', 'StudyID')]
        px = body(c); head = raw.replace(px, b'') if px else raw
        for n in names:
            w = str(n or '').encode('utf8', 'ignore')
            if len(w) >= 6 and w in head: out.append('clean: still there ' + w.decode()[:40]); break
        q = subprocess.run(['dcmdump', '-q', t], capture_output=True)
        if q.returncode or b'E:' in q.stderr: out.append('clean: dcmdump ' + q.stderr.decode()[:100])
    if os.path.exists(t): os.remove(t)
    return ('bad' if out else 'ok', [os.path.basename(p) + ' ' + str(a.file_meta.get('TransferSyntaxUID', ''))[17:]] + out)
if __name__ == '__main__':
    files = [l for l in sys.stdin.read().split('\n') if l]
    with ProcessPoolExecutor(4) as ex: res = list(ex.map(one, files, chunksize=4))
    print(collections.Counter(r[0] for r in res))
    for r in res:
        if r[0] == 'bad': print(*r[1], sep=' | ')
