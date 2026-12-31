import type { Response } from "express";
import { withRedis } from "../db/redis.js";

const VERSION_KEY = "catalog:version";

// Lo máximo que puede durar un dato viejo si Redis falla justo al invalidar
const TTL_SECONDS = 60;

// Si Redis falla, la caché se ignora: solo acelera, los datos están en SQL Server
const readCache = async (name: string) => {
  try {
    const version = (await withRedis((redis) => redis.get(VERSION_KEY))) ?? "0";
    const key = `catalog:${version}:${name}`;
    return { key, value: await withRedis((redis) => redis.get(key)) };
  } catch {
    return null;
  }
};

// Responde con lo guardado en caché o, si no está, con lo que devuelva `load`.
// La versión se lee antes de consultar SQL Server: si el catálogo cambia mientras
// tanto, el resultado queda guardado en una versión que ya nadie leerá.
// `getETag` calcula la cabecera ETag a partir de la respuesta, venga o no de la caché.
export const sendCached = async <T extends object>(
  res: Response,
  name: string,
  load: () => Promise<T>,
  getETag?: (body: T) => string
): Promise<void> => {
  const cached = await readCache(name);
  if (cached?.value) {
    if (getETag) res.set("ETag", getETag(JSON.parse(cached.value) as T));
    res.set("X-Cache", "HIT").type("json").send(cached.value);
    return;
  }

  const data = await load();
  const body = JSON.stringify(data);
  if (getETag) res.set("ETag", getETag(data));
  if (cached) {
    await withRedis((redis) =>
      redis.set(cached.key, body, { expiration: { type: "EX", value: TTL_SECONDS } })
    ).catch(() => {});
  }
  res.set("X-Cache", "MISS").type("json").send(body);
};

// Se llama después de guardar un cambio de productos o de stock. Las claves de la
// versión anterior caducan solas. Un fallo aquí no deshace el cambio ya guardado.
export const invalidateCatalog = async (): Promise<void> => {
  await withRedis((redis) => redis.incr(VERSION_KEY)).catch(() => {
    console.error(`Catálogo sin invalidar: puede tardar ${TTL_SECONDS} s en actualizarse`);
  });
};
