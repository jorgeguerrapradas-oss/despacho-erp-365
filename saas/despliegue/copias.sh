#!/bin/sh
# Bucle de copias diarias dentro del contenedor "copias". Hora objetivo: 02:30.
set -eu
umask 077
copia() {
  F="$(date +%Y%m%d-%H%M%S)"
  pg_dump -h db -U despacho -d despacho --format=custom --no-owner --file="/copias/bd-$F.dump"
  tar -czf "/copias/documentos-$F.tar.gz" -C /datos documentos
  ( cd /copias && sha256sum "bd-$F.dump" "documentos-$F.tar.gz" > "copia-$F.sha256" )
  find /copias -maxdepth 1 -type f \( -name 'bd-*.dump' -o -name 'documentos-*.tar.gz' -o -name 'copia-*.sha256' \) -mtime +"$RETENCION_DIAS" -delete
  echo "$(date '+%F %T') copia completada: $F"
}
[ "${1:-}" = "ahora" ] && { copia; exit 0; }
while true; do
  ahora=$(date +%s); objetivo=$(date -d "$(date +%F) 02:30" +%s 2>/dev/null || echo 0)
  [ "$objetivo" -le "$ahora" ] && objetivo=$((objetivo + 86400))
  sleep $((objetivo - ahora))
  copia || echo "$(date '+%F %T') ERROR en la copia"
done
