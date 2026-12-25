#!/usr/bin/env python3
"""Point ysl_ice_on_v2.xml (or any v2 alt XML) at the folder where you put the media.
Usage:  python3 set_media_root.py "/Users/fendi/Desktop/ysl_ice_on_cut/media"
        python3 set_media_root.py "C:\\Users\\fendi\\Desktop\\ysl_ice_on_cut\\media"
Optional 2nd arg: XML path (default ysl_ice_on_v2.xml). Writes <name>_local.xml next to the original; import that one in Premiere (File > Import)."""
import sys, os, urllib.parse
here=os.path.dirname(os.path.abspath(__file__)); root=os.path.dirname(here)
name=sys.argv[2] if len(sys.argv)>2 else 'ysl_ice_on_v2.xml'
src=os.path.join(root,name) if not os.path.isabs(name) else name; dst=src[:-4]+'_local.xml'
p=sys.argv[1].replace('\\','/').rstrip('/')
if not p.startswith('/'): p='/'+p            # C:/... -> /C:/...
url=urllib.parse.quote(p, safe='/:')
s=open(src,encoding='utf-8').read().replace('file://localhost/__MEDIA_ROOT__', 'file://localhost'+url)
open(dst,'w',encoding='utf-8').write(s); print('wrote',dst)
