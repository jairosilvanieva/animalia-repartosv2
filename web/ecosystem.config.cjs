// PM2 en el servidor: atiende solo en la propia maquina, nginx le pasa las visitas.
module.exports = {
  apps: [
    {
      name: "animalia-repartos-web",
      cwd: __dirname,
      script: "node_modules/next/dist/bin/next",
      args: "start -p 4300 -H 127.0.0.1",
      env: { NODE_ENV: "production" },
      max_memory_restart: "500M",
    },
  ],
};
