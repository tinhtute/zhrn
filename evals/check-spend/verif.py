import os,glob,json,collections,re
from datetime import datetime
base=os.path.expanduser('~/.claude/projects')
dirs=[d for d in os.environ.get('CLAUDE_PROJECT_DIRS','').split(',') if d]  # transcript dir names under ~/.claude/projects
def ts(r):
    t=r.get('timestamp'); return datetime.fromisoformat(t.replace('Z','+00:00')).timestamp() if t else None
def cat(d):
    d=d.lower()
    for k,p in [('check',r'review|judge|verif|audit|grade|re-?check|panel|critic'),('research',r'scout|research|find|read|explore|survey|map|inventor|locate|search|prior|compare|investig'),('work',r'implement|fix|add|write|edit|update|wire|port|refactor|rename|build|create|migrat|remove|delete|sync|apply')]:
        if re.search(p,d): return k
    return 'other'
other=collections.Counter(); othert=collections.Counter()
V=[]; vt=collections.Counter(); vtn=collections.Counter()
for d in dirs:
  for mf in glob.glob(os.path.join(base,d,'*/subagents/*.meta.json')):
    try: meta=json.load(open(mf))
    except: continue
    jf=mf[:-10]+'.jsonl'
    if not os.path.exists(jf): continue
    rows=[]
    for l in open(jf,errors='ignore'):
        try: rows.append(json.loads(l))
        except: pass
    act=0; prev=None
    for r in rows:
        t=ts(r)
        if t and prev and 0<t-prev<600: act+=t-prev
        if t: prev=t
    desc=meta.get('description',''); at=meta.get('agentType','?')
    c=cat(desc+' '+at) if True else None
    if cat(desc)=='other':
        other[at+' :: '+desc[:60]]+=1; othert[at]+=act
    if cat(desc+' '+at)=='check':
        turns=sum(1 for r in rows if r.get('type')=='assistant')
        V.append((act,turns,at,desc))
        pend={}
        for r in rows:
            m=r.get('message') or {}; c=m.get('content')
            if not isinstance(c,list): continue
            for b in c:
                if not isinstance(b,dict): continue
                if b.get('type')=='tool_use':
                    n=b.get('name'); cmd=json.dumps(b.get('input') or {})
                    if n=='Bash':
                        n='Bash: tests/ci' if re.search(r'bun test|scripts/ci/|tsc|bun run',cmd) else ('Bash: git diff/show/log' if re.search(r'\bgit ',cmd) else 'Bash: other')
                    pend[b['id']]=(ts(r),n)
                elif b.get('type')=='tool_result' and b.get('tool_use_id') in pend:
                    t0,n=pend.pop(b['tool_use_id']); t=ts(r)
                    if t and t0 and t>t0: vt[n]+=min(t-t0,600); vtn[n]+=1
T=sum(othert.values()); print(f'OTHER/unlabelled sub-agents: {T/3600:.1f}h by agent type')
for k,v in othert.most_common(8): print(f'  {100*v/T:5.1f}% {k}')
print('  sample descriptions:'); [print('   ',k) for k,_ in other.most_common(400)[::25]]
A=sum(v[0] for v in V); print(f'\nCHECK sub-agents: n={len(V)}, {A/3600:.1f}h, median {sorted(v[0] for v in V)[len(V)//2]/60:.0f} min, median turns {sorted(v[1] for v in V)[len(V)//2]}')
rounds=collections.Counter(re.sub(r'\d+$','',d.lower().split(' ')[0]) for _,_,_,d in V)
print('  re-review markers:',sum(1 for _,_,_,d in V if re.search(r're-?(verif|review|check|judge)|round|second|again|\b(v|verifier)[2-9]',d.lower())))
TT=sum(vt.values()); print(f'  tool time inside check agents {TT/3600:.1f}h of {A/3600:.1f}h:')
for k,v in vt.most_common(8): print(f'   {100*v/TT:5.1f}% n={vtn[k]} avg={v/vtn[k]:.0f}s {k}')
