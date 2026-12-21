# The tip jar's oil (owner, 2026-12-21): Gemini's greyscale oil on green (_art/tip-jar-oil/)
# cut into images/support/oil-surface.webp (the surface strip, repeating sideways) and
# oil-inside.webp (a tile). js/support.js and _css/style/66-tip-jar.css tint them to the theme.
# Run: python3 -I _scripts/tip_jar_oil.py
from PIL import Image
import numpy as np
import os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D=ROOT+'/_art/tip-jar-oil/'
OUT=ROOT+'/images/support/'
# The surface: green keyed out (spill-based), greyscale, the band from just above the swells
a=np.asarray(Image.open(D+'surface.jpg').convert('RGB')).astype(float)
r,g,b=a[...,0],a[...,1],a[...,2]
spill=np.clip(g-np.maximum(r,b),0,255)
alpha=np.clip(1-(spill-12)/(80-12),0,1)
grey=(r+b)/2  # green-free grey (the oil is grey, so red and blue carry it)
Y0,Y1,F0=200,520,380
grey=grey[Y0:Y1]; alpha=alpha[Y0:Y1]
h=Y1-Y0
fade=np.ones(h); fade[F0-Y0:]=np.linspace(1,0,h-(F0-Y0))
alpha=alpha*fade[:,None]
grey=128+(grey-np.median(grey[alpha>0.9]))*1.8
img=np.dstack([grey,grey,grey,alpha*255]).clip(0,255).astype(np.uint8)
s=Image.fromarray(img,'RGBA').resize((640,round(640*h/2576)),Image.LANCZOS)
s.save(OUT+'oil-surface.webp',quality=88,method=6)
print('surface',s.size)
# Where the swells sit, at the saved size (for the CSS)
al=np.asarray(s)[...,3]
tops=[int(np.argmax(al[:,x]>128)) for x in range(0,640,8)]
print('line rows',min(tops),max(tops),'solid from',max(tops)+2,'fade starts',round((F0-Y0)*s.size[1]/h))
# The inside: greyscale tile
i=Image.open(D+'inside.jpg').convert('L').resize((512,512),Image.LANCZOS)
v=np.asarray(i).astype(float); v=128+(v-v.mean())*2.6; i=Image.fromarray(v.clip(0,255).astype(np.uint8),'L')
i.save(OUT+'oil-inside.webp',quality=82,method=6)
print('inside mean',np.asarray(i).mean(),'surface body mean',grey[200:].mean())
