"""Generates the original pixel-art backgrounds, board tiles and UI frames.
Run: python3 tools/make_art.py  (requires Pillow). Output is saved at native (1x) pixel size;
the game scales it by integer factors with image-rendering: pixelated."""
import random, os
from PIL import Image, ImageDraw
OUT=os.path.join(os.path.dirname(__file__),'..','assets')
random.seed(7)
def hexc(h,a=255): h=h.lstrip('#'); return tuple(int(h[i:i+2],16) for i in (0,2,4))+(a,)

# ---------- board tiles (36x36, shown at 2x = 72px) ----------
def tile(base, dark, light, name, seed):
    r=random.Random(seed); im=Image.new('RGBA',(36,36),hexc(base)); px=im.load()
    # horizontal wood grain streaks
    for y in range(36):
        if r.random()<0.22:
            x=r.randint(-10,30); L=r.randint(6,22); col=hexc(dark) if r.random()<0.6 else hexc(light)
            for i in range(L):
                if 0<=x+i<36: px[x+i,y]=col
    for _ in range(14):
        px[r.randint(0,35),r.randint(0,35)]=hexc(light if r.random()<.5 else dark)
    im.save(f'{OUT}/ui/{name}.png')
for i in range(3):
    tile('#e3d3bd','#d4c1a8','#efe3d0',f'sq-light-{i}',10+i)
    tile('#8d6b5a','#7b5b4c','#9c7a68',f'sq-dark-{i}',20+i)

# ---------- 9-slice frames (shown at 2x) ----------
def frame(name, fill, size=24):
    im=Image.new('RGBA',(size,size),(0,0,0,0)); d=ImageDraw.Draw(im); s=size-1
    O=hexc('#0d0b12'); W1=hexc('#4a3128'); W2=hexc('#6e4b3b'); W3=hexc('#8f6650'); LAV=hexc('#a7a0e6'); PINK=hexc('#f0a8c8')
    d.rectangle([1,0,s-1,s],fill=O); d.rectangle([0,1,s,s-1],fill=O)     # outline with clipped corners
    d.rectangle([1,1,s-1,s-1],fill=W2)
    d.line([2,1,s-2,1],fill=W3); d.line([1,2,1,s-2],fill=W3)            # top/left highlight
    d.line([2,s-1,s-2,s-1],fill=W1); d.line([s-1,2,s-1,s-2],fill=W1)    # bottom/right shade
    d.rectangle([4,4,s-4,s-4],fill=O)
    d.rectangle([5,5,s-5,s-5],fill=LAV)
    d.rectangle([6,6,s-6,s-6],fill=hexc(fill) if fill else (0,0,0,0))
    for (x,y) in [(2,2),(s-2,2),(2,s-2),(s-2,s-2)]: im.putpixel((x,y),PINK)  # corner rivets
    im.save(f'{OUT}/ui/{name}.png')
frame('frame-wood','#1b1822'); frame('frame-wood-clear',None)
def paper(name):
    im=Image.new('RGBA',(24,24),(0,0,0,0)); d=ImageDraw.Draw(im); s=23
    O=hexc('#16121c'); C=hexc('#f3ead9'); C2=hexc('#d9cbb4'); LAV=hexc('#8f88d0'); P=hexc('#e88fb4')
    d.rectangle([1,0,s-1,s],fill=O); d.rectangle([0,1,s,s-1],fill=O)
    d.rectangle([1,1,s-1,s-1],fill=C)
    d.line([2,s-1,s-2,s-1],fill=C2); d.line([s-1,2,s-1,s-2],fill=C2)
    d.rectangle([3,3,s-3,s-3],outline=LAV)
    for (x,y) in [(3,3),(s-3,3),(3,s-3),(s-3,s-3)]:
        d.rectangle([x-1,y-1,x+1,y+1],fill=P); im.putpixel((x,y),hexc('#fff3f8'))
    im.save(f'{OUT}/ui/{name}.png')
