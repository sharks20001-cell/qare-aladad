"""Offline preflight for the later Access importer; does not import into Access."""
import hashlib, json, sys, zipfile
from pathlib import PurePosixPath

def verify(path):
    with zipfile.ZipFile(path) as z:
        names=z.namelist()
        assert len(names)==len(set(names)), "duplicate ZIP path"
        for n in names:
            p=PurePosixPath(n)
            assert not p.is_absolute() and '..' not in p.parts and '\\' not in n and ':' not in n, "unsafe ZIP path"
        m=json.loads(z.read('manifest.json'))
        x=json.loads(z.read('exchange.json'))
        assert x['package']['schemaVersion']==m['schemaVersion']==1
        for k,v in x['package'].items():
            assert m[k]==v, f"manifest mismatch {k}"
        ids={}
        for table,key,count in [('customers','customerKey','customerCount'),('events','eventId','eventCount'),('photos','photoId','photoCount')]:
            rows=x[table]
            assert len(rows)==m[count], f"count mismatch {table}"
            vals=[r[key] for r in rows]
            assert all(isinstance(v,str) and v for v in vals) and len(set(vals))==len(vals), f"duplicate or missing IDs {table}"
            ids[table]=set(vals)
        missing=0
        for p in x['photos']:
            if p['availability']=='missing':
                assert not p['path'] and not p['sha256']
                missing+=1
                continue
            if p['availability']=='archived':
                # Access MUST find the original archived bytes and match photoId/hash/size.
                assert not p['path'] and len(p['sha256'])==64 and p['byteSize']>0
                continue
            assert p['availability']=='present' and p['path'].startswith('photos/')
            with z.open(p['path']) as f:
                digest=hashlib.sha256(); size=0
                while chunk:=f.read(1024*1024):
                    digest.update(chunk); size+=len(chunk)
            assert size==p['byteSize'] and digest.hexdigest()==p['sha256'], f"photo failed {p['photoId']}"
        assert missing==m['missingPhotoCount']
        for e in x['events']:
            assert (e['branchCode'],e['readerCode'],e['cycleCode'])==(m['branchCode'],m['readerCode'],m['cycleCode'])
            assert e['deviceId']==m['deviceId'] or e.get('restored') is True
            # Cross-device restored events must EXACTLY match accepted events already in Access.
            assert isinstance(e['subscription'],str)
            for k in ('photoId','oldPhotoId','violationPhotoId'):
                assert not e[k] or e[k] in ids['photos'], f"missing reference {k}"
        assert 'access.xlsx' in names
        print(f"OK {path}: {m['eventCount']} events, {m['photoCount']} photos, {missing} missing (review)")
        return x

if __name__=='__main__':
    if len(sys.argv)<2: raise SystemExit("Usage: python verify_bundle.py <ZIP> [<ZIP> ...]")
    for f in sys.argv[1:]: verify(f)
