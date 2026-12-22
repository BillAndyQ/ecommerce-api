import type { config as SqlConfig } from "mssql";

export interface Credentials {
  user: string;
  password: string;
}

const required = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Falta ${name} en el archivo .env (ver .env.example)`);
  return value;
};

// El que usa la API: solo tiene los permisos de db/migrations/003_api_role.sql
export const getApiCredentials = (): Credentials => ({
  user: required("DB_USER"),
  password: required("DB_PASSWORD"),
});

// Solo para preparar la base (npm run db:migrate) y las pruebas; la API no lo usa
export const getAdminCredentials = (): Credentials => ({
  user: process.env.DB_ADMIN_USER || "sa",
  password: required("DB_ADMIN_PASSWORD"),
});

export const createSqlConfig = (credentials: Credentials, database: string): SqlConfig => ({
  server: process.env.DB_SERVER ?? "localhost",
  port: Number(process.env.DB_PORT) || 1433,
  database,
  ...credentials,
  options: {
    encrypt: process.env.DB_ENCRYPT !== "false",
    trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE === "true",
  },
});

export const getDatabaseName = (): string => required("DB_DATABASE");
