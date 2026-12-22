import { createClient } from "redis";
import { AppError } from "../middlewares/error.middleware.js";

const COMMAND_TIMEOUT_MS = 1_000;

const client = createClient({
  url: process.env.REDIS_URL || "redis://localhost:6379",
  // Sin conexión, los comandos fallan al momento en vez de quedarse en espera
  disableOfflineQueue: true,
  socket: { connectTimeout: 2_000 },
});

export type RedisClient = typeof client;

// Se avisa una vez por caída; el cliente sigue reintentando solo
let reported = false;
client.on("error", (err) => {
  if (!reported) console.error("Redis no disponible:", err.message || err.code || err);
  reported = true;
});
client.on("ready", () => {
  reported = false;
});

export const connectRedis = async (): Promise<void> => {
  if (!client.isOpen) await client.connect();
};

export const disconnectRedis = (): void => {
  if (client.isOpen) client.destroy();
};

// Ejecuta una operación en Redis, que falla si tarda demasiado
export const withTimeout = async <T>(run: (redis: RedisClient) => Promise<T>): Promise<T> => {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      run(client),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("Redis no responde")), COMMAND_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
};

// Igual, pero cualquier fallo se convierte en un 503
export const withRedis = async <T>(run: (redis: RedisClient) => Promise<T>): Promise<T> => {
  try {
    return await withTimeout(run);
  } catch {
    throw new AppError("Servicio no disponible, inténtalo más tarde", 503);
  }
};