paper('frame-paper')
def button(name, top, mid, bot):
    im=Image.new('RGBA',(12,12),(0,0,0,0)); d=ImageDraw.Draw(im); s=11
    O=hexc('#0d0b12'); d.rectangle([1,0,s-1,s],fill=O); d.rectangle([0,1,s,s-1],fill=O)
    d.rectangle([1,1,s-1,s-1],fill=hexc(mid)); d.line([2,1,s-2,1],fill=hexc(top)); d.line([1,2,1,s-3],fill=hexc(top))
    d.line([1,s-1,s-1,s-1],fill=hexc(bot)); d.line([2,s-2,s-2,s-2],fill=hexc(bot)); d.line([s-1,2,s-1,s-2],fill=hexc(bot))
    im.save(f'{OUT}/ui/{name}.png')
button('btn','#d8d2ff','#9c95e0','#5d56a3'); button('btn-hover','#efeaff','#b8b2f2','#6f68b8')
button('btn-down','#5d56a3','#8a83d0','#b8b2f2'); button('btn-dark','#5a4a5e','#3a3042','#1f1a26')
button('btn-pink','#ffd6e6','#ee9cc0','#a85a80')

# ---------- stage background (200x270, shown at 2x) ----------
W,H=220,270
im=Image.new('RGBA',(W,H),hexc('#1c1924')); d=ImageDraw.Draw(im); px=im.load()
# damask wallpaper
for x in range(0,W,20):
    d.line([x,0,x,H],fill=hexc('#221e2b'))
    for y in range(6,H,26):
        cx=x+10
        for (dx,dy) in [(0,0),(-1,1),(1,1),(-2,2),(2,2),(-1,3),(1,3),(0,4),(0,-1),(-3,3),(3,3),(0,5)]:
            if 0<=cx+dx<W and 0<=y+dy<H: px[cx+dx,y+dy]=hexc('#2b2638')
# window (arched)
wx0,wx1,wy0,wy1=68,152,22,150
d.rectangle([wx0-4,wy0+18,wx1+4,wy1+6],fill=hexc('#3b2a24'))
d.ellipse([wx0-4,wy0-14,wx1+4,wy0+50],fill=hexc('#3b2a24'))
d.rectangle([wx0,wy0+18,wx1,wy1],fill=hexc('#18203f')); d.ellipse([wx0,wy0-10,wx1,wy0+46],fill=hexc('#18203f'))
# sky gradient bands (dithered)
for y in range(wy0-10,wy1+1):
    for x in range(wx0,wx1+1):
        if px[x,y][:3]==(0x18,0x20,0x3f):
            t=(y-wy0)/(wy1-wy0)
            if (x+y)%2==0 and t>0.55: px[x,y]=hexc('#232a52')
            if t>0.8: px[x,y]=hexc('#2a3060') if (x+y)%2 else hexc('#232a52')
# moon
d.ellipse([120,30,138,48],fill=hexc('#f4ecd2')); d.ellipse([125,28,143,46],fill=hexc('#18203f'))
for _ in range(26):
    x=random.randint(wx0+3,wx1-3); y=random.randint(wy0-4,wy1-30)
    if px[x,y][:3] in [(0x18,0x20,0x3f),(0x23,0x2a,0x52)]: px[x,y]=hexc('#cfd6ff' if random.random()<.7 else '#ffd6ea')
