#!/bin/sh
# Run by the nginx image's entrypoint (/docker-entrypoint.d) before nginx
# starts. Derives the live Docker bridge CIDRs so no subnet is hard-coded in
# docker-compose.yml:
#   - /etc/nginx/includes/allow-backend-only.conf: allows only the `backend`
#     network to reach the internal Neko-control relay (port 8081).
#   - /etc/nginx/includes/deny-neko.conf: blocks Neko browser containers on
#     syncspace-neko from reaching the admin consoles (3001, 5601, 9090).
set -eu

allow_backend=/etc/nginx/includes/allow-backend-only.conf
deny_neko=/etc/nginx/includes/deny-neko.conf

resolve_dev() {
    ip="$(getent hosts "$1" 2>/dev/null | awk 'NR==1{print $1}')"
    [ -n "$ip" ] || return 0
    ip -4 route get "$ip" 2>/dev/null | awk '{for (i=1; i<=NF; i++) if ($i=="dev") {print $(i+1); exit}}'
}

backend_dev="$(resolve_dev backend)"
frontend_dev="$(resolve_dev frontend)"
default_gw="$(ip -4 route show default 2>/dev/null | awk '{for (i=1; i<=NF; i++) if ($i=="via") {print $(i+1); exit}}')"

backend_cidr=""
neko_cidrs=""

while read -r cidr kw dev _rest; do
    [ "$kw" = "dev" ] && [ -n "$cidr" ] && [ -n "$dev" ] || continue
    if [ "$dev" = "$backend_dev" ]; then
        backend_cidr="$cidr"
    elif [ -n "$backend_dev" ] && [ -n "$frontend_dev" ] && [ "$dev" != "$frontend_dev" ]; then
        neko_cidrs="${neko_cidrs} ${cidr}"
    fi
done <<EOF
$(ip -4 route show scope link 2>/dev/null)
EOF

if [ -n "$backend_cidr" ]; then
    printf 'allow %s;\ndeny all;\n' "$backend_cidr" > "$allow_backend"
else
    # Fail closed if backend could not be resolved.
    printf 'deny all;\n' > "$allow_backend"
fi

: > "$deny_neko"
if [ -n "$default_gw" ]; then
    # Never block host port-mapped traffic arriving via the bridge gateway.
    printf 'allow %s;\n' "$default_gw" >> "$deny_neko"
fi
for cidr in $neko_cidrs; do
    printf 'deny %s;\n' "$cidr" >> "$deny_neko"
done

echo "$0: backend relay allow=${backend_cidr:-none}; admin deny=${neko_cidrs:-none}"
