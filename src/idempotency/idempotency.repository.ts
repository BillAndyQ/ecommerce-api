import sql from "mssql";
import { getDbPool } from "../db/sqlserver.js";

export interface IdempotentRequest {
  userId: string; // La clave de un usuario no sirve para otro
  operation: "create-order" | "create-product";
  key: string;
  bodyHash: string;
}

const withKey = (request: sql.Request, { userId, operation, key }: IdempotentRequest) =>
  request
    .input("userId", sql.VarChar(128), userId)
    .input("operation", sql.VarChar(20), operation)
    .input("key", sql.VarChar(64), key);

const SAME_KEY = "Auth0UserId = @userId AND Operation = @operation AND RequestKey = @key";

export class IdempotencyRepository {
  // Si la clave ya existe, falla. Si otra petición la está usando ahora, espera a que termine
  async reserve(tx: sql.Transaction, request: IdempotentRequest): Promise<void> {
    await withKey(new sql.Request(tx), request)
      .input("bodyHash", sql.Char(64), request.bodyHash)
      .query(`
        INSERT INTO IdempotencyKeys (Auth0UserId, Operation, RequestKey, BodyHash)
        VALUES (@userId, @operation, @key, @bodyHash)
      `);
  }

  async complete(tx: sql.Transaction, request: IdempotentRequest, resourceId: number): Promise<void> {
    await withKey(new sql.Request(tx), request)
      .input("resourceId", sql.Int, resourceId)
      .query(`UPDATE IdempotencyKeys SET ResourceID = @resourceId WHERE ${SAME_KEY}`);
  }

  async find(request: IdempotentRequest): Promise<{ BodyHash: string; ResourceID: number } | null> {
    const result = await withKey((await getDbPool()).request(), request)
      .query<{ BodyHash: string; ResourceID: number }>(
        `SELECT BodyHash, ResourceID FROM IdempotencyKeys WHERE ${SAME_KEY}`
      );
    return result.recordset[0] ?? null;
  }
}
