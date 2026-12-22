
import os
import re
import time
from pathlib import Path

import pyodbc
from dotenv import load_dotenv


# ==========================================
# CONFIGURACIÓN
# ==========================================

BASE_DIR = Path(__file__).resolve().parent
SQL_FILE = BASE_DIR / "northwind.sql"

load_dotenv(BASE_DIR / ".env")


def required_env(name):
    value = os.getenv(name)
    if not value:
        raise SystemExit(f"Falta {name} en el archivo .env")
    return value


SERVER = f"{os.getenv('DB_SERVER', 'localhost')},{os.getenv('DB_PORT', '1433')}"
DATABASE = required_env("DB_DATABASE")
USERNAME = os.getenv("DB_ADMIN_USER", "sa")
PASSWORD = required_env("DB_ADMIN_PASSWORD")

DRIVER = "ODBC Driver 18 for SQL Server"


# ==========================================
# CONEXIÓN
# ==========================================

def get_connection(database="master"):
    connection_string = (
        f"DRIVER={{{DRIVER}}};"
        f"SERVER={SERVER};"
        f"DATABASE={database};"
        f"UID={USERNAME};"
        f"PWD={{{PASSWORD.replace('}', '}}')}}};"
        "Encrypt=yes;"
        "TrustServerCertificate=yes;"
        "Connection Timeout=10;"
    )

    return pyodbc.connect(connection_string, autocommit=True)


def wait_for_sql_server(max_attempts=15):
    for attempt in range(1, max_attempts + 1):
        try:
            conn = get_connection()
            conn.close()
            print("SQL Server disponible.")
            return
        except pyodbc.Error:
            print(f"Esperando SQL Server... ({attempt}/{max_attempts})")
            time.sleep(3)

    raise RuntimeError("No fue posible conectar con SQL Server.")


# ==========================================
# PROCESAMIENTO SQL
# ==========================================

def split_sql_batches(sql):
    """
    Separa los bloques SQL utilizando GO.
    También soporta GO n.
    """

    batches = []
    current_batch = []

    for line in sql.splitlines():
        match = re.match(
            r"^\s*GO(?:\s+(\d+))?\s*(?:--.*)?$",
            line,
            re.IGNORECASE
        )

        if match:
            batch = "\n".join(current_batch).strip()

            if batch:
                repetitions = int(match.group(1) or 1)
                batches.extend([batch] * repetitions)

            current_batch = []
        else:
            current_batch.append(line)

    remaining = "\n".join(current_batch).strip()

    if remaining:
        batches.append(remaining)

    return batches


# ==========================================
# BASE DE DATOS
# ==========================================

def database_exists(conn):
    cursor = conn.cursor()

    cursor.execute(
        "SELECT DB_ID(?)",
        DATABASE
    )

    return cursor.fetchone()[0] is not None


def create_database(conn):
    if database_exists(conn):
        print(f"La base de datos {DATABASE} ya existe.")
        return

    print(f"Creando base de datos {DATABASE}...")

    cursor = conn.cursor()
    cursor.execute(f"CREATE DATABASE [{DATABASE}]")

    print("Base de datos creada.")


# ==========================================
# CARGA DEL SCRIPT
# ==========================================

def execute_sql_file(conn):
    if not SQL_FILE.exists():
        raise FileNotFoundError(f"No existe: {SQL_FILE}")

    print(f"Leyendo: {SQL_FILE.name}")

    sql = SQL_FILE.read_text(encoding="utf-16")
    batches = split_sql_batches(sql)

    print(f"Bloques SQL encontrados: {len(batches)}")

    cursor = conn.cursor()

    for index, batch in enumerate(batches, start=1):
        try:
            cursor.execute(batch)

            if index % 10 == 0 or index == len(batches):
                print(f"Progreso: {index}/{len(batches)}")

        except pyodbc.Error as error:
            print(f"\nERROR en bloque {index}/{len(batches)}")
            print(f"Detalle: {error}")
            print("\nInicio del bloque:")
            print(batch[:500])
            raise

    print("\nImportación completada.")


# ==========================================
# MAIN
# ==========================================

def main():
    print("================================")
    print(" NORTHWIND SQL IMPORTER")
    print("================================")

    wait_for_sql_server()

    # Leer SQL
    sql = SQL_FILE.read_text(encoding="utf-16")

    # Detectar si el archivo crea su propia base de datos
    creates_database = re.search(
        r"\bCREATE\s+DATABASE\b",
        sql,
        re.IGNORECASE
    )

    if creates_database:
        print("El archivo contiene CREATE DATABASE.")
        conn = get_connection("master")
    else:
        conn = get_connection("master")
        create_database(conn)
        conn.close()

        conn = get_connection(DATABASE)

    try:
        execute_sql_file(conn)
    finally:
        conn.close()

    print("\nProceso finalizado.")


if __name__ == "__main__":
    main()
