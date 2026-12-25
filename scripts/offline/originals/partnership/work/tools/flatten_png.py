import sys
from PIL import Image
for p in sys.argv[1:]:
    im=Image.open(p).convert('RGBA'); bg=Image.new('RGBA',im.size,(236,236,236,255)); bg.alpha_composite(im)
    bg.convert('RGB').save(p[:-4]+'_on_grey.jpg',quality=95)
