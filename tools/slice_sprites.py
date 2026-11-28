"""Slices assets/character/source/sprite-sheet.png into aligned, uniform frames:
faces (232x196, bust-anchored), poses (232x276, feet-anchored), chess pieces (44x70) and icons.
Run: python3 tools/slice_sprites.py   (requires Pillow, numpy, scipy)
"""
import json, numpy as np
from PIL import Image
from scipy import ndimage
import os
ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')
SRC=os.path.join(ROOT,'assets/character/source/sprite-sheet.png')
OUT=os.path.join(ROOT,'assets')+'/'
img=Image.open(SRC).convert('RGBA'); A=np.array(img)
alpha=A[...,3]
solid=alpha>60
lab,n=ndimage.label(solid, structure=np.ones((3,3)))
cents=ndimage.center_of_mass(solid, lab, range(1,n+1))
sizes=ndimage.sum(solid, lab, range(1,n+1))

def extract(box, keep=None):
    """crop box (x0,y0,x1,y1) keeping only components whose centroid is in box"""
    x0,y0,x1,y1=box
    ids=[i+1 for i,(cy,cx) in enumerate(cents) if x0<=cx<x1 and y0<=cy<y1 and sizes[i]>=3]
    if keep: ids=[i for i in ids if keep(i)]
    m=np.isin(lab,ids)
    m=ndimage.binary_dilation(m,iterations=2)&(alpha>0)
    ys,xs=np.where(m)
    bx0,by0,bx1,by1=xs.min(),ys.min(),xs.max()+1,ys.max()+1
    out=A[by0:by1,bx0:bx1].copy(); out[~m[by0:by1,bx0:bx1]]=0
    return out,(bx0,by0)

def main_anchor(arr, rows=30):
    a=arr[...,3]>40; ys=np.where(a.any(1))[0]; bottom=ys.max()
    band=a[max(0,bottom-rows):bottom+1]; xs=np.where(band.any(0))[0]
    return (xs.min()+xs.max())//2, bottom

def place(arr, W, H, anchor, pad_bottom=2):
    ax,ay=anchor; canvas=np.zeros((H,W,4),np.uint8)
    ox=W//2-ax; oy=H-pad_bottom-1-ay
    h,w=arr.shape[:2]
    # clip
    sx0=max(0,-ox); sy0=max(0,-oy); dx0=max(0,ox); dy0=max(0,oy)
    ww=min(w-sx0,W-dx0); hh=min(h-sy0,H-dy0)
    if ww<w or hh<h: print('  clipped', w,h,'->',ww,hh)
    canvas[dy0:dy0+hh,dx0:dx0+ww]=arr[sy0:sy0+hh,sx0:sx0+ww]
    return Image.fromarray(canvas)

meta={}
# ---- faces
r1=[478,678,854,1030,1212,1372,1536]; r2=[478,681,872,1036,1206,1377,1536]
names1=['neutral','attentive','surprised','sleepy','content','puzzled']
names2=['alert','blush','annoyed','teary','sigh','shocked']
FW,FH=232,196
for names,bounds,(y0,y1) in [(names1,r1,(15,215)),(names2,r2,(225,418))]:
    for k,nm in enumerate(names):
        box=(bounds[k],y0,bounds[k+1],y1)
        arr,_=extract(box)
        # anchor on the bust only: ignore icons by using bottom rows
        an=main_anchor(arr)
        place(arr,FW,FH,an).save(OUT+f'character/face-{nm}.png')
        print('face',nm,arr.shape)
meta['face']=[FW,FH]
# ---- poses (exclude speech bubbles 18/26 by tight boxes)
poses={'seated':(500,430,680,705),'moving':(712,430,915,705),'back':(940,430,1120,708),
       'thinking':(1145,440,1290,708),'cheek':(1340,440,1532,708),
       'walk0':(4,715,147,985),'walk1':(147,715,280,985),'walk2':(280,715,415,985),
       'walk3':(415,715,550,985),'walk4':(550,715,694,985),'stand':(694,715,838,985),
       'sulk':(860,785,1036,980),'sleep':(1040,836,1306,950)}
PW,PH=232,276
for nm,box in poses.items():
    arr,_=extract(box)
    an=main_anchor(arr, rows=8)
    if nm=='sleep':
        Image.fromarray(arr).save(OUT+f'character/pose-{nm}.png')
    else:
        place(arr,PW,PH,an).save(OUT+f'character/pose-{nm}.png')
    print('pose',nm,arr.shape)
meta['pose']=[PW,PH]
# hero
arr,_=extract((0,10,492,690)); Image.fromarray(arr).save(OUT+'character/hero.png'); print('hero',arr.shape)
# ---- pieces
pieces={'wK':(1270,720,1316,792),'bK':(1270,792,1316,856),'wQ':(1320,725,1364,792),'bQ':(1320,792,1364,856),
 'wR':(1365,725,1410,792),'bR':(1365,792,1410,856),'wB':(1411,725,1452,792),'bB':(1411,792,1452,856),
 'wN':(1452,725,1494,792),'bN':(1452,792,1494,856),'wP':(1494,725,1532,792),'bP':(1494,792,1532,856)}
PCW,PCH=44,70
for nm,box in pieces.items():
    arr,_=extract(box); an=main_anchor(arr,rows=4)
    place(arr,PCW,PCH,an,pad_bottom=3).save(OUT+f'chess-pieces/{nm}.png'); print('piece',nm,arr.shape)
# ---- icons / ui
icons={'bubble':(1296,940,1358,1008),'question':(1358,940,1398,1008),'heart':(1398,940,1446,1008),
 'anger':(1446,940,1487,1010),'swirl':(1487,940,1530,1008),'zzz':(1160,790,1215,840),'bubble2':(1290,450,1345,510),
 'miniboard':(1330,852,1412,938),'panel':(1412,852,1530,938)}
for nm,box in icons.items():
    arr,_=extract(box); Image.fromarray(arr).save(OUT+f'ui/{nm}.png'); print('icon',nm,arr.shape)
json.dump(meta,open(OUT+'sprite-meta.json','w'))

# ---- black king: the sheet's black king has no cross; draw one at the sheet's 2x pixel scale
P=OUT+'chess-pieces/'
b=np.array(Image.open(P+'bK.png'))
op=b[...,3]>60; ys=np.where(op.any(1))[0]; top=ys[0]
# knob center
xs=np.where(op[top+3])[0]; cx=int(round(xs.mean()))
# cross pattern (fill F, outline O): 9 wide x 11 tall
base=[".OOO.",
     "OOFOO",
     "OFFFO",
     "OOFOO",
     ".OFO."]
pat=[]
for r in base:
    rr="".join(c*2 for c in r); pat+= [rr,rr]
# thin the fill: make arms 2px using outline 1px: refine

OUT=np.array([20,16,26,255]); FILL=np.array([112,100,136,255])
h=len(pat); w=len(pat[0])
y0=top-h+4  # overlap knob slightly
if y0<0:
    s=-y0; b=np.roll(b,s,axis=0); b[:s]=0; y0=0
for y,row in enumerate(pat):
    for x,c in enumerate(row):
        X=cx-w//2+x
        if c=='O' and b[y0+y,X,3]<200: b[y0+y,X]=OUT
        if c=='F': b[y0+y,X]=FILL
Image.fromarray(b).save(P+'bK.png'); print(top,cx,y0)
