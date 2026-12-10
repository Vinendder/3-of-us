#!/usr/bin/env python3
"""Packs a sound group into media/arcade/sfx/pack-<group>.js so it plays reliably when the site
is opened straight from disk (file://), where browsers can't fetch sound files but can load scripts.
Run again whenever a sound in that group changes:   python3 tools/pack-sounds.py rapture
"""
import base64, json, os, re, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(root, "arcade.js"), encoding="utf-8").read()
for group in sys.argv[1:] or ["rapture"]:
    files = []
    for m in re.finditer(r'group:\s*"%s"\s*,\s*files:\s*\[([^\]]*)\]' % re.escape(group), src):
        files += re.findall(r'"([^"]+)"', m.group(1))
    files = sorted(set(files))
    data = {f: base64.b64encode(open(os.path.join(root, f), "rb").read()).decode() for f in files}
    out = os.path.join(root, "media", "arcade", "sfx", "pack-%s.js" % group)
    with open(out, "w") as fh:
        fh.write("// made by tools/pack-sounds.py: the %s sounds, for playing the site from disk (file://)\n" % group)
        fh.write("window.ARCADE_SFX = Object.assign(window.ARCADE_SFX || {}, %s);\n" % json.dumps(data))
    print(out, len(files), "files", os.path.getsize(out) // 1024, "KB")
