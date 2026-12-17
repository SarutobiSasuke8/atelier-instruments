import numpy as np
import io
import soundfile as sf
from atelier import engine,render,LANGS
k=engine()
names=sorted(k.get_voices())
assert len(names)==54
def check(name,lang,text):
    y,s=sf.read(io.BytesIO(render(k,dict(voice=name,lang=lang,text=text,speed=1))))
    assert s==24000 and len(y)>3000 and np.std(y)>.002, name
    print(name,lang,len(y),flush=True)
for name in names:
    check(name,'en-gb' if name[0]=='b' else 'en-us','Hello, Astra.')
for name,lang,text in [('ff_siwis','fr-fr','Bonjour Paris'),('ef_dora','es','Buenos días'),('im_nicola','it','Buongiorno'),('pf_dora','pt-br','Bom dia'),('hf_beta','hi','नमस्ते दुनिया')]:
    check(name,lang,text)
print('All profiles passed')
