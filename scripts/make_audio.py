"""Build public/audio from the course with Piper voices.
Usage: python make_audio.py MODELS_DIR [shard n_shards]
MODELS_DIR holds the unpacked sherpa-onnx vits-piper-* folders. Needs: onnxruntime numpy phonemizer-fork espeakng-loader, ffmpeg."""
import json,re,sys,os,glob,subprocess,unicodedata,numpy as np,onnxruntime as ort,espeakng_loader
from phonemizer.backend.espeak.wrapper import EspeakWrapper as W
W.set_library(espeakng_loader.get_library_path()); W.set_data_path(espeakng_loader.get_data_path())
from phonemizer.backend import EspeakBackend
import logging; logging.disable(logging.WARNING)
M=sys.argv[1]; sh,ns=(int(sys.argv[2]),int(sys.argv[3])) if len(sys.argv)>3 else (0,1)
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')
# index 0 is a woman, index 1 a man. Later voices are used only for ear training.
VOICES={'es':[('es_ES-sharvard-medium',1),('es_ES-davefx-medium',0),('es_MX-ald-medium',0),('es_ES-sharvard-medium',0),('es_AR-daniela-high',0)],
'fr':[('fr_FR-siwis-medium',0),('fr_FR-upmc-medium',1),('fr_FR-upmc-medium',0)],
'ru':[('ru_RU-irina-medium',0),('ru_RU-dmitri-medium',0),('ru_RU-denis-medium',0)]}
# espeak puts the stress on the wrong syllable of these. Keys are the marked spelling.
FIX={'ви́ктора':('vʲiktˈora','vʲˈiktʌra'),'ви́ктором':('vʲiktˈorʌm','vʲˈiktʌrʌm'),'виду́':('vʲˈidu','vʲidˈu'),'воды́':('vˈody','vʌdˈy'),'глаза́':('ɡɭˈɑza','ɡɭʌzˈɑ'),
'го́рода':('ɡʌrˈoda','ɡˈorʌda'),'дела́':('dʲˈeɭa','dʲɪɭˈɑ'),'дорого́й':('dʌrˈoɡʌj','dʌrʌɡˈoj'),'мо́ему':('mʌjˈemu','mˈojɪmu'),'моя́':('mˈoja','mʌjˈɑ'),
'но́мера':('nʌmʲˈera','nˈomʲɪra'),'окна́':('ˈokna','ʌknˈɑ'),'останови́те':('ʌstanˈovʲitʲi','ʌstʌnʌvʲˈitʲi'),'порту́':('pˈortu','pʌrtˈu'),'пото́м':('pˈotʌm','pʌtˈom'),
'реки́':('rʲˈekʲɪ','rʲɪkʲˈi'),'сестры́':('sʲˈestry','sʲɪstrˈy'),'сто́ит':('stʌˈit','stˈoit'),'уже́':('ˈuʒy','uʒˈɛ'),'часа́':('tʃʲˈɑsa','tʃʲɪsˈɑ')}
def key(t):  # must match src/audio.ts
    h=0x811c9dc5
    for b in t.encode('utf8'): h=((h^b)*0x01000193)&0xffffffff
    return f'{h:08x}'
class V:
    def __init__(s,name,sid):
        d=f'{M}/{name}'; c=json.load(open(glob.glob(d+'/*.onnx.json')[0])); o=ort.SessionOptions(); o.intra_op_num_threads=1
        s.s=ort.InferenceSession(glob.glob(d+'/*.onnx')[0],o); s.map=c['phoneme_id_map']; s.sid=sid; s.multi=c.get('num_speakers',1)>1; s.sr=c['audio']['sample_rate']
    def say(s,ph,length):
        ids=[1,0]
        for ch in unicodedata.normalize('NFD',ph):
            if ch in s.map: ids+=s.map[ch]+[0]
        ids.append(2); f={'input':np.array([ids],np.int64),'input_lengths':np.array([len(ids)],np.int64),'scales':np.array([.5,length,.6],np.float32)}
        if s.multi: f['sid']=np.array([s.sid],np.int64)
        a=s.s.run(None,f)[0].squeeze(); m=np.abs(a)>.012*np.abs(a).max(); i=np.flatnonzero(m)
        a=a[max(0,i[0]-int(.04*s.sr)):i[-1]+int(.12*s.sr)]; return a/np.abs(a).max()*.85
ESP={l:EspeakBackend(v,with_stress=True,preserve_punctuation=True,language_switch='remove-flags') for l,v in {'es':'es','fr':'fr-fr','ru':'ru'}.items()}
def phon(l,t):
    p=ESP[l].phonemize([t.replace('\u0301','')],strip=True)[0]
    if l=='ru':
        for w in re.findall(r'[а-яё\u0301]+',t.lower()):
            if w in FIX:
                if FIX[w][0] not in p: print('FIX MISS',w,p)
                p=p.replace(*FIX[w],1)
    return p
def jobs():
    U=json.load(open(R+'/src/data/course.json',encoding='utf8')); E=json.load(open(R+'/content/ears.json',encoding='utf8'))
    for l in VOICES:
        t={}
        for u in U:
            for x in u['items']+u['story']: t[x[l]]=1
            for d in u['drills'][l]: t[d['base']]=1; t[d['ans']]=1
            for m in u['mission']: t[m[l]['p']]=1; t[m[l]['a']]=1
        ear={w:1 for c in E[l] for p in c['pairs'] for w in p}
        for vi in range(len(VOICES[l])):
            for x in (list(t)+list(ear) if vi<2 else list(ear)): yield l,vi,x,x in ear
if __name__=='__main__':
    cache={}; n=0
    for i,(l,vi,t,ear) in enumerate(jobs()):
        if i%ns!=sh: continue
        out=f'{R}/public/audio/{l}/{key(t)}-{vi}.mp3'
        if os.path.exists(out): continue
        os.makedirs(os.path.dirname(out),exist_ok=True)
        if (l,vi) not in cache: cache={(l,vi):V(*VOICES[l][vi])}
        v=cache[l,vi]; p=phon(l,t)
        if p[-1] not in '.?!': p+='.'
        a=v.say(p,1.15 if ear else 1.08)
        subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(v.sr),'-ac','1','-i','-','-c:a','libmp3lame','-b:a','40k','-ar','22050',out],input=a.astype(np.float32).tobytes(),check=True); n+=1
    print('made',n)
