import sql from "mssql";
import { getDbPool } from "./sqlserver.js";

// Todo lo que haga `run` se guarda junto o, si algo falla, no se guarda nada
export const withTransaction = async <T>(
  run: (transaction: sql.Transaction) => Promise<T>
): Promise<T> => {
  const transaction = new sql.Transaction(await getDbPool());
  await transaction.begin();
  try {
    const result = await run(transaction);
    await transaction.commit();
    return result;
  } catch (err) {
    // Algunos errores ya anulan la transacción en el servidor
    await transaction.rollback().catch(() => {});
    throw err;
  }
};
