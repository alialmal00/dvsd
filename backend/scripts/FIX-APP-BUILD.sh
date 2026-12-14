#!/bin/bash
# اگر App.tsx به‌خاطر export default تکراری بیلد نخورد، این اسکریپت همان خطا را برمی‌دارد.
set -e
FILE="${1:-/home/azmoonik/project/App.tsx}"
python3 - "$FILE" <<'PY'
from pathlib import Path
import sys
p = Path(sys.argv[1])
text = p.read_text()
old = "};\n\nexport default App;\n};\n\nexport default App;"
new = "};\n\nexport default App;"
if old in text:
    p.write_text(text.replace(old, new, 1))
    print(f"fixed duplicate export in {p}")
elif text.rstrip().endswith("export default App;"):
    print(f"already ok: {p}")
else:
    print(f"pattern not found in {p}; last 8 lines:")
    print("\n".join(text.splitlines()[-8:]))
    sys.exit(1)
PY
