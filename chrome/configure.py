"""Run once on your Mac, then reload the extension in Chrome."""
from pathlib import Path
import re,json
p=Path(__file__).resolve().parent/'extension/manifest.json'
client=input('Paste your Google Chrome Extension OAuth client ID: ').strip()
if not re.fullmatch(r'[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com',client):
    raise SystemExit('Expected the public client ID ending in .apps.googleusercontent.com.')
manifest=json.loads(p.read_text())
manifest['oauth2']['client_id']=client
p.write_text(json.dumps(manifest,indent=2)+'\n')
print('Configured. Load or reload the extension folder at chrome://extensions.')
