# Zips print-helper/ into public/downloads/invento-print-helper.zip, which the
# app links to from the printer menu. Run after changing anything in print-helper/:
#   python3 scripts/build-print-helper.py
import os, zipfile
root = os.path.join(os.path.dirname(__file__), "..")
src = os.path.join(root, "print-helper")
out = os.path.join(root, "public", "downloads", "invento-print-helper.zip")
os.makedirs(os.path.dirname(out), exist_ok=True)
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for name in sorted(os.listdir(src)):
        z.write(os.path.join(src, name), os.path.join("Invento Print Helper", name))
print("wrote", out)
