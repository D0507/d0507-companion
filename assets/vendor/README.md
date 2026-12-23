# Vendored browser dependencies

- qrcodejs 1.0.0: exact version used by original attendance page. Source https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js · SHA256 c541ef06327885a8415bca8df6071e14189b4855336def4f36db54bde8484f36. Used by att/; original QR URL contract retained.
- Compact workspace design is adapted from the approved D0507 round3 prototype, including ideas from [unslop](https://github.com/heydamir/unslop), Damir Sokolovsky, CC BY 4.0. Tailwind output is reused from that local prototype. Existing data services, form identifiers and document versions are retained.

- pdf.js 3.11.174 and worker (Apache-2.0), exact original cdnjs URLs: https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js and https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js. Hashes in staging/fixtures/pdf-vendor-manifest.json.
- pdf-lib 1.17.1 (MIT), https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js. The original SHA512 SRI is unchanged and verified against the local file.
