#!/usr/bin/env bash
# Restaura una copia generada por copia-seguridad.sh. ATENCIÓN: sustituye los datos actuales.
# Uso: scripts/restaurar.sh /copias/bd-AAAAMMDD-HHMMSS.dump [/copias/documentos-AAAAMMDD-HHMMSS.tar.gz]
set -euo pipefail
cd "$(dirname "$0")/../server"
if [ -f .env ]; then set -a; . ./.env; set +a; fi
: "${DATABASE_URL:?Defina DATABASE_URL en server/.env}"
DUMP="${1:?Indique el archivo .dump}"
DOCS="${2:-}"
read -r -p "Se sustituirán la base de datos y los documentos actuales. Escriba RESTAURAR para continuar: " ok
[ "$ok" = "RESTAURAR" ] || { echo "Cancelado"; exit 1; }
pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" "$DUMP"
if [ -n "$DOCS" ]; then
  ALMACEN="${STORAGE_DIR:-./storage}"
  mkdir -p "$(dirname "$ALMACEN")"
  tar -xzf "$DOCS" -C "$(dirname "$ALMACEN")"
fi
echo "✓ Restauración completada. Compruebe el acceso y registre la prueba de restauración."
