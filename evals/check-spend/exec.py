import os,glob,json,collections,re
from datetime import datetime
base=os.path.expanduser('~/.claude/projects')
dirs=[d for d in os.environ.get('CLAUDE_PROJECT_DIRS','').split(',') if d]  # transcript dir names under ~/.claude/projects
EXEC={'work','poteto','mono','git','check','handoff'}
IGN={'compact','clear','rename','model','context','cost','resume','exit','config','effort','fast'}
def ts(e):
    t=e.get('timestamp'); return datetime.fromisoformat(t.replace('Z','+00:00')).timestamp() if t else None
def bash_cls(c):
    for k,p in [('ship: CI wait (gh pr checks/watch)',r'gh (pr checks|run watch|run view)'),('ship: gh pr/merge',r'\bgh '),('tests: bun test / ci scripts',r'bun test|scripts/ci/|bun run|tsc'),('plan: zstack-cli plan',r'zstack-cli(-dev)? plan'),('git',r'\bgit '),]:
        if re.search(p,c): return k
    return 'bash other'
def tcls(name,inp):
    if name=='Bash': return bash_cls((inp or {}).get('command',''))
    if name in('Poll','TaskOutput','AgentOutput') : return 'wait: sub-agents (Poll)'
    if name=='AskUserQuestion': return 'wait: owner answer'
    if name in('Agent','Task'): return 'spawn agent'
    if name=='REPL':
        c=json.dumps(inp or {})
        if re.search(r'gh (pr checks|run watch)',c): return 'ship: CI wait (gh pr checks/watch)'
        if re.search(r'bun test|scripts/ci/',c): return 'tests: bun test / ci scripts'
        return 'REPL other'
    if name in('Read','Grep','Glob'): return 'read code'
    if name in('Edit','Write'): return 'edit'
    return 'tool other'
main=collections.Counter(); sub=collections.Counter(); subtok=collections.Counter()
def walk_main(f,tl):
    skill='(none)'; prev=None; pend={}; state='model: lead thinking/writing'
    for l in open(f,errors='ignore'):
        try:e=json.loads(l)
        except:continue
        t=ts(e); m=e.get('message') or {}; c=m.get('content'); ty=e.get('type')
        txt=c if isinstance(c,str) else ''.join(b.get('text','') for b in c if isinstance(b,dict)) if isinstance(c,list) else ''
        mm=re.search(r'<command-name>/?([^<]+)</command-name>',txt) if ty=='user' else None
        if mm and mm.group(1).strip() not in IGN: skill=mm.group(1).strip()
        # gap attributed to the state before this entry
        if t and prev and 0<t-prev<600 and skill in EXEC: main[state]+=t-prev
        if t: prev=t; tl.append((t,skill))
        if ty=='assistant' and isinstance(c,list):
            uses=[b for b in c if isinstance(b,dict) and b.get('type')=='tool_use']
            for b in uses:
                if b.get('name')=='Skill': skill=(b.get('input') or {}).get('skill','?')
                pend[b['id']]=tcls(b.get('name'),b.get('input'))
            if uses: state=pend[uses[-1]['id']]
            elif m.get('stop_reason')=='end_turn': state='wait: owner next message'
        elif ty=='user':
            if isinstance(c,list) and any(isinstance(b,dict) and b.get('type')=='tool_result' for b in c):
                for b in c:
                    if isinstance(b,dict): pend.pop(b.get('tool_use_id'),None)
                state='model: lead thinking/writing' if not pend else state
            else: state='model: lead thinking/writing'
import bisect
def kind(meta):
    a=(meta.get('agentType') or '').lower(); d=(meta.get('description') or '').lower()+' '+a
    if re.search(r'fix',d) and re.search(r'finding|review|verif|judge|comment',d): return 'fix round after review'
    if re.search(r'verif|review|judge|audit|grade|panel|critic|re-?check',d): return 'verify / judge'
    if re.search(r'scout|research|explore|find|read|survey|investig|locate',d): return 'scout / research'
    return 'implement (engineer/worker)'
n=0
for d in dirs:
    for f in glob.glob(os.path.join(base,d,'*.jsonl')):
        tl=[]; walk_main(f,tl); n+=1
        ts_=[x[0] for x in tl]
        for mf in glob.glob(f[:-6]+'/subagents/*.meta.json'):
            try: meta=json.load(open(mf))
            except: continue
            jf=mf[:-10]+'.jsonl'
            if not os.path.exists(jf): continue
            rows=[]
            for l in open(jf,errors='ignore'):
                try: rows.append(json.loads(l))
                except: pass
            tt=[ts(r) for r in rows if ts(r)]
            if not tt or not tl: continue
            sk=tl[max(bisect.bisect_right(ts_,tt[0])-1,0)][1]
            if sk not in EXEC: continue
            k=kind(meta); prev=None
            for r in rows:
                t=ts(r)
                if t and prev and 0<t-prev<600: sub[k]+=t-prev
                if t: prev=t
                if r.get('type')=='assistant':
                    u=(r.get('message') or {}).get('usage') or {}
                    subtok[k]+=u.get('input_tokens',0)+u.get('cache_read_input_tokens',0)+u.get('cache_creation_input_tokens',0)
T=sum(main.values()); print(f'MAIN thread during work/swarm/ship: {T/3600:.1f}h')
for k,v in main.most_common(): print(f'  {100*v/T:5.1f}%  {v/3600:5.1f}h  {k}')
T=sum(sub.values()); TT=sum(subtok.values()); print(f'SUB-AGENTS during work/swarm/ship: {T/3600:.1f}h, {TT/1e6:.0f}M ctx tok')
for k,v in sub.most_common(): print(f'  time {100*v/T:5.1f}%  {v/3600:5.1f}h  tok {100*subtok[k]/TT:5.1f}%  {k}')
