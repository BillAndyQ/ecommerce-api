import { createToken } from "./environment.js";
import { resetUsers } from "./services.js";
import sql from "mssql";
import request from "supertest";
import app from "../../src/app.js";
import { getAdminPool } from "./admin.js";

// Empleados de Northwind: 2 (Fuller) dirige a todos; 5 (Buchanan) a 6, 7 y 9
export const USERS = {
  admin: { sub: "auth0|admin", role: "admin", employeeId: null },
  fuller: { sub: "auth0|fuller", role: "manager", employeeId: 2 },
  buchanan: { sub: "auth0|buchanan", role: "manager", employeeId: 5 },
  suyama: { sub: "auth0|suyama", role: "sales", employeeId: 6 },
  davolio: { sub: "auth0|davolio", role: "sales", employeeId: 1 },
} as const;

export type UserName = keyof typeof USERS;

const tokens = new Map<UserName, string>();

// Devuelve la base a los datos originales de Northwind y vincula a los usuarios
export const resetOrders = async () => {
  await resetUsers();
  const pool = await getAdminPool();
  await pool.request().batch(`
    DELETE FROM [Order Details] WHERE OrderID > 11077;
    DELETE FROM Orders WHERE OrderID > 11077;
    DELETE FROM Products WHERE ProductID > 77;
    DELETE FROM IdempotencyKeys;
  `);
  for (const { sub, employeeId } of Object.values(USERS)) {
    if (employeeId === null) continue;
    await pool.request()
      .input("sub", sql.VarChar(128), sub)
      .input("employeeId", sql.Int, employeeId)
      .query("INSERT INTO AppUsers (Auth0UserId, EmployeeID) VALUES (@sub, @employeeId)");
  }
};

export const as = (name: UserName) => {
  let token = tokens.get(name);
  if (!token) {
    token = createToken({ sub: USERS[name].sub, role: USERS[name].role });
    tokens.set(name, token);
  }
  const auth = `Bearer ${token}`;
  return {
    get: (path: string) => request(app).get(`/api/v1${path}`).set("Authorization", auth),
    post: (path: string, body?: object) =>
      request(app).post(`/api/v1${path}`).set("Authorization", auth).send(body),
    patch: (path: string, etag: string, body: object) =>
      request(app).patch(`/api/v1${path}`).set("Authorization", auth).set("If-Match", etag).send(body),
  };
};

export const createProduct = async (stock: number, price = 10, discontinued = false): Promise<number> => {
  const result = await (await getAdminPool()).request()
    .input("stock", sql.SmallInt, stock)
    .input("price", sql.Money, price)
    .input("discontinued", sql.Bit, discontinued)
    .query(`
      INSERT INTO Products (ProductName, UnitPrice, UnitsInStock, Discontinued)
      OUTPUT INSERTED.ProductID
      VALUES ('ZZ prueba', @price, @stock, @discontinued)
    `);
  return result.recordset[0].ProductID;
};

export const getStock = async (productId: number): Promise<number> => {
  const result = await (await getAdminPool()).request()
    .input("id", sql.Int, productId)
    .query("SELECT UnitsInStock FROM Products WHERE ProductID = @id");
  return result.recordset[0].UnitsInStock;
};

export const countOrders = async (): Promise<number> => {
  const result = await (await getAdminPool()).request().query("SELECT COUNT(*) AS n FROM Orders");
  return result.recordset[0].n;
};

export const orderBody = (...lines: { productId: number; quantity: number; discount?: number }[]) => ({
  customerId: "ALFKI",
  lines,
});
