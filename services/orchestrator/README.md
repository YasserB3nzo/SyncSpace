# SyncSpace Neko orchestrator

This is the local NestJS prototype for SyncSpace's Neko orchestrator. Creating a session starts a Neko Firefox container; deleting it stops the container. On startup, the app restores sessions from running containers with its Docker labels.

## Run locally

Use Node.js 22.22.3 or newer and a running Docker daemon. Pull the Neko image and create its Docker network before starting a standalone orchestrator:

```sh
cd services/orchestrator
npm ci
docker pull ghcr.io/m1k1o/neko/firefox:latest
docker network inspect syncspace-neko >/dev/null 2>&1 || docker network create syncspace-neko
DOCKER_HOST="unix:///run/user/$(id -u)/docker.sock" ORCHESTRATOR_API_TOKEN=local-dev-token npm run start:dev
```

The `DOCKER_HOST` value above is for rootless Docker; omit it if your Docker daemon uses the default socket. The API listens on port 3000 by default; set `PORT` to change it. The token above is only a local example. Use a long random token for any shared environment, keep it out of Git, and give it only to the main backend. Session creation and deletion work without Nginx; watching the browser requires the matching proxy route.

Each running session gets a random positive ID within PostgreSQL's signed 32-bit `Int` range and a unique port slot. Ports `55000–55099` are published for WebRTC over UDP, with TCP available when UDP can't connect. HTTP port 8080 stays inside the `syncspace-neko` Docker network; the matching Nginx route must forward `/neko/<sessionId>/` to the named container `syncspace-neko-<sessionId>`. The orchestrator still returns an `httpPort` slot for recovery of older sessions, but clients should use the protected room connection response's `path` instead. The creation response includes separate random owner and viewer passwords. Members can watch without Neko admin rights. Neko locks input control until the backend assigns it; the room owner can also grant control to another member. Neither role can share media or access the Neko clipboard.

The session list is reconstructed from running, labeled Docker containers when Nest restarts. Session reads and creation also remove records for containers that stopped outside the API and release their ports. This prototype expects the Docker daemon to be available at startup. Credentials appear only in the creation response; the trusted backend must save them because GET and list do not return them later.

## Local API example

All `/sessions` routes require an `x-orchestrator-token` header matching `ORCHESTRATOR_API_TOKEN`. A missing or incorrect token returns 401. With the local example token above:

```sh
curl -H 'x-orchestrator-token: local-dev-token' -X POST http://localhost:3000/sessions
curl -H 'x-orchestrator-token: local-dev-token' http://localhost:3000/sessions
```

The POST response contains `credentials.ownerPassword` and `credentials.viewerPassword` in addition to the session ID, container ID, and ports. Use those credentials only for local role testing or hand them to the trusted SyncSpace backend. Do not send either password through a public room API or put the orchestrator token in the frontend. The default Neko WebRTC address is for same-computer testing; other clients need a reachable address and a protected connection path.

## Current routes

| Request | Result |
| --- | --- |
| `POST /sessions` | Start a Neko browser and return its session details plus one-time owner and viewer credentials |
| `GET /sessions` | List sessions without credentials |
| `GET /sessions/:id` | Read one running session without credentials; return 404 if missing or 400 for an invalid ID |
| `DELETE /sessions/:id` | Stop its Neko container and delete the session (204), or return 404; already stopped containers can be deleted |
| `GET /docker/health` | Ping the local Docker daemon |

Run `npm run build`, `npm test`, and `npm run test:e2e` to verify the prototype. Docker health requires access to a Docker socket; the automated session tests use a mock and do not create containers.

## Run with Compose

The backend reaches the orchestrator at `orchestrator:3100` inside Docker; there is no host port for the session API. Vault generates `ORCHESTRATOR_API_TOKEN` and supplies the same value to both services; it does not come from `.env`. The backend stores the Neko session and returns `path`, `role`, and a member-specific Neko token from `GET /rooms/:id/neko-connection` when token login is available, with the matching role password as a fallback. The HTTPS Nginx route and the `syncspace-neko` network must be deployed together with this change. Docker Compose connects only the socket proxy to the host Docker socket; the orchestrator reaches Docker through that proxy. Sessions created with the earlier HTTP port range can still be found and stopped after an orchestrator restart.

Neko needs an address that viewers can reach for WebRTC media. With `make`, an empty `NEKO_WEBRTC_NAT1TO1` lets `scripts/neko-host-ip.sh` select this machine's IPv4 address. Direct `docker compose` defaults to `127.0.0.1`. If automatic detection chooses an unreachable address, such as with some Windows and WSL networking setups, set the WSL IPv4 address explicitly before starting:

```sh
export NEKO_WEBRTC_NAT1TO1="$(ip -4 -o addr show dev eth0 | awk '{print $4}' | cut -d/ -f1)"
```

Recreate an existing Neko session after changing that value. The WSL address can change after a restart. Other viewers need an address they can reach and a protected HTTP connection path. Neko's UDP port must also be reachable for WebRTC.
