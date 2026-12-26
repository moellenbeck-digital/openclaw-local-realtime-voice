import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

process.umask(0o077);
const docker = process.argv[2] === 'docker';
if (!docker && process.argv[2] !== 'mac') throw new Error('Choose docker or mac');
const state = resolve(process.env.OPENCLAW_STATE_DIR);
const cfgPath = join(state, 'openclaw.json');
const plugin = 'local-realtime-voice';
const port = docker ? 18894 : 18884;
const model = 'qwen3:4b-instruct-2507-q4_K_M';
const root = docker ? '/opt/voice' : resolve(state, '../runtime');
const namesFile = docker ? '/roster/agents.json' : resolve(state, '../../roster/agents.json');
const agents = existsSync(namesFile) ? JSON.parse(readFileSync(namesFile,'utf8')) : {main:'Main',buchhaltung:'Buchhaltung'};
if (typeof agents.main !== 'string' || Object.keys(agents).length > 32) throw new Error('Invalid agent map');
if (existsSync(cfgPath)) {
  const existing = JSON.parse(readFileSync(cfgPath, 'utf8'));
  if (existing.gateway?.port !== port || existing.talk?.realtime?.provider !== plugin)
    throw new Error('Existing configuration is not the expected Voice Lab. Left unchanged.');
  console.log('Existing Voice Lab configuration retained.');
  process.exit(0);
}
mkdirSync(state, { recursive:true, mode:0o700 });
const entries = {};
for (const [id,label] of Object.entries(agents)) {
  if (!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(id) || typeof label !== 'string' || !label.trim() || label.length>80)
    throw new Error('Invalid agent ID or display name');
  const workspace = join(state,'workspaces',id);
  mkdirSync(workspace, {recursive:true, mode:0o700});
  entries[id] = {name:label,workspace,identity:{name:label}};
  const file=join(workspace,'AGENTS.md');
  if(!existsSync(file))writeFileSync(file,[
    '# Private Sprachprobe',
    'Du bist der Testagent „'+label+'“. Antworte auf Deutsch, freundlich und kurz in ein bis drei Sätzen.',
    'Dies ist eine isolierte Sprachprobe ohne Produktivzugriff. Du hast keinen Zugriff auf echte Konten oder Unterlagen.',
    'Erfinde keine Buchungen, Termine oder ausgeführten Aktionen. Frage bei unklarer Spracherkennung nach.',
  ].join('\n\n')+'\n',{flag:'wx'});
}
const config={
  gateway:{mode:'local',bind:docker?'lan':'loopback',port,
    auth:{mode:'token',token:randomBytes(32).toString('hex')},
    controlUi:{enabled:true,allowedOrigins:['http://127.0.0.1:'+port,'http://localhost:'+port]}},
  discovery:{mdns:{mode:'off'}},cron:{enabled:false},browser:{enabled:false},
  plugins:{allow:[plugin,'ollama'],load:{paths:[join(root,'plugin')]},entries:{
    [plugin]:{enabled:true},ollama:{enabled:true}
  }},
  agents:{ownership:'explicit',defaults:{model:'ollama/'+model,skipBootstrap:true,thinkingDefault:'off'},entries},
  tools:{profile:'minimal',deny:['*']},
  models:{mode:'replace',providers:{ollama:{
    baseUrl:docker?'http://ollama:11434':'http://127.0.0.1:11584',api:'ollama',apiKey:'ollama-local',
    models:[{id:model,name:'Qwen3 4B Instruct',reasoning:false,input:['text'],contextWindow:16384,maxTokens:1024}]
  }}},
  talk:{agentId:'main',speechLocale:'de-DE',interruptOnSpeech:true,
    realtime:{provider:plugin,transport:'gateway-relay',brain:'agent-consult',consultRouting:'provider-direct',
      providers:{[plugin]:{voice:'DE-F',style:'warm',silenceDurationMs:288}}},
    transcription:{provider:plugin}}
};
writeFileSync(cfgPath,JSON.stringify(config,null,2)+'\n',{flag:'wx',mode:0o600});
console.log('Voice Lab ready for '+Object.keys(entries).length+' private test agents.');
