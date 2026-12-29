import os,glob,json,collections,re
from datetime import datetime
base=os.path.expanduser('~/.claude/projects')
dirs=[d for d in os.environ.get('CLAUDE_PROJECT_DIRS','').split(',') if d]  # transcript dir names under ~/.claude/projects
IDLE=600
IGN={'compact','clear','rename','model','context','cost','resume','exit','config','effort','fast'}
main=collections.defaultdict(lambda:[0,0,0.0]) # out,ctx,wall
sub=collections.defaultdict(lambda:[0,0,0.0])
tools=collections.Counter(); toolc=collections.Counter()
def ts(e):
    t=e.get('timestamp'); return datetime.fromisoformat(t.replace('Z','+00:00')).timestamp() if t else None
def cls(name,inp):
    if name!='Bash': return name
    c=(inp or {}).get('command','')
    for k,p in [('gh pr checks/watch',r'gh (pr checks|run watch)'),('bun test / test-zstack-cli-ts',r'bun test|test-zstack-cli-ts'),('scripts/ci other',r'scripts/ci/'),('git',r'^\s*(cd [^&]*&& )?git '),('gh',r'\bgh '),('zstack-cli plan',r'zstack-cli(-dev)? plan')]:
        if re.search(p,c): return 'Bash: '+k
    return 'Bash: other'
def walk(f,store,skill,spawn=None):
    prev=None; pending={}
    if callable(skill): skill=skill(f)
    for l in open(f,errors='ignore'):
        try:e=json.loads(l)
        except:continue
        t=ts(e); m=e.get('message') or {}; c=m.get('content')
        txt=c if isinstance(c,str) else ''.join(b.get('text','') for b in c if isinstance(b,dict)) if isinstance(c,list) else ''
        mm=re.search(r'<command-name>/?([^<]+)</command-name>',txt) if e.get('type')=='user' else None
        if spawn is not None and mm and mm.group(1).strip() not in IGN: skill=mm.group(1).strip()
        if isinstance(c,list):
            for b in c:
                if not isinstance(b,dict): continue
                if b.get('type')=='tool_use':
                    if b.get('name')=='Skill' and spawn is not None: skill=(b.get('input') or {}).get('skill','?')
                    if spawn is not None: spawn[b.get('id')]=skill
                    pending[b.get('id')]=(t,cls(b.get('name'),b.get('input')))
                if b.get('type')=='tool_result' and b.get('tool_use_id') in pending and store is main:
                    t0,k=pending.pop(b['tool_use_id'])
                    if t and t0 and t>t0: tools[k]+=min(t-t0,1800); toolc[k]+=1
        if t and prev and 0<t-prev<IDLE: store[skill][2]+=t-prev
        if t: prev=t
        if spawn is not None and t: spawn.setdefault('_tl',[]).append((t,skill))
        if e.get('type')=='assistant':
            u=m.get('usage') or {}
            store[skill][0]+=u.get('output_tokens',0)
            store[skill][1]+=u.get('input_tokens',0)+u.get('cache_read_input_tokens',0)+u.get('cache_creation_input_tokens',0)
import bisect
def cat(d):
    d=d.lower()
    for k,p in [('check: review/judge/verify',r'review|judge|verif|audit|grade|re-?check|panel|critic'),('research: scout/read/find',r'scout|research|find|read|explore|survey|map|inventor|locate|search|prior|compare|investig'),('work: implement/fix/write',r'implement|fix|add|write|edit|update|wire|port|refactor|rename|build|create|migrat|remove|delete|sync|apply')]:
        if re.search(p,d): return k
    return 'other'
def at_skill(tl,f):
    t0=None
    for l in open(f,errors='ignore'):
        try: t0=ts(json.loads(l))
        except: pass
        if t0: break
    if not tl or not t0: return '(none)'
    i=bisect.bisect_right([x[0] for x in tl],t0)-1
    return tl[max(i,0)][1]
n=0
for d in dirs:
    for f in glob.glob(os.path.join(base,d,'*.jsonl')):
        n+=1; spawn={}; walk(f,main,'(none)',spawn)
        for mf in glob.glob(f[:-6]+'/subagents/*.json'):
            try: meta=json.load(open(mf))
            except: continue
            jf=re.sub(r'\.meta\.json$','.jsonl',mf)
            if os.path.exists(jf):
                walk(jf,sub,(lambda tl,at:(lambda f:at_skill(tl,f)+' → '+at))(spawn.get('_tl',[]),meta.get('agentType','?')+' | '+cat(meta.get('description',''))))
def show(title,store,keyf=lambda k:k):
    g=collections.defaultdict(lambda:[0,0,0.0])
    for k,v in store.items():
        for i in range(3): g[keyf(k)][i]+=v[i]
    T=[sum(v[i] for v in g.values()) for i in range(3)]
    print(f'== {title}: wall {T[2]/3600:.1f}h, ctx {T[1]/1e6:.0f}M tok, out {T[0]/1e6:.1f}M tok')
    for k,v in sorted(g.items(),key=lambda kv:-kv[1][1])[:16]:
        print(f'{k:34s} time {100*v[2]/T[2]:5.1f}%  ctx {100*v[1]/T[1]:5.1f}%  out {100*v[0]/T[0]:5.1f}%')
print('sessions',n)
show('MAIN thread by skill',main)
show('SUBAGENTS by spawning skill',sub,lambda k:k.rsplit(' → ',1)[0])
show('SUBAGENTS by agent type',sub,lambda k:k.rsplit(' → ',1)[1].split(' | ')[0])
show('SUBAGENTS by task kind',sub,lambda k:k.rsplit(' | ',1)[1])
allc=collections.defaultdict(lambda:[0,0,0.0])
for st in(main,sub):
    for k,v in st.items():
        kk=k.rsplit(' → ',1)[0]
        for i in range(3): allc[kk][i]+=v[i]
show('MAIN+SUB combined by skill',allc)
TT=sum(tools.values()); print(f'== main-thread tool wait {TT/3600:.1f}h')
for k,v in tools.most_common(12): print(f'{k:34s} {100*v/TT:5.1f}%  n={toolc[k]}  avg={v/toolc[k]:.0f}s')
