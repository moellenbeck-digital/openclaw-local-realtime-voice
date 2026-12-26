"""Create a source-only installer with an explicit allowlist."""
import gzip
import hashlib
from pathlib import Path
import tarfile

root = Path(__file__).resolve().parents[1]
files = """
.dockerignore .gitignore LICENSE THIRD_PARTY.md compose.yaml compose.ghcr.yaml
engine.py voice_worker.py setup.sh setup-plugin.sh
plugin/index.js plugin/worker.js plugin/openclaw.plugin.json plugin/package.json
licenses/espeak-ng.txt licenses/espeakng-loader.txt licenses/silero-vad.txt
licenses/whisper.cpp.txt licenses/whisper.txt
private/README.md private/Dockerfile private/create-config.mjs private/docker-entry.sh
private/cli.sh private/lab.py private/mac.sh private/docker.sh private/package.py
""".split()
archive = root / 'dist/openclaw-voice-lab.tar.gz'
archive.parent.mkdir(exist_ok=True)

def public_metadata(info):
    if not info.isfile():
        raise ValueError(info.name)
    info.uid = info.gid = info.mtime = 0
    info.uname = info.gname = ''
    info.mode = 0o755 if info.name.endswith('.sh') else 0o644
    return info

with gzip.GzipFile(archive, 'wb', mtime=0) as compressed, tarfile.open(
    fileobj=compressed, mode='w', format=tarfile.USTAR_FORMAT
) as tar:
    for name in files:
        tar.add(root/name, arcname='openclaw-voice-lab/'+name, filter=public_metadata)
digest = hashlib.sha256(archive.read_bytes()).hexdigest()
archive.with_suffix('.gz.sha256').write_text(f'{digest}  {archive.name}\n')
print(archive)
