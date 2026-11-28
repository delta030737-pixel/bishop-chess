"""Event-scene art for the relationship milestones (original pixel art):
 - assets/backgrounds/scene-{evening,night,balcony,chapel}.png  (320x200, shown at 4x)
 - assets/character/face-bride*.png  and  assets/character/hero-veil.png / hero-crown.png
   (a translucent veil drawn BEHIND her silhouette and a flower crown along her headdress,
   derived from the supplied sprites without altering them).
Run: python3 tools/make_event_art.py  (Pillow + numpy)"""
import os, random, math
import numpy as np
from PIL import Image, ImageDraw
ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'); A=os.path.join(ROOT,'assets')
random.seed(11)
def C(h,a=255): h=h.lstrip('#'); return tuple(int(h[i:i+2],16) for i in (0,2,4))+(a,)

# ---------------- bridal overlays ----------------
FLOWER=[".PPP.","PpPpP","PPYPP","PpPpP",".PPP."]
def draw_flower(arr, cx, cy, s, kind):
    pal={'pink':{'P':C('#f6a9c9'),'p':C('#ffd9e8'),'Y':C('#ffe08a')},'white':{'P':C('#ffffff'),'p':C('#e6e0f2'),'Y':C('#ffe08a')}}[kind]
    O=C('#8a4a6a') if kind=='pink' else C('#8f88b8')
    h,w=arr.shape[:2]
    # outline then fill (each pattern cell = s x s pixels)
    for y,row in enumerate(FLOWER):
        for x,c in enumerate(row):
            if c=='.': continue
            for dy in range(-1,s+1):
                for dx in range(-1,s+1):
                    X=cx+(x-2)*s+dx; Y=cy+(y-2)*s+dy
                    if 0<=X<w and 0<=Y<h and arr[Y,X,3]<255 or (0<=X<w and 0<=Y<h and tuple(arr[Y,X]) not in [tuple(v) for v in pal.values()]):
                        pass
    for y,row in enumerate(FLOWER):
        for x,c in enumerate(row):
            if c=='.': continue
            for (oy,ox) in [(-1,0),(1,0),(0,-1),(0,1)]:
                yy,xx=y+oy,x+ox
                if not(0<=yy<5 and 0<=xx<5) or FLOWER[yy][xx]=='.':
                    for dy in range(s):
                        for dx in range(s):
                            X=cx+(xx-2)*s+dx; Y=cy+(yy-2)*s+dy
                            if 0<=X<w and 0<=Y<h: arr[Y,X]=O
    for y,row in enumerate(FLOWER):
        for x,c in enumerate(row):
            if c=='.': continue
            for dy in range(s):
                for dx in range(s):
                    X=cx+(x-2)*s+dx; Y=cy+(y-2)*s+dy
                    if 0<=X<w and 0<=Y<h: arr[Y,X]=pal[c]
def leaf(arr,cx,cy,s,d):
    G=C('#6fae7a'); O=C('#2f5a3a')
    for i,(x,y) in enumerate([(0,0),(1,0),(1,1),(2,1)]):
        for dy in range(s):
            for dx in range(s):
                X=cx+d*x*s+dx; Y=cy+y*s+dy
                if 0<=Y<arr.shape[0] and 0<=X<arr.shape[1]: arr[Y,X]=G

def top_arc(alpha, x0, x1, ymax):
    pts=[]
    for x in range(x0,x1):
        col=np.where(alpha[:ymax,x]>200)[0]
        if len(col): pts.append((x,col[0]))
    return pts

