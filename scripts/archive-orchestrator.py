"""Archive the staged Chromium extension with stable entry order and metadata."""

import hashlib
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


root = Path(__file__).resolve().parents[1]
staged = root / "dist" / "orchestrator"
version = json.loads((staged / "manifest.json").read_text(encoding="utf-8"))["version"]
target = staged.parent / f"chatgpt-web-orchestrator-{version}.zip"
pending = target.with_suffix(".zip.tmp")
files = sorted(staged.iterdir(), key=lambda entry: entry.name)

with ZipFile(pending, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
    for file in files:
        entry = ZipInfo(file.name, date_time=(2020, 1, 1, 0, 0, 0))
        entry.create_system = 3
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, file.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)

pending.replace(target)
digest = hashlib.sha256(target.read_bytes()).hexdigest()
target.with_suffix(".zip.sha256").write_text(f"{digest}  {target.name}\n", encoding="ascii")
print(f"{target.name} {digest} ({len(files)} Dateien)")
