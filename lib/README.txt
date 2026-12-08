OPTIONAL (Step 7 of the guide) – self-host the export libraries

Download these 3 files in your browser (right-click > Save link as) and upload them into this "lib" folder on GitHub:
  https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js
  https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js
  https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js

The app loads lib/ first and only falls back to the internet CDN if a file is missing.
After all 3 files are uploaded and Excel/PDF export works, you may remove "https://cdn.jsdelivr.net" from the
Content-Security-Policy line in index.html (2 places).
