"""Generate self-contained per-release script hashes for online and offline pages."""
from pathlib import Path
import base64, hashlib, re, sys
def secure(html):
    html=re.sub('<meta http-equiv="Content-Security-Policy" content="[^"]*">','',html)
    scripts=re.findall(r'<script\b[^>]*>(.*?)</script>',html,re.I|re.S)
    assert scripts and all(s.strip() for s in scripts)
    allowed=' '.join("'sha256-"+base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()+"'" for s in scripts)
    policy="default-src 'none'; script-src "+allowed+"; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' data: blob:; worker-src 'self'; manifest-src 'self'; connect-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'"
    return re.sub(r'(<meta charset="utf-8"\s*/?>)',r'\1<meta http-equiv="Content-Security-Policy" content="'+policy+'">',html,count=1,flags=re.I)
if __name__=='__main__':
    for name in ['ACP_SITE_FINAL','RADAR_PREJOB_FINAL']:
        f=Path(__file__).resolve().parents[1]/'releases'/(name+'.html')
        page=f.read_text()
        result=secure(page)
        if 'http-equiv="Content-Security-Policy"' not in result:sys.exit('CSP placement failed')
        if '--write' in sys.argv:f.write_text(result)
        elif result!=page:sys.exit('Refresh script hashes using python3 scripts/policy.py --write')
        print('CSP OK',name)
