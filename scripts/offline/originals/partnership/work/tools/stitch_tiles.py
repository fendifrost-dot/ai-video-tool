import sys
from PIL import Image
out, tiles = sys.argv[1], sys.argv[2:6]   # order: (0,0) (1,0) (0,1) (1,1)
ims=[Image.open(t).convert('RGB') for t in tiles]; s=ims[0].width
c=Image.new('RGB',(2*s,2*s),'white')
for im,(x,y) in zip(ims,[(0,0),(1,0),(0,1),(1,1)]): c.paste(im,(x*s,y*s))
c.save(out,quality=95); print(out, c.size)
