import os,glob,json,collections,re,statistics as st
from datetime import datetime
base=os.path.expanduser('~/.claude/projects')
dirs=[d for d in os.environ.get('CLAUDE_PROJECT_DIRS','').split(',') if d]  # transcript dir names under ~/.claude/projects
CHK=r'review|judge|verif|audit|grade|re-?check|panel|critic|risk verdict|gate'
def ts(r):
    t=r.get('timestamp'); return datetime.fromisoformat(t.replace('Z','+00:00')).timestamp() if t else None
def text(m):
    c=m.get('content'); 
    if isinstance(c,str): return c
    return ''.join(b.get('text','') for b in c if isinstance(b,dict) and b.get('type')=='text') if isinstance(c,list) else ''
R=[]
for d in dirs:
  for mf in glob.glob(os.path.join(base,d,'*/subagents/*.meta.json')):
    meta=json.load(open(mf)); jf=mf[:-10]+'.jsonl'
    desc=(meta.get('description') or '')+' '+(meta.get('agentType') or '')
    if not os.path.exists(jf) or not re.search(CHK,desc.lower()): continue
    rows=[]
    for l in open(jf,errors='ignore'):
        try: rows.append(json.loads(l))
        except: pass
    brief=''; final=''; ctx=0; out=0; turns=0; first_ctx=None; reads=0; act=0; prev=None; model=collections.Counter(); maxctx=0
    for r in rows:
        t=ts(r)
        if t and prev and 0<t-prev<600: act+=t-prev
        if t: prev=t
        m=r.get('message') or {}
        if r.get('type')=='user' and not brief: brief=text(m)
        if r.get('type')=='assistant':
            u=m.get('usage') or {}; c=u.get('input_tokens',0)+u.get('cache_read_input_tokens',0)+u.get('cache_creation_input_tokens',0)
            if c: 
                ctx+=c; maxctx=max(maxctx,c); turns+=1
                if first_ctx is None: first_ctx=c
            out+=u.get('output_tokens',0)
            if m.get('model','').startswith('claude'): model[m['model']]+=1
            tx=text(m)
            if tx.strip(): final=tx
            for b in (m.get('content') or []):
                if isinstance(b,dict) and b.get('type')=='tool_use' and b.get('name') in('Read','Grep','Glob'): reads+=1
    f=final.lower()
    if re.search(r'\b(no findings|no issues|0 findings|findings: none|nothing (blocking|to fix)|clean)\b',f) and not re.search(r'\b(blocker|must fix|request_changes|changes requested)\b',f): v='clean/approve'
    elif re.search(r'request_changes|changes requested|reject|fail|blocker|must[- ]fix|finding|bug|defect|issue',f): v='findings'
    elif re.search(r'approve|pass|lgtm|verified|confirmed',f): v='clean/approve'
    else: v='unclear/empty'
    sess=os.path.basename(os.path.dirname(os.path.dirname(mf)))
    R.append(dict(sess=sess,v=v,act=act,ctx=ctx,out=out,turns=turns,first=first_ctx or 0,maxctx=maxctx,brief=len(brief),reads=reads,model=(model.most_common(1)[0][0] if model else '?'),desc=meta.get('description',''),t0=ts(rows[0]) if rows else 0))
json.dump(R,open('checks.json','w'))
N=len(R); print('check runs',N)
vc=collections.Counter(r['v'] for r in R)
for k,c in vc.most_common():
    sub=[r for r in R if r['v']==k]
    print(f'  {k:15s} {100*c/N:5.1f}%  time {sum(r["act"] for r in sub)/3600:4.1f}h  ctx {sum(r["ctx"] for r in sub)/1e6:4.0f}M')
print('per run median: turns',st.median(r['turns'] for r in R),' ctx/run %.1fM'%(st.median(r['ctx'] for r in R)/1e6),' first-turn ctx %.0fk'%(st.median(r['first'] for r in R)/1e3),' max ctx %.0fk'%(st.median(r['maxctx'] for r in R)/1e3),' brief chars',st.median(r['brief'] for r in R),' Read/Grep calls',st.median(r['reads'] for r in R))
print('models',collections.Counter(r['model'] for r in R).most_common(4))
ps=collections.Counter(r['sess'] for r in R); print('check runs per session: median',st.median(ps.values()),'max',max(ps.values()))
# parallel bursts: checks started within 2 min of each other in same session
bursts=collections.Counter()
for s in ps:
    ts_=sorted(r['t0'] for r in R if r['sess']==s and r['t0'])
    b=1
    for a,c in zip(ts_,ts_[1:]):
        if c-a<120: b+=1
        else: bursts[b]+=1; b=1
    bursts[b]+=1
print('burst sizes (checks launched together):',sorted(bursts.items())[:12])
