// Cambia SOLO el bloque "location /" de la app actual (archivos de Angular) para que
// nginx le pase las visitas a la app nueva. El resto (/api, /vencimientos, /wa...) no se toca.
const fs = require("fs");

const file = process.argv[2];
const text = fs.readFileSync(file, "utf8");
const ANGULAR_BLOCK = /^([ \t]*)location \/ \{\s*try_files \$uri \$uri\/ \/index\.html;\s*\}/gm;

if (/proxy_pass http:\/\/127\.0\.0\.1:4300;/.test(text)) {
  console.log("nginx ya apunta a la app nueva: no se cambia nada.");
  process.exit(0);
}

const found = text.match(ANGULAR_BLOCK) || [];
if (found.length !== 1) {
  console.error(`Se esperaba un bloque "location /" de Angular y hay ${found.length}. No se cambia nada.`);
  process.exit(1);
}

const block = (_match, indent) =>
  [
    "location / {",
    "    proxy_pass http://127.0.0.1:4300;",
    "    proxy_http_version 1.1;",
    "    proxy_set_header Host $host;",
    "    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;",
    "    proxy_set_header X-Forwarded-Proto $scheme;",
    "}",
  ].map((line) => indent + line).join("\n");

fs.writeFileSync(file, text.replace(ANGULAR_BLOCK, block));
console.log("nginx actualizado.");
