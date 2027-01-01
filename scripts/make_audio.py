"""Build public/audio2 from the course, check every clip against its text, and keep the best take.
Usage: python make_audio.py MODELS_DIR [shard n_shards]
MODELS_DIR holds four unpacked sherpa-onnx releases: sherpa-onnx-supertonic-3-tts-int8-* (the voices) and three that check them,
sherpa-onnx-nemo-fast-conformer-ctc-be-de-en-es-fr-hr-it-pl-ru-uk-20k, sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8 and sherpa-onnx-whisper-small.
Needs: sherpa-onnx onnxruntime numpy librosa phonemizer-fork espeakng-loader, ffmpeg. Results go to scripts/audio-check.N.tsv: score, language, voice, text, what the checker heard."""
import json,re,sys,os,glob,subprocess,numpy as np
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'); M=sys.argv[1]; sh,ns=(int(sys.argv[2]),int(sys.argv[3])) if len(sys.argv)>3 else (0,1)

# Index 0 is a woman, index 1 a man. Later voices are used only for ear training.
VOICES={'es':[2,9,0,7,1],'fr':[4,5,1,9,2],'ru':[0,8,4,6,9]}
# Russian is written with stress marks, and the voice follows them. Ear-training words are shown without, so add them here.
MARK={'угол':'у́гол','уголь':'у́голь','прошу':'прошу́','прощу':'прощу́','пишу':'пишу́','пищу':'пищу́','чаша':'ча́ша','чаща':'ча́ща','мило':'ми́ло','мыло':'мы́ло'}
# Lines worded for a man go to the man's voice, as in reader() in src/audio.ts.
HIS={'es':re.compile(r'estoy .*(perdido|casado|ocupado|cansado|seguro)\b',re.I),'fr':re.compile(r'je (me )?suis .*(perdu|désolé|occupé|fatigué|allé|venu|parti|arrivé|sûr)\b',re.I),'ru':re.compile(r'\bя .*\w(л|лся|ёл|ден|сен|рен)\b',re.I)}
WOMAN=[int(x) for x in re.search(r'womanSpeaks = .*?\[([\d, ]+)\]',open(R+'/src/course.ts',encoding='utf8').read()).group(1).split(',')] if os.path.exists(R+'/src/course.ts') else []
GOOD,TAKES=.9,6
def key(t):  # must match src/audio.ts
    h=0x811c9dc5
    for b in t.encode('utf8'): h=((h^b)*0x01000193)&0xffffffff
    return f'{h:08x}'
def jobs():
    """language, voice index, text, and for ear training the word it must not be mistaken for"""
    U=json.load(open(R+'/src/data/course.json',encoding='utf8')); E=json.load(open(R+'/content/ears.json',encoding='utf8')); C=json.load(open(R+'/src/data/scenes.json',encoding='utf8')); SORRY=json.load(open(R+'/content/sorry.json',encoding='utf8'))
    for l in VOICES:
        t={}; one={}
        def solo(x,v):
            if x not in t: one.setdefault(x,v)
        for u in U:
            if u['id']>=13:  # only phrases have both voices here; must match solo() in src/course.ts
                v=0 if u['id'] in WOMAN else 1
                for x in u['items']:
                    if x['k']=='s': t[x[l]]=1; one.pop(x[l],None)
                for i,x in enumerate(u['items']):
                    if x['k']=='w': solo(x[l],i%2)
                for d in u['drills'][l]: solo(d['base'],0); solo(d['ans'],1)
                for m in u['mission']: solo(m[l]['p'],v); solo(m[l]['a'],1-v)
                for x in u['story']: solo(x[l],0)
                continue
            for x in u['items']+u['story']: t[x[l]]=1
            for d in u['drills'][l]: t[d['base']]=1; t[d['ans']]=1
            for m in u['mission']: t[m[l]['p']]=1; t[m[l]['a']]=1
        only={}  # scenario lines are heard in one voice each
        for c in C:
            me=int(c['woman'])
            for x in c['turns']:
                only.setdefault(x[l],set()).add(1-me)
                for a in x['a']:
                    only.setdefault(a[l][0],set()).add(me)
                    if 'r' in a: only.setdefault(a['r'][l],set()).add(1-me)
        for x in SORRY[l]: t[x]=1
        ear={}
        for c in E[l]:
            for a,b in c['pairs']: ear.setdefault(a,b); ear.setdefault(b,a)
        for vi in range(len(VOICES[l])):
            for x in ({**t,**ear} if vi<2 else ear): yield l,vi,x,ear.get(x)
            for x,v in one.items():
                if v==vi and x not in ear: yield l,vi,x,None
            for x,v in only.items():
                if x not in t and x not in one and vi<2 and (vi in v or (vi==1 and HIS[l].search(x.replace('\u0301','')))): yield l,vi,x,None
def load():
    import sherpa_onnx as so
    d=glob.glob(M+'/sherpa-onnx-supertonic-3-tts-*/')[0]; f=lambda n:d+n+'.int8.onnx'
    return so,so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(supertonic=so.OfflineTtsSupertonicModelConfig(duration_predictor=f('duration_predictor'),text_encoder=f('text_encoder'),vector_estimator=f('vector_estimator'),vocoder=f('vocoder'),tts_json=d+'tts.json',unicode_indexer=d+'unicode_indexer.bin',voice_style=d+'voice.bin'),num_threads=1)))
def say(l,t,sid,speed):
    g=so.GenerationConfig(); g.sid=sid; g.num_steps=8; g.speed=speed; g.extra={'lang':l}
    t=MARK.get(t,t); a=T.generate(t if t[-1] in '.?!' else t+'.',g); x=np.array(a.samples,np.float32); sr=a.sample_rate
    i=np.flatnonzero(np.abs(x)>.008*np.abs(x).max()); x=x[max(0,i[0]-int(.06*sr)):i[-1]+int(.15*sr)].copy(); n=int(.01*sr); x[:n]*=np.linspace(0,1,n); x[-n:]*=np.linspace(1,0,n)
    loud=np.abs(x)>.05*np.abs(x).max(); x*=min(.12/np.sqrt((x[loud]**2).mean()),.93/np.abs(x).max()); return x,sr
if __name__=='__main__':
    so,T=load(); import judge,librosa; done=0
    log=open(f'{R}/scripts/audio-check.{sh}.tsv','a',encoding='utf8')
    for i,(l,vi,t,rival) in enumerate(jobs()):
        out=f'{R}/public/audio2/{l}/{key(t)}-{vi}.mp3'
        if i%ns!=sh or os.path.exists(out): continue
        os.makedirs(os.path.dirname(out),exist_ok=True); best=None
        for k in range(TAKES):
            x,sr=say(l,t,VOICES[l][vi],[.92,.92,.85,.92,.8,1][k]); y=librosa.resample(x,orig_sr=sr,target_sr=16000)
            s,h=judge.agree(y,l,t,rival)
            if best is None or s>best[0]: best=(s,x,h,sr)
            if s>=GOOD: break
        subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(best[3]),'-ac','1','-i','-','-c:a','libmp3lame','-b:a','48k','-ar','24000',out],input=best[1].tobytes(),check=True)
        print(f'{best[0]:.2f}',l,vi,t,best[2],k+1,sep='\t',file=log,flush=True)
