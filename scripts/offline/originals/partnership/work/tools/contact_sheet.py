import sys, os
from PIL import Image, ImageDraw
root, out = sys.argv[1], sys.argv[2]; dirs = sys.argv[3:]
H=240; rows=[]
for d in dirs:
    files=sorted(f for f in os.listdir(os.path.join(root,d)) if f.lower().endswith(('.jpg','.png')) and not f.startswith('._'))
    ims=[]
    for f in files:
        im=Image.open(os.path.join(root,d,f)).convert('RGB'); im=im.resize((int(im.width*H/im.height),H))
        ImageDraw.Draw(im).text((4,4),f,fill=(255,0,0)); ims.append(im)
    rows.append(ims)
W=max(sum(i.width+6 for i in r) for r in rows); sheet=Image.new('RGB',(W,len(rows)*(H+6)),'white')
for y,r in enumerate(rows):
    x=0
    for im in r: sheet.paste(im,(x,y*(H+6))); x+=im.width+6
sheet.save(out,quality=88)
