#!/usr/bin/env python3
"""Start a separate, on-demand Voice Lab on macOS, or open the Compose UI."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import plistlib
import socket
import subprocess as sp
import sys
import time
import urllib.request
import webbrowser

os.umask(0o077)
repo = Path(__file__).resolve().parents[1]
os.chdir(repo)
base = repo / '.local/lab'
mac = base / 'mac'
runtime = mac / 'runtime'
state = mac / 'state'
ollama = base / 'ollama'
model = 'qwen3:4b-instruct-2507-q4_K_M'
prefix = 'de.local.openclaw-voice-lab.' + hashlib.sha256(os.fsencode(repo)).hexdigest()[:10]
cli = str(repo / 'private/cli.sh')
ports = {'ollama':11584, 'gateway':18884}

def get(port, endpoint):
    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(
                f'http://127.0.0.1:{port}/{endpoint}', timeout=2) as r:
            return json.load(r)
    except (OSError, ValueError):
        return {}

def active(service):
    row = sp.run(['launchctl','list',prefix+'.'+service], capture_output=True, text=True)
    return row.returncode == 0 and '"PID"' in row.stdout

def stop(service):
    sp.run(['launchctl','remove',prefix+'.'+service], capture_output=True)
    for _ in range(150):
        if not active(service) and not get(ports[service], 'healthz' if service=='gateway' else 'api/tags'):
            return
        time.sleep(.2)
    raise SystemExit(f"{service} still running or port in use.")

def run(service, command, endpoint):
    port = ports[service]
    if not active(service):
        with socket.socket() as sock:
            sock.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1)
            sock.bind(('127.0.0.1',port))
        label = prefix+'.'+service
        sp.run(['launchctl','remove',label], capture_output=True)
        log = str(mac/(service+'.log'))
        plist = mac / (label+'.plist')
        plist.write_bytes(plistlib.dumps({
            'Label':label, 'RunAtLoad':True, 'ProcessType':'Interactive',
            'StandardOutPath':log, 'StandardErrorPath':log,
            'ProgramArguments':['/usr/bin/env','-i','PATH='+os.environ['PATH'], *command],
        }))
        sp.run(['launchctl','bootstrap',f'gui/{os.getuid()}',str(plist)],check=True)
    for _ in range(300):
        if active(service) and get(port, endpoint):
            return
        time.sleep(.5)
    raise SystemExit(f'{service} failed to start. See {mac}/{service}.log')

def setup():
    if active('gateway'):
        raise SystemExit('Stop Voice Lab before reinstalling.')
    for tool in ('node','openclaw','uv','git','ollama'):
        if not shutil.which(tool):
            raise SystemExit(f'Missing {tool}. See private/README.md')
    runtime.mkdir(parents=True,exist_ok=True)
    for file in ('setup.sh','setup-plugin.sh','engine.py','voice_worker.py'):
        shutil.copy2(repo/file, runtime/file)
    (runtime/'plugin').mkdir(exist_ok=True)
    for file in ('index.js','worker.js','package.json','openclaw.plugin.json'):
        shutil.copy2(repo/'plugin'/file, runtime/'plugin'/file)
    sp.run([str(runtime/'setup-plugin.sh'),'--stream-only'],check=True)
    sp.run(['node','private/create-config.mjs','mac'],env={'PATH':os.environ['PATH'],
            'OPENCLAW_STATE_DIR':str(state)},check=True)
    sp.run([cli,'config','validate'],check=True)
    (mac/'verified').unlink(missing_ok=True)

def start():
    if not (state/'openclaw.json').exists():
        setup()
    ollama.mkdir(parents=True,exist_ok=True)
    opts = ['HOME='+str(ollama),'OLLAMA_HOST=127.0.0.1:11584','OLLAMA_MODELS='+str(ollama/'models'),
            'OLLAMA_NO_CLOUD=1','OLLAMA_CONTEXT_LENGTH=16384',shutil.which('ollama')]
    run('ollama', opts+['serve'],'api/tags')
    if model.lower() not in [m['name'].lower() for m in get(11584,'api/tags').get('models',[])]:
        sp.run(['/usr/bin/env','-i','PATH='+os.environ['PATH'],*opts,'pull',model],check=True)
    run('gateway',[cli,'gateway','run'],'readyz')
    if not (mac/'verified').exists():
        verify()
        (mac/'verified').touch()
    print('Voice Lab running on 127.0.0.1:18884')

def command(docker):
    if not docker and not active('gateway'):
        raise SystemExit('Voice Lab not running.')
    return ['docker','compose','exec','-T','gateway','node','/app/openclaw.mjs'] if docker else [cli]

def verify(docker=False):
    def call(method, **params):
        out = sp.run(command(docker)+['gateway','call',method,'--params',json.dumps(params),'--json'],
                     capture_output=True,text=True,timeout=60)
        if out.returncode:
            raise SystemExit('Voice Lab check failed at '+method)
        return json.loads(out.stdout)
    agents = call('agents.list')['agents']
    if not agents:
        raise SystemExit('No agents configured.')
    sessions = {row['key'] for row in call('sessions.list',limit=200)['sessions']}
    for agent in agents:
        key = 'agent:'+agent['id']+':main'
        if key not in sessions:
            call('sessions.create',key=key,agentId=agent['id'])
        catalog = call('talk.catalog',sessionKey=key)
        for mode in ('transcription','realtime'):
            if not catalog[mode]['ready'] or catalog[mode]['activeProvider']!='local-realtime-voice':
                raise SystemExit(key+' failed '+mode)
        print(key, 'STT + Live OK',flush=True)

def dashboard(docker=False):
    port = 18894 if docker else 18884
    if not docker and not active('gateway'):
        raise SystemExit('Voice Lab not running.')
    if not get(port,'healthz'):
        raise SystemExit('Gateway not ready.')
    cmd = command(docker)
    out = sp.run(cmd+['dashboard','--json','--browser-only'],capture_output=True, text=True,check=True)
    url = json.loads(out.stdout)['browserUrl']
    if not url.startswith((f'http://127.0.0.1:{port}/', f'http://localhost:{port}/')):
        raise SystemExit('Unexpected dashboard origin')
    return url.replace('/#', '/chat?session=agent%3Abuchhaltung%3Amain#', 1)

if __name__ == '__main__':
    action = sys.argv[1] if len(sys.argv)>1 else 'open'
    if action=='setup':
        setup()
    elif action in ('open','start'):
        start()
        if action=='open':
            webbrowser.open(dashboard())
    elif action in ('verify','docker-verify'):
        verify(action=='docker-verify')
    elif action=='docker-open':
        webbrowser.open(dashboard(True))
    elif action=='stop':
        for s in ('gateway','ollama'):
            stop(s)
        print('Voice Lab stopped.')
    elif action=='status':
        for s in ports:
            print(s, 'running' if active(s) else 'stopped')
    else:
        sys.exit('Use setup, start, open, stop, status, verify, docker-verify or docker-open')