def bridal(src, dst_front, dst_back, s, crown_offset, veil_bottom, veil_spread, head_frac=(0.15,0.85), ymax=None, pad=0, veil_alpha=120):
    im0=np.array(Image.open(src).convert('RGBA'))
    im=np.zeros((im0.shape[0],im0.shape[1]+2*pad,4),np.uint8); im[:,pad:pad+im0.shape[1]]=im0
    h,w=im.shape[:2]; al=im[...,3]
    ys,xs=np.where(al>200)
    hx0=int(xs.min()+(xs.max()-xs.min())*head_frac[0]); hx1=int(xs.min()+(xs.max()-xs.min())*head_frac[1])
    arc=top_arc(al,hx0,hx1,ymax or h)
    top=min(y for _,y in arc); arc=[(x,y) for x,y in arc if y<top+40*s/2]
    ax0=min(x for x,_ in arc); ax1=max(x for x,_ in arc)
    # --- veil (behind): rounded shape from the headdress down, wider at the bottom
    back=Image.new('RGBA',(w,h),(0,0,0,0)); d=ImageDraw.Draw(back)
    cx=(ax0+ax1)/2; half=(ax1-ax0)/2
    poly=[(cx-half*0.7,top+6*s)]
    steps=24
    for i in range(steps+1):
        t=i/steps; y=top+6*s+t*(veil_bottom-top); x=cx-half-veil_spread*t**0.8; poly.append((x,y))
    for i in range(steps,-1,-1):
        t=i/steps; y=top+6*s+t*(veil_bottom-top); x=cx+half+veil_spread*t**0.8; poly.append((x,y))
    poly.append((cx+half*0.7,top+6*s))
    d.polygon(poly, fill=(255,255,255,veil_alpha))
    # lace: dotted scalloped edge + fold lines
    for i in range(steps+1):
        t=i/steps; y=top+6*s+t*(veil_bottom-top)
        for sign in (-1,1):
            x=cx+sign*(half+veil_spread*t**0.8)
            d.rectangle([x-s,y-s,x+s,y+s], fill=(255,255,255,210))
    for k in range(-2,3):
        x0=cx+k*half*0.45
        for y in range(int(top+20*s), int(veil_bottom), 3*s):
            t=(y-top)/(veil_bottom-top); x=x0+k*veil_spread*0.35*t
            d.rectangle([x,y,x+s-1,y+s-1], fill=(240,236,255,90))
    b=np.array(back); b[al>0]=0   # strictly behind her
    # pixel-quantize alpha to keep it crisp
    b[...,3]=np.where(b[...,3]>0, (b[...,3]//30)*30, 0)
    Image.fromarray(b).save(dst_back)
    # --- crown (front): flowers along the headdress arc
    front=np.zeros_like(im)
    n=7; arcd=dict(arc)
    for i in range(n):
        x=int(ax0+(ax1-ax0)*(0.08+0.84*i/(n-1)))
        y=min(arcd.get(x, top), *(arcd.get(x+j,999) for j in (-3,3)))+crown_offset
        if i%2==0: leaf(front,x+3*s,y+2*s,s,1)
        draw_flower(front,x,y,s,'pink' if i%2==0 else 'white')
    if pad: front=front[:,pad:pad+im0.shape[1]]
    Image.fromarray(front).save(dst_front)
    return front, b

# faces (232x196, art pixels ~2px) -> composite bride faces
for base,name in [('blush','bride'),('content','bride-content'),('teary','bride-teary')]:
    src=f'{A}/character/face-{base}.png'
    fr,bk=bridal(src,'/tmp/_f.png','/tmp/_b.png',s=2,crown_offset=10,veil_bottom=196,veil_spread=22,ymax=120,veil_alpha=150)
    face=Image.open(src).convert('RGBA'); out=Image.fromarray(bk); out.alpha_composite(face); out.alpha_composite(Image.fromarray(fr))
    out.save(f'{A}/character/face-{name}.png')
# hero (482x658): separate layers so the original art stays untouched
bridal(f'{A}/character/hero.png', f'{A}/character/hero-crown.png', f'{A}/character/hero-veil.png', s=2, crown_offset=14, veil_bottom=560, veil_spread=230, head_frac=(0.30,0.72), ymax=330, pad=90, veil_alpha=140)

# ---------------- scene backgrounds (320x200) ----------------
W,H=320,200
def dither_sky(d, px, box, cols):
    x0,y0,x1,y1=box; n=len(cols)
    for y in range(y0,y1):
        t=(y-y0)/max(1,(y1-y0)); f=t*(n-1); i=int(f); fr=f-i
        for x in range(x0,x1):
            c=cols[min(i+1,n-1)] if (fr>0.5 if (x+y)%2 else fr>0.75) else cols[i]
            px[x,y]=C(c)
def stars(px, box, n, rng):
    x0,y0,x1,y1=box
    for _ in range(n):
        x=rng.randint(x0,x1-1); y=rng.randint(y0,y1-1); px[x,y]=C(rng.choice(['#cfd6ff','#ffffff','#ffd6ea']))
def wallpaper(d, px, y1):
    d.rectangle([0,0,W,y1],fill=C('#1c1924'))
    for x in range(0,W,20):
        d.line([x,0,x,y1],fill=C('#221e2b'))
        for y in range(6,y1,26):
            for dx,dy in [(0,0),(-1,1),(1,1),(0,2),(0,-1)]: px[x+10+dx,y+dy]=C('#2b2638')
def room(sky, name, moon=False, sun=False):
    im=Image.new('RGBA',(W,H)); d=ImageDraw.Draw(im); px=im.load(); rng=random.Random(name)
    wallpaper(d,px,140)
    wx0,wx1,wy0,wy1=110,210,18,118
    d.rectangle([wx0-5,wy0,wx1+5,wy1+6],fill=C('#3b2a24'))
    dither_sky(d,px,(wx0,wy0+4,wx1,wy1),sky)
    if moon: d.ellipse([170,26,188,44],fill=C('#f4ecd2')); d.ellipse([175,24,193,42],fill=C(sky[0])); stars(px,(wx0,wy0+4,wx1,wy1-30),24,rng)
    if sun:
        d.ellipse([140,80,176,116],fill=C('#ffd27a')); d.rectangle([wx0,104,wx1,wy1],fill=C('#e98a7a'))
        for y in range(100,118,3): d.line([wx0,y,wx1,y],fill=C('#f2a08a'))
        d.rectangle([wx0,108,wx1,wy1],fill=C('#6d4a6a'))  # distant hills
    d.line([160,wy0,160,wy1],fill=C('#3b2a24'),width=3); d.line([wx0,68,wx1,68],fill=C('#3b2a24'),width=3)
    for side in (0,1):
        for i in range(22):
            x=(wx0-14+i) if side==0 else (wx1+14-i); col=C('#6d67a8') if (i//3)%2==0 else C('#56518c')
            d.line([x,8,x,wy1+16-abs(11-i)//2],fill=col)
    d.rectangle([wx0-18,4,wx1+18,8],fill=C('#4a3128'))
    for sx in (40,280):
        d.rectangle([sx-2,74,sx+2,88],fill=C('#9a7a3c')); d.rectangle([sx-5,87,sx+5,90],fill=C('#c9a24e'))
        d.rectangle([sx-1,66,sx+1,73],fill=C('#f3ead9')); d.rectangle([sx-1,61,sx+1,65],fill=C('#ffcc66')); px[sx,60]=C('#fff2b0')
    d.rectangle([0,140,W,H],fill=C('#2e201b')); d.line([0,140,W,140],fill=C('#6e4b3b'),width=2)
    for x in range(6,W,52): d.rectangle([x,150,x+42,H-14],outline=C('#1a1210'))
    d.rectangle([0,H-12,W,H],fill=C('#3a2620'))
    im.save(f'{A}/backgrounds/scene-{name}.png')
room(['#f6b38a','#f08a8a','#c0679a','#7a4f8f'],'evening',sun=True)
room(['#18203f','#1f2750','#2a3060'],'night',moon=True)

# balcony
im=Image.new('RGBA',(W,H)); d=ImageDraw.Draw(im); px=im.load(); rng=random.Random(3)
dither_sky(d,px,(0,0,W,150),['#0e1230','#18203f','#2a2f62','#4a3f7a'])
stars(px,(0,0,W,120),90,rng)
d.ellipse([228,22,262,56],fill=C('#f7efd6')); d.ellipse([234,26,244,34],fill=C('#e8dfc0')); d.ellipse([246,40,252,46],fill=C('#e8dfc0'))
for (x0,h) in [(0,24),(60,34),(120,20),(170,30),(240,26)]:
    d.polygon([(x0,150),(x0+40,150-h),(x0+90,150)],fill=C('#251f3e'))
d.rectangle([0,128,W,150],fill=C('#1b1630'))
for x in range(20,W,36): d.rectangle([x,136,x+6,144],fill=C('#ffd27a')) if rng.random()<0.4 else None   # distant windows
# balustrade
d.rectangle([0,150,W,H],fill=C('#3a3348')); d.rectangle([0,148,W,155],fill=C('#c9c2d8')); d.line([0,155,W,155],fill=C('#6b6280'))
for x in range(6,W,18):
    d.rectangle([x,157,x+8,H-14],fill=C('#b8b0cc')); d.rectangle([x+1,160,x+7,H-18],fill=C('#d8d2e6')); d.line([x+8,157,x+8,H-14],fill=C('#6b6280'))
d.rectangle([0,H-14,W,H],fill=C('#c9c2d8')); d.line([0,H-14,W,H-14],fill=C('#6b6280'))
for x in range(4,W,11):  # roses climbing the rail
    if rng.random()<0.7:
        y=146+rng.randint(-3,2); d.rectangle([x,y,x+3,y+3],fill=C('#e05a7a')); px[x+1,y+1]=C('#ffb0c4'); d.rectangle([x+4,y+2,x+6,y+3],fill=C('#4f8a5a'))
im.save(f'{A}/backgrounds/scene-balcony.png')

# wedding garden / chapel
im=Image.new('RGBA',(W,H)); d=ImageDraw.Draw(im); px=im.load(); rng=random.Random(5)
dither_sky(d,px,(0,0,W,130),['#bfe3ff','#d8ecff','#fbe6f2','#ffeef0'])
for (cx,cy) in [(50,30),(250,22),(150,45)]:
    for dx,dy,r in [(0,0,10),(10,2,8),(-10,3,7),(4,-5,8)]: d.ellipse([cx+dx-r,cy+dy-r//2,cx+dx+r,cy+dy+r//2],fill=C('#ffffff'))
# distant chapel
d.rectangle([132,62,188,124],fill=C('#efe8f6')); d.polygon([(128,62),(160,36),(192,62)],fill=C('#b6a8d6'))
d.rectangle([156,20,164,40],fill=C('#efe8f6')); d.polygon([(152,22),(160,10),(168,22)],fill=C('#b6a8d6')); d.rectangle([158,12,162,16],fill=C('#ffd27a'))
d.rectangle([152,96,168,124],fill=C('#8a6fae')); d.ellipse([154,74,166,86],fill=C('#ffd6ea'))
# hedges & lawn
d.rectangle([0,118,W,H],fill=C('#8fcf8a'))
for x in range(0,W,14): d.ellipse([x-4,104,x+16,128],fill=C('#5f9e6a')); px[x+5,110]=C('#ffd6ea'); px[x+9,114]=C('#ffffff')
for _ in range(120): px[rng.randint(0,W-1),rng.randint(128,H-1)]=C(rng.choice(['#7fbf7a','#a6dc9a','#ffffff','#ffd6ea']))
# aisle
d.polygon([(140,124),(180,124),(250,H),(70,H)],fill=C('#f6dbe6')); d.line([140,124,70,H],fill=C('#e8b8cc')); d.line([180,124,250,H],fill=C('#e8b8cc'))
for i in range(30): px[rng.randint(110,210),rng.randint(130,H-1)]=C(rng.choice(['#f0a8c8','#ffffff']))
# flower arch framing
for side in (0,1):
    x=40 if side==0 else 266
    d.rectangle([x,40,x+14,H],fill=C('#f3ead9')); d.rectangle([x+2,40,x+12,H],fill=C('#fffaf0')); d.line([x+14,40,x+14,H],fill=C('#c9bfa8'))
for t in range(0,181,4):
    a=math.radians(t); x=160+120*math.cos(math.pi-a); y=46-34*math.sin(a)
    d.ellipse([x-6,y-5,x+6,y+5],fill=C('#7fbf7a'))
for t in range(0,181,9):
    a=math.radians(t); x=int(160+120*math.cos(math.pi-a)); y=int(46-34*math.sin(a))
    col=rng.choice(['#f6a9c9','#ffffff','#ffd6e6','#e88fb4'])
    d.rectangle([x-3,y-3,x+3,y+3],fill=C(col)); px[x,y]=C('#ffe08a')
for side in (0,1):
    x=47 if side==0 else 273
    for y in range(52,H,10):
        d.rectangle([x-4,y,x+2,y+5],fill=C('#7fbf7a')); d.rectangle([x-2+(y%20)//5,y+1,x+2+(y%20)//5,y+4],fill=C(rng.choice(['#f6a9c9','#ffffff'])))
im.save(f'{A}/backgrounds/scene-chapel.png')
print('event art ok')
