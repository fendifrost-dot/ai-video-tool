"""Join Beeble pass folders (one per uploaded part, in order) into one folder with continuous numbering, by links.
usage: merge_passes.py <out dir> <part dir 1> <part dir 2> ..."""
import sys, os, re
out, parts = sys.argv[1], sys.argv[2:]; n0 = 0
for p in parts:
    cnt = 0
    for sub in sorted(os.listdir(p)):
        d = os.path.join(p, sub)
        if not os.path.isdir(d): continue
        os.makedirs(os.path.join(out, sub), exist_ok=True); fs = sorted(f for f in os.listdir(d) if not f.startswith('._'))
        for f in fs:
            m = re.match(r'(.*_)(\d{6})(\.\w+)$', f); k = int(m[2]) + n0; dst = os.path.join(out, sub, '%s%06d%s' % (m[1], k, m[3]))
            if not os.path.lexists(dst): os.symlink(os.path.join(d, f), dst)
        cnt = max(cnt, len(fs))
    n0 += cnt
print('merged', n0, 'frames from', len(parts), 'parts')
