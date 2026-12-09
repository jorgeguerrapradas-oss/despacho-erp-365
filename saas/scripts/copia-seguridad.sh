#!/usr/bin/env bash
# Copia de seguridad del despacho: base de datos PostgreSQL + documentos.
# Uso: scripts/copia-seguridad.sh [carpeta_destino] [dias_retencion]
# Programar a diario, por ejemplo con cron:  30 2 * * * /ruta/saas/scripts/copia-seguridad.sh /copias 35
# Base legal: art. 32.1.b y c RGPD (resiliencia y capacidad de restaurar la disponibilidad y el acceso a los datos).
set -euo pipefail
cd "$(dirname "$0")/../server"
if [ -f .env ]; then set -a; . ./.env; set +a; fi
: "${DATABASE_URL:?Defina DATABASE_URL en server/.env}"
DESTINO="${1:-../copias}"
RETENCION="${2:-35}"
ALMACEN="${STORAGE_DIR:-./storage}"
FECHA="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$DESTINO"
chmod 700 "$DESTINO"

echo "→ Volcando la base de datos…"
pg_dump --format=custom --no-owner --file="$DESTINO/bd-$FECHA.dump" "$DATABASE_URL"

echo "→ Comprimiendo documentos ($ALMACEN)…"
if [ -d "$ALMACEN" ]; then tar -czf "$DESTINO/documentos-$FECHA.tar.gz" -C "$(dirname "$ALMACEN")" "$(basename "$ALMACEN")"; fi

( cd "$DESTINO" && sha256sum "bd-$FECHA.dump" $( [ -f "documentos-$FECHA.tar.gz" ] && echo "documentos-$FECHA.tar.gz" ) > "copia-$FECHA.sha256" )

echo "→ Eliminando copias de más de $RETENCION días…"
find "$DESTINO" -maxdepth 1 -type f \( -name 'bd-*.dump' -o -name 'documentos-*.tar.gz' -o -name 'copia-*.sha256' \) -mtime +"$RETENCION" -print -delete

echo "✓ Copia completada en $DESTINO ($FECHA). Guarde una copia cifrada fuera de las instalaciones."
