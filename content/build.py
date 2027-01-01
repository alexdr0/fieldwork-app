"""Parse the course text files into src/data/course.json. Run: python3 content/build.py"""
import json,re,glob,os,sys
H=os.path.dirname(os.path.abspath(__file__)); L=['es','fr','ru']; units=[]; err=[]
for f in sorted(glob.glob(H+'/u*.txt')):
  for n,line in enumerate(open(f,encoding='utf8'),1):
    line=line.rstrip('\n')
    if not line: continue
    if line.startswith('# '):
      i,t,g=[x.strip() for x in line[2:].split('|')]
      u=dict(id=int(i),title=t,goal=g,notes={},items=[],drills={l:[] for l in L},mission=[],story=[]); units.append(u); continue
    k,*p=[x.strip() for x in line.split(' | ')]
    def need(c):
      if len(p)!=c or not all(p): err.append(f'{f}:{n} wants {c} got {len(p)}')
    if k[:2]=='N.': need(1); u['notes'][k[2:]]=p[0]
    elif k in('S','W'): need(4); u['items'].append(dict(id=f"{u['id']}{k.lower()}{sum(x['k']==k.lower() for x in u['items'])}",k=k.lower(),en=p[0],**dict(zip(L,p[1:]))))
    elif k[:2]=='D.': need(3); d=u['drills'][k[2:]]; d.append(dict(id=f"{u['id']}d{len(d)}",base=p[0],cue=p[1],ans=p[2]))
    elif k=='M': need(8); u['mission'].append(dict(id=f"{u['id']}m{len(u['mission'])}",en=p[0],intent=p[1],**{l:dict(p=p[2+2*i],a=p[3+2*i]) for i,l in enumerate(L)}))
    elif k=='T': need(4); u['story'].append(dict(id=f"{u['id']}t{len(u['story'])}",en=p[0],**dict(zip(L,p[1:]))))
    else: err.append(f'{f}:{n} bad key {k}')
V='аеиоуыэюя'; A='\u0301'
# one id per learner language in the English cue
for u in units:
  c=(sum(x['k']=='s' for x in u['items']),sum(x['k']=='w' for x in u['items']),*[len(u['drills'][l]) for l in L],len(u['mission']),len(u['story']))
  if c!=(12,20,8,8,8,5,6): err.append(f"unit {u['id']} counts {c}")
  for s in re.findall(r"[А-Яа-яЁё\u0301-]+",json.dumps(u,ensure_ascii=False)):
    for w in s.split('-'):
      nv=sum(ch.lower() in V for ch in w)
      if w.lower() not in('нибудь','было','обо','ее','анна') and nv+('ё' in w.lower())>1 and A not in w and 'ё' not in w.lower(): err.append(f"unit {u['id']} no stress: {w}")
      if w.count(A)>1: err.append('double stress '+w)
# Scenarios: partner lines (P) and one to three things you could say back (A). "a / b" are wordings that count; the first is the model answer.
scenes=[]
for f in sorted(glob.glob(H+'/scenes-*.txt')):
  for n,line in enumerate(open(f,encoding='utf8'),1):
    line=line.rstrip('\n')
    if not line: continue
    if line.startswith('# '):
      i,t,g,w=[x.strip() for x in line[2:].split('|')]; scenes.append(dict(id=int(i),title=t,setting=g,woman=w=='w',turns=[])); continue
    k,*p=[x.strip() for x in line.split(' | ')]
    if k=='P' and len(p)==4: scenes[-1]['turns'].append(dict(en=p[0],**dict(zip(L,p[1:])),a=[]))
    elif k=='A' and len(p) in (4,8): scenes[-1]['turns'][-1]['a'].append(dict(intent=p[0],**{l:[x.strip() for x in p[1+j].split(' / ')] for j,l in enumerate(L)},**({'r':dict(en=p[4],**dict(zip(L,p[5:])))} if len(p)==8 else {})))
    else: err.append(f'{f}:{n} bad line')
    for w in re.findall(r"[А-Яа-яЁё\u0301]+",line):
      if sum(c.lower() in V for c in w)>1 and A not in w and 'ё' not in w.lower() and w.lower() not in('нибудь','было','обо','ее','анна'): err.append(f'{f}:{n} no stress: {w}')
      if w.count(A)>1: err.append('double stress '+w)
for s in scenes:
  if not 4<=len(s['turns'])<=7 or any(not 1<=len(t['a'])<=3 for t in s['turns']): err.append(f"scene {s['id']} shape")
if err: print('\n'.join(dict.fromkeys(err))); sys.exit(1)
os.makedirs(H+'/../src/data',exist_ok=True)
json.dump(units,open(H+'/../src/data/course.json','w',encoding='utf8'),ensure_ascii=False,separators=(',',':'))
json.dump(scenes,open(H+'/../src/data/scenes.json','w',encoding='utf8'),ensure_ascii=False,separators=(',',':'))
print(len(scenes),'scenes',len(units),'units',sum(len(u['items']) for u in units),'items')
