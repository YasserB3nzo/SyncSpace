#!/usr/bin/env bash
# Generate local development TLS files. Private keys must never be committed.
set -euo pipefail

force=false
force_ca=false
case "${1:-}" in
    '') ;;
    --force) force=true ;;
    --force-ca) force=true; force_ca=true ;;
    *) printf 'Usage: bash scripts/generate-local-certs.sh [--force|--force-ca]\n' >&2; exit 1 ;;
esac
project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cert_dir="$project_dir/infra/nginx/certs"
mkdir -p -- "$cert_dir"
# The unprivileged Nginx container must read its mounted key. Restrict the host
# directory to its owner while allowing file reads through the container mount.
chmod 700 "$cert_dir"
if [[ "$force" == false && -s "$cert_dir/ca.key" && -s "$cert_dir/ca.crt" && -s "$cert_dir/server.key" && -s "$cert_dir/server.crt" ]]; then
    printf 'Local TLS certificate already exists; keeping it.\n'
    exit 0
fi
command -v openssl >/dev/null || { printf 'Install OpenSSL to generate local TLS certificates.\n' >&2; exit 1; }
umask 077
temp_dir="$(mktemp -d "$cert_dir/.generate.XXXXXX")"
cleanup() {
    rm -rf -- "$temp_dir"
}
trap cleanup EXIT

ca_generated=false
if [[ "$force_ca" == true || ! -s "$cert_dir/ca.key" || ! -s "$cert_dir/ca.crt" ]]; then
    ca_generated=true
    ca_key="$temp_dir/ca.key"
    ca_crt="$temp_dir/ca.crt"
    cat >"$temp_dir/ca.cnf" <<'EOF'
[req]
distinguished_name = dn
x509_extensions = v3_ca
prompt = no

[dn]
CN = SyncSpace Local Development CA
O = SyncSpace local development

[v3_ca]
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid:always,issuer
basicConstraints = critical, CA:TRUE, pathlen:0
keyUsage = critical, keyCertSign, cRLSign
EOF
    openssl req -x509 -nodes -newkey rsa:3072 -sha256 -days 3650 \
        -config "$temp_dir/ca.cnf" \
        -keyout "$ca_key" -out "$ca_crt"
else
    ca_key="$cert_dir/ca.key"
    ca_crt="$cert_dir/ca.crt"
fi

cat >"$temp_dir/server.ext" <<'EOF'
authorityKeyIdentifier = keyid,issuer
subjectKeyIdentifier = hash
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = DNS:localhost, IP:127.0.0.1, IP:::1
EOF

openssl req -nodes -newkey rsa:3072 -sha256 \
    -keyout "$temp_dir/server.key" -out "$temp_dir/server.csr" \
    -subj '/CN=localhost/O=SyncSpace local development'

openssl x509 -req -sha256 -days 365 \
    -in "$temp_dir/server.csr" \
    -CA "$ca_crt" -CAkey "$ca_key" \
    -CAcreateserial -CAserial "$temp_dir/ca.srl" \
    -extfile "$temp_dir/server.ext" \
    -out "$temp_dir/server.crt"

if [[ "$ca_generated" == true ]]; then
    chmod 600 "$ca_key"
    chmod 644 "$ca_crt"
    mv -- "$ca_key" "$cert_dir/ca.key"
    mv -- "$ca_crt" "$cert_dir/ca.crt"
fi
chmod 644 "$temp_dir/server.key" "$temp_dir/server.crt"
mv -- "$temp_dir/server.key" "$cert_dir/server.key"
mv -- "$temp_dir/server.crt" "$cert_dir/server.crt"
if [[ "$ca_generated" == true ]]; then
    printf 'Generated local-only Root CA (ca.crt) and CA-signed TLS certificate (ignored by Git).\n'
else
    printf 'Rotated local-only TLS certificate signed by existing local Root CA (ignored by Git).\n'
fi
