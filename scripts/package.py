"""Build a reproducible install archive or a Chrome Web Store upload ZIP."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import hashlib
import json
import argparse

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--store", action="store_true", help="Place manifest.json at the ZIP root for Chrome Web Store upload")
args = parser.parse_args()

root = Path(__file__).resolve().parent.parent
version = json.loads((root / "extension/manifest.json").read_text())["version"]
out = root / "dist"
out.mkdir(exist_ok=True)
target = out / (f"clearsubs-webstore-{version}.zip" if args.store else f"clearsubs-{version}.zip")
files = sorted(p for p in (root / "extension").rglob("*") if p.is_file())
files += [root / f for f in (("LICENSE",) if args.store else ("README.md", "LICENSE", "PRIVACY.md", "CONTRIBUTING.md"))]
with ZipFile(target, "w", ZIP_DEFLATED, compresslevel=9) as archive:
    for file in files:
        if args.store:
            name = file.relative_to(root / "extension").as_posix() if file.is_relative_to(root / "extension") else file.name
        else:
            name = f"clearsubs-{version}/" + file.relative_to(root).as_posix()
        info = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
        info.compress_type = ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        archive.writestr(info, file.read_bytes())
digest = hashlib.sha256(target.read_bytes()).hexdigest()
(out / "SHA256SUMS").write_text(f"{digest}  {target.name}\n")
print(f"{target}\n{target.stat().st_size} bytes\nSHA256 {digest}")
