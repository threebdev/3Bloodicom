"""Every stored value against pydicom (libjpeg, openjpeg, GDCM behind it).
usage: python3 -I compare_pydicom.py DCM_BINARY RESULT.json < list-of-files      one line per file"""
import sys, os, subprocess, warnings, json, logging, tempfile
from concurrent.futures import ProcessPoolExecutor
import numpy as np, pydicom
from pydicom.pixels import pixel_array
warnings.filterwarnings('ignore'); logging.disable(logging.CRITICAL)
X = sys.argv[1]
def one(path):
    r = {'file': path}
    try:
        ds = pydicom.dcmread(path, force=True); n = int(ds.get('NumberOfFrames', 1) or 1); k = n - 1
        r.update(ts=str(ds.file_meta.get('TransferSyntaxUID', '')), mod=str(ds.get('Modality', '')), ph=str(ds.get('PhotometricInterpretation', '')),
                 size=f"{ds.get('Columns')}x{ds.get('Rows')} {ds.get('BitsStored')}/{ds.get('BitsAllocated')} s{ds.get('PixelRepresentation')} f{n}")
        if not r['ts']: ds.file_meta.TransferSyntaxUID = pydicom.uid.ImplicitVRLittleEndian if ds.original_encoding[0] else pydicom.uid.ExplicitVRLittleEndian
    except Exception as e: return {**r, 'ref': 'unreadable ' + type(e).__name__}
    if 'PixelData' not in ds: return {**r, 'ref': 'no pixels'}
    t = tempfile.mktemp()
    p = subprocess.run([X, 'raw', path, t, '--frame', str(k)], capture_output=True, timeout=60)
    ours = None
    if p.returncode == 0: ours = np.fromfile(t, '<u2'); os.remove(t)
    else: r['ours'] = p.stderr.decode().strip().split(': ')[-1][:100]
    try:
        pal = r['ph'] == 'PALETTE COLOR'
        ref = pixel_array(ds, index=k) if not pal else pixel_array(ds, index=k, raw=True)
        if pal:
            from pydicom.pixels.processing import apply_color_lut
            ref = apply_color_lut(ref, ds)
            if ref.dtype == np.uint16: ref = ref >> 8 if ref.max() > 255 else ref
            ref = ref[..., :3]
    except Exception as e: r['ref'] = (type(e).__name__ + ': ' + str(e))[:120]; ref = None
    if ours is None or ref is None: return r
    if ref.size != ours.size: return {**r, 'res': f'size {ref.shape} {ours.size}'}
    a = ref.reshape(-1).astype(np.int64); b = ours.astype(np.int64)
    if ds.PixelRepresentation == 1 and ds.SamplesPerPixel == 1 and not pal: b = np.where(b >= 32768, b - 65536, b)
    m = (1 << int(ds.BitsStored)) - 1
    d = np.abs(a - b); r['bad'] = int((d > 0).sum()); r['max'] = int(d.max()); r['n'] = int(a.size)
    if r['bad'] and not pal: r['bad_masked'] = int((((a ^ b) & m) != 0).sum())
    return r
if __name__ == '__main__':
    files = [l for l in sys.stdin.read().split('\n') if l]
    with ProcessPoolExecutor(4) as ex: res = list(ex.map(one, files, chunksize=4))
    json.dump(res, open(sys.argv[2], 'w'), indent=0)
    ok = [r for r in res if r.get('bad') == 0 or r.get('bad_masked') == 0]
    print(len(res), 'files; exact', len(ok), 'values', sum(r['n'] for r in ok))
    for r in res:
        if r not in ok: print({k: v for k, v in r.items() if k != 'n'})