# mullions
d.line([110,wy0-10,110,wy1],fill=hexc('#3b2a24'),width=3); d.line([wx0,90,wx1,90],fill=hexc('#3b2a24'),width=3)
d.line([wx0-6,wy1+6,wx1+6,wy1+6],fill=hexc('#5a4034'),width=3)
# curtains
for side in (0,1):
    for i in range(26):
        x = (wx0-16+i) if side==0 else (wx1+16-i)
        top=8; bot=wy1+24-int(abs(13-i)*0.6)
        col = hexc('#6d67a8') if (i//3)%2==0 else hexc('#56518c')
        if i in (0,25): col=hexc('#2f2b4f')
        d.line([x,top,x,bot],fill=col)
    # tie-back
    tx = wx0-6 if side==0 else wx1+6
    d.rectangle([tx-8,104,tx+8,108],fill=hexc('#e88fb4')); d.rectangle([tx-8,104,tx+8,104],fill=hexc('#ffd0e2'))
d.rectangle([wx0-20,4,wx1+20,9],fill=hexc('#4a3128')); d.line([wx0-20,4,wx1+20,4],fill=hexc('#8f6650'))
# sconces
for sx in (24,196):
    d.rectangle([sx-2,96,sx+2,112],fill=hexc('#9a7a3c')); d.rectangle([sx-5,110,sx+5,113],fill=hexc('#c9a24e'))
    d.rectangle([sx-1,88,sx+1,95],fill=hexc('#f3ead9'))
    d.rectangle([sx-1,83,sx+1,87],fill=hexc('#ffcc66')); px[sx,82]=hexc('#fff2b0'); px[sx,81]=hexc('#ffcc66')
# wainscoting
wy=176
d.rectangle([0,wy,W,H],fill=hexc('#2e201b')); d.line([0,wy,W,wy],fill=hexc('#6e4b3b'),width=2); d.line([0,wy+2,W,wy+2],fill=hexc('#120d10'))
for x in range(4,W,54):
    d.rectangle([x,wy+10,x+44,H-36],outline=hexc('#1a1210')); d.rectangle([x+1,wy+11,x+45,H-35],outline=hexc('#4a3128'))
# floor
d.rectangle([0,H-30,W,H],fill=hexc('#3a2620'))
for y in range(H-30,H,5): d.line([0,y,W,y],fill=hexc('#2a1a16'))
for y in range(H-30,H,5):
    off=random.randint(0,40)
    for x in range(off,W,46): d.line([x,y,x,y+4],fill=hexc('#2a1a16'))
d.line([0,H-31,W,H-31],fill=hexc('#120d10'))
# rug
d.rectangle([30,H-22,190,H-4],fill=hexc('#5a2f45')); d.rectangle([32,H-20,188,H-6],outline=hexc('#c9799e')); d.rectangle([35,H-17,185,H-9],outline=hexc('#7e4462'))
im.save(f'{OUT}/backgrounds/room.png')

# ---------- page background tile (32x32 at 2x) ----------
t=Image.new('RGBA',(32,32),hexc('#121016')); p=t.load()
for (x,y) in [(8,8),(24,24)]:
    for dx,dy in [(0,0),(1,0),(-1,0),(0,1),(0,-1)]: p[x+dx,y+dy]=hexc('#1b1822')
p[8,8]=hexc('#24202e'); p[24,24]=hexc('#24202e')
for (x,y) in [(24,8),(8,24)]: p[x,y]=hexc('#1a1720')
t.save(f'{OUT}/backgrounds/page-tile.png')
print('art ok')

# ---------- 11x11 button icons (shown at 2x) ----------
ICONS = {
 'new': ["...........",".....#.....","....###....",".....#.....","..#.....#..",".###...###.","..#.....#..",".....#.....","....###....",".....#.....","..........."],
 'undo': ["...........","...#.......","..##.......",".#######...","..##....#..","...#.....#.","..........#","..........#",".........#.","....#####..","..........."],
 'restart': ["...........","....####...","...#....#..","..#......#.","..#......#.","..#....#####","..#.....###.","...#.....#..","....####....","...........","..........."],
 'flag': ["...........","..#######..","..#######..","..#####....","..#######..","..#######..","..#........","..#........","..#........",".###.......","..........."],
 'sound': ["...........",".....#.....","....##..#..","..####...#.","..####.#.#.","..####.#.#.","..####...#.","....##..#..",".....#.....","...........","..........."],
 'mute': ["...........",".....#.....","....##.....","..####.#.#.","..####..#..","..####.#.#.","..####.....","....##.....",".....#.....","...........","..........."],
 'gear': ["...........","....#.#....","..#.###.#..","...#####...",".###...###.","..##...##..",".###...###.","...#####...","..#.###.#..","....#.#....","..........."],
}
for name,rows in ICONS.items():
    w=max(len(r) for r in rows); im=Image.new('RGBA',(w,len(rows)),(0,0,0,0))
    for y,r in enumerate(rows):
        for x,c in enumerate(r):
            if c=='#': im.putpixel((x,y),hexc('#1b1622'))
    im.save(f'{OUT}/ui/ico-{name}.png')
print('icons ok')
