"""Scores how well a clip says its text, with a speech recogniser held to one language.
0 means the recogniser wrote exactly the text. It is strict, and often wrong about short words and Russian, so agree()
asks two others. They are compared by sound, so "aller" written as "allez" counts as right."""
import numpy as np,glob,onnxruntime as ort,librosa,re,sys,unicodedata
D=glob.glob(sys.argv[1]+'/sherpa-onnx-nemo-fast-conformer-ctc-*/')[0]; o=ort.SessionOptions(); o.intra_op_num_threads=1; S=ort.InferenceSession(D+'model.onnx',o)
TOK=[l.rstrip('\n').rsplit(' ',1)[0] for l in open(D+'tokens.txt',encoding='utf8')]; BL=2560
OFF={'es':768,'fr':1792,'ru':1280}
MEL=librosa.filters.mel(sr=16000,n_fft=512,n_mels=80,norm='slaney',htk=False)
def logp(a,l):
    a=np.concatenate([np.zeros(4800,np.float32),a,np.zeros(4800,np.float32)]); a=a+1e-5*np.random.default_rng(0).standard_normal(len(a)).astype(np.float32)
    x=np.append(a[0],a[1:]-.97*a[:-1]); P=np.abs(librosa.stft(x,n_fft=512,hop_length=160,win_length=400,window='hann',center=True,pad_mode='constant'))**2
    m=np.log(MEL@P+2**-24); m=(m-m.mean(1,keepdims=True))/(m.std(1,keepdims=True,ddof=1)+1e-5)
    L=S.run(None,{'audio_signal':m[None].astype(np.float32),'length':np.array([m.shape[1]],np.int64)})[0][0]
    i=OFF[l]; ix=list(range(i,i+256))+[BL]; L=L[:,ix]; return L-np.logaddexp.reduce(L,1,keepdims=True)
def text(L,l):
    b=L.argmax(1); r=[];p=-1
    for k in b:
        if k!=p and k!=256: r.append(TOK[OFF[l]+k])
        p=k
    return ''.join(r).replace('▁',' ').strip()
def fit(L,l,s):
    """best path that says exactly s, minus the free best path"""
    T=[TOK[OFF[l]+k] for k in range(256)]; s='▁'+s.replace(' ','▁'); n=len(s); A=[]
    for k,t in enumerate(T):
        if t and not t.startswith('<'):
            j=s.find(t)
            while j>=0: A.append((j,j+len(t),k)); j=s.find(t,j+1)
    if not A: return -99
    st=np.array([a[0] for a in A]); en=np.array([a[1] for a in A]); k=np.array([a[2] for a in A]); N=-1e9
    pre=[[j for j in np.flatnonzero(en==st[i]) if k[j]!=k[i]] for i in range(len(A))]  # a token may follow a different one without a blank
    w=max(1,max(map(len,pre))); pre=np.array([x+[len(A)]*(w-len(x)) for x in pre])
    tok=np.full(len(A)+1,N); bl=np.full(n+1,N); bl[0]=0  # bl[i]: i characters said, last frame blank; tok's last slot is a dummy
    for f in range(len(L)):
        e=np.full(n+1,N); np.maximum.at(e,en,tok[:-1])
        inc=np.maximum(bl[st],tok[pre].max(1)); bl=np.maximum(bl,e)+L[f,256]; tok[:-1]=np.maximum(tok[:-1],inc)+L[f,k]
    tok=tok[:-1]
    return max(bl[n],tok[en==n].max() if (en==n).any() else N)-L.max(1).sum()
def nz(s): return ' '.join(re.findall(r'\w+',unicodedata.normalize('NFC',s.replace('\u0301','')).lower().replace('ё','е')))
def variants(t):
    t=t.replace('\u0301','').replace('’',"'"); t=re.sub(r'[¿¡«»":;…—–]','',t); t=re.sub(r'\s+([?!.,])',r'\1',t); t=re.sub(r'\s+',' ',t).strip(); b=re.sub(r'[.,?!]','',t); C=set()
    for x in (t,b,b+'.',t.replace('!','.'),t.replace(', ',' ')):
        for h in (x,x.replace('-',' ')):
            for y in (h,h[:1].upper()+h[1:],h[:1].lower()+h[1:]): C.add(y); C.add(y.replace('ё','е'))
    return C,max(1,len(b)**.5)
def score(a,l,t,rival=None):
    L=logp(a,l); h=text(L,l)
    if rival: return [max(fit(L,l,c) for c in variants(x)[0])/variants(x)[1] for x in (t,rival)],h
    if nz(h)==nz(t): return 0.,h
    C,n=variants(t); return max(fit(L,l,c) for c in C)/n,h

# Two more opinions: Parakeet (guesses the language) and Whisper (is told it).
import difflib,sherpa_onnx as so,espeakng_loader,logging
from phonemizer.backend.espeak.wrapper import EspeakWrapper as W
W.set_library(espeakng_loader.get_library_path()); W.set_data_path(espeakng_loader.get_data_path())
from phonemizer.backend import EspeakBackend
logging.disable(logging.WARNING)
ESP={l:EspeakBackend(v,with_stress=False,language_switch='remove-flags') for l,v in {'es':'es','fr':'fr-fr','ru':'ru'}.items()}; PH={}; REC={}
def sounds(t,l):
    t=re.sub(r"[^\w\s'-]",' ',t.replace('\u0301','')).strip().lower()
    if t and (t,l) not in PH: PH[t,l]=re.sub(r'\s','',ESP[l].phonemize([t],strip=True)[0])
    return PH[t,l] if t else ''
def like(t,h,l): a,b=sounds(t,l),sounds(h,l); return difflib.SequenceMatcher(None,a,b).ratio() if b else 0.
def hear(a,l,which):
    k='pk' if which=='pk' else l
    if k not in REC:
        if k=='pk': d=glob.glob(sys.argv[1]+'/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3*/')[0]; REC[k]=so.OfflineRecognizer.from_transducer(encoder=d+'encoder.int8.onnx',decoder=d+'decoder.int8.onnx',joiner=d+'joiner.int8.onnx',tokens=d+'tokens.txt',model_type='nemo_transducer',num_threads=1)
        else: d=sys.argv[1]+'/sherpa-onnx-whisper-small/small-'; REC[k]=so.OfflineRecognizer.from_whisper(encoder=d+'encoder.int8.onnx',decoder=d+'decoder.int8.onnx',tokens=d+'tokens.txt',language=l,num_threads=1)
    s=REC[k].create_stream()
    if k!='pk': s.set_option('max_tokens_per_second','25')
    s.accept_waveform(16000,np.concatenate([np.zeros(6400,np.float32),a,np.zeros(8000,np.float32)])); REC[k].decode_stream(s); return s.result.text.strip()
def agree(a,l,t,rival=None):
    """1 when any recogniser hears the text, otherwise how close the best two came. Ear-training words must also beat their twin."""
    edge=0
    if rival: f,_=score(a,l,t,rival); edge=f[0]-f[1]
    heard=[]; r=[]
    for w in ('pk','ctc','wh'):
        if w=='ctc': s,h=score(a,l,t); r.append(max(0,1+s/5) if s<-.35 else 1)
        else: h=hear(a,l,w); r.append(like(t,h,l))
        heard.append(h)
        if r[-1]>=.97 and not rival: return 1.,' | '.join(heard)
    v=sum(sorted(r)[-2:])/2
    return (min(1,v+.1) if edge>1 else v-.5 if edge<.3 else v) if rival else min(v,.96),' | '.join(heard)
