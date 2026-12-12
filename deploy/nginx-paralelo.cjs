// Arma la configuracion de nginx para tener las dos apps a la vez y para pasar a la nueva.
//   node nginx-paralelo.cjs crear <config-actual> <archivo-nuevo>   la nueva en el puerto 8443
//   node nginx-paralelo.cjs pasar <config-actual>                   la nueva en la direccion de siempre
// En los dos casos se parte de la configuracion real, asi /wa, vencimientos y turnos quedan igual.
const fs = require("fs");

const [mode, source, target] = process.argv.slice(2);
const API_OLD = /proxy_pass http:\/\/(?:localhost|127\.0\.0\.1):3000\/api\/;/g;
const API_NEW = "proxy_pass http://127.0.0.1:3001/api/;";
const ANGULAR_BLOCK = /^([ \t]*)location \/ \{\s*try_files \$uri \$uri\/ \/index\.html;\s*\}/gm;

function fail(message) {
  console.error(`${message} No se cambia nada.`);
  process.exit(1);
}

// Devuelve los bloques "server { ... }" de primer nivel, salteando textos y comentarios.
function serverBlocks(text) {
  const blocks = [];
  let depth = 0;
  let start = -1;
  let quote = "";
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quote) {
      if (char === "\\") i += 1;
      else if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "#") {
      const end = text.indexOf("\n", i);
      i = end === -1 ? text.length : end;
    } else if (char === "{") {
      if (depth === 0 && /server\s*$/.test(text.slice(0, i))) start = text.lastIndexOf("server", i);
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0 && start !== -1) {
        blocks.push(text.slice(start, i + 1));
        start = -1;
      }
    }
  }
  return blocks;
}

function useNewApp(block, hostHeader) {
  const apiCount = (block.match(API_OLD) || []).length;
  if (apiCount !== 1 && !block.includes(API_NEW)) fail(`Se esperaba un "/api/" apuntando al puerto 3000 y hay ${apiCount}.`);
  let result = block.replace(API_OLD, API_NEW);

  if (/proxy_pass http:\/\/127\.0\.0\.1:4300;/.test(result)) return result;
  const found = result.match(ANGULAR_BLOCK) || [];
  if (found.length !== 1) fail(`Se esperaba un bloque "location /" de Angular y hay ${found.length}.`);
  return result.replace(ANGULAR_BLOCK, (_match, indent) =>
    [
      "location / {",
      "    proxy_pass http://127.0.0.1:4300;",
      "    proxy_http_version 1.1;",
      `    proxy_set_header Host ${hostHeader};`,
      "    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;",
      "    proxy_set_header X-Forwarded-Proto $scheme;",
      "}",
    ].map((line) => indent + line).join("\n"));
}

const text = fs.readFileSync(source, "utf8").replace(/\r\n/g, "\n");
const secure = serverBlocks(text).filter((block) => /^\s*listen\s+443\s+ssl/m.test(block) && block.includes("reparto.animalia"));
if (secure.length !== 1) fail(`Se esperaba un solo bloque HTTPS de reparto y hay ${secure.length}.`);

if (mode === "crear") {
  const withoutListen = secure[0].replace(/^[ \t]*listen\s[^\n]*\n/gm, "");
  const block = useNewApp(withoutListen, "$http_host").replace(
    /^server\s*\{/,
    "server {\n    listen 8443 ssl;\n    listen [::]:8443 ssl;",
  );
  fs.writeFileSync(target, `# Generado por deploy/paralelo.sh: la app nueva en el puerto 8443.\n${block}\n`);
  console.log("Configuracion del puerto 8443 creada.");
} else if (mode === "pasar") {
  fs.writeFileSync(source, text.replace(secure[0], () => useNewApp(secure[0], "$host")));
  console.log("La direccion de siempre apunta a la app nueva.");
} else {
  fail("Modo desconocido.");
}
