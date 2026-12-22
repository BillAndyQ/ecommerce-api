import "dotenv/config";
import app from "./app.js";
import { connectRedis, disconnectRedis } from "./db/redis.js";
import { closeDbPool, getDbPool } from "./db/sqlserver.js";

const PORT = Number(process.env.PORT) || 3000;

const start = async () => {
  await getDbPool(); // Falla rápido al arrancar si la BD no responde
  // Sin esperar: mientras Redis no esté, la API responde 503 (salvo /health) y se recupera sola
  connectRedis().catch(() => {});

  const server = app.listen(PORT, () => {
    console.log(`Servidor en http://localhost:${PORT}`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await closeDbPool();
      disconnectRedis();
      console.log("SHUTDOWN");
      
      process.exit(0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
};

start().catch((err) => {
  console.error("Error iniciando el servidor:", err);
  process.exit(1);
});