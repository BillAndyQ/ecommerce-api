import { createHash } from "node:crypto";
import type { Request, Response } from "express";
import sql from "mssql";
import { withTransaction } from "../db/transaction.js";
import { AppError } from "../middlewares/error.middleware.js";
import { IdempotencyRepository, type IdempotentRequest } from "./idempotency.repository.js";

const idempotencyRepository = new IdempotencyRepository();

export interface Created {
  id: number;
  replayed: boolean; // true: ya se había creado en una petición anterior
}

// Lee la cabecera Idempotency-Key. Es opcional: sin ella, cada petición crea algo nuevo
export const getIdempotentRequest = (
  req: Request,
  operation: IdempotentRequest["operation"]
): IdempotentRequest | null => {
  const key = req.header("Idempotency-Key");
  if (key === undefined) return null;
  if (!/^[\w-]{8,64}$/.test(key)) {
    throw new AppError("Idempotency-Key debe tener entre 8 y 64 letras, números o guiones", 400);
  }
  return {
    userId: req.user!.sub,
    operation,
    key,
    bodyHash: createHash("sha256").update(JSON.stringify(req.body)).digest("hex"),
  };
};

// Para que el cliente distinga una respuesta repetida de una creación
export const markReplayed = (res: Response, { replayed }: Created): void => {
  if (replayed) res.set("Idempotency-Replayed", "true");
};

const isDuplicateKeyError = (err: unknown) =>
  err instanceof sql.RequestError && err.number === 2627;

// Ejecuta `create` una sola vez por clave. La clave y lo creado se guardan en la misma
// transacción: si algo falla no queda ninguno, y se puede reintentar con la misma clave.
export const createOnce = async (
  request: IdempotentRequest | null,
  create: (tx: sql.Transaction) => Promise<number>
): Promise<Created> => {
  try {
    const id = await withTransaction(async (tx) => {
      if (request) await idempotencyRepository.reserve(tx, request);
      const createdId = await create(tx);
      if (request) await idempotencyRepository.complete(tx, request, createdId);
      return createdId;
    });
    return { id, replayed: false };
  } catch (err) {
    if (!request || !isDuplicateKeyError(err)) throw err;

    const previous = await idempotencyRepository.find(request);
    if (!previous) throw err;
    if (previous.BodyHash !== request.bodyHash) {
      throw new AppError("Esa Idempotency-Key ya se usó con otros datos; usa una nueva", 422);
    }
    return { id: previous.ResourceID, replayed: true };
  }
};
