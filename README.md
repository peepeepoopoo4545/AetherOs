# AetherOS

Self-hosted server control workspace with live system telemetry, Docker Compose app orchestration, per-app GPU passthrough, storage & SMB management, Cloudflare Tunnel support, and selectable UI themes.

## Local Development

```bash
bun install   # or npm install
cp .env.example .env
bun run dev   # starts Vite on http://localhost:3000 (mock mode enabled in dev)
```

## Scripts & Tests

- `npm run dev` — Start the Vite development server on port `3000`
- `npm run build` — Build the production frontend into `dist/`
- `npm run lint` — Type-check with TypeScript (`tsc --noEmit`)
- `npm test` — Run unit tests (`tsx --test src/utils/*.test.ts`)

## Environment Variables

| Variable | Description | Default |
| --- | --- | --- |
| `VITE_MOCK_MODE` | Use in-browser mock state (`true` for preview, `false` for live Ubuntu backend) | `true` in dev, `false` in production builds |
| `PORT` | Backend HTTP/WebSocket port | `8080` |
| `ADMIN_PASSWORD` | Optional bootstrap password; cleared automatically once hashed into `.admin-hash` | `""` (triggers First-Time Setup Wizard) |
| `APPS_BASE_DIR` | Primary directory where per-app Compose stacks and data are stored | `/opt/server-os/apps` |
| `BACKUP_BASE_DIR` | Directory for timestamped `.tar.gz` app backups | `/opt/server-os/backups` |
| `TRUST_PROXY` | Optional Express trust-proxy setting when running behind a reverse proxy (e.g. `1` or `loopback`) | `false` |
| `GITHUB_REPO` | Optional `owner/repo` used by the built-in update checker | `""` |
| `GITHUB_BRANCH` | Branch tracked by the built-in update checker | `main` |

## Ubuntu Deployment

Run the automated installer on Ubuntu Server:

```bash
sudo bash install.sh
```

On fresh installs, open `http://<server-ip>:8080` to complete the 5-step Setup Wizard (welcome tour, UI style & accent color, hostname & admin password, storage/GPU setup, optional Cloudflare Tunnel). Re-running `install.sh` preserves `apps/`, `backups/`, `.admin-hash`, `.sessions.json`, `.git-commit`, and `.env`.

### Backend Privilege Model

The `aetheros` systemd service needs host-level capabilities to manage Docker containers, mount/unmount drives, configure UFW rules, update hostname/timezone, manage Samba users, and trigger reboot/shutdown. To reduce blast radius while keeping those features functional, the systemd unit applies strict hardening (`UMask=0077`, `PrivateTmp=true`, `ProtectKernelTunables=true`, `ProtectKernelModules=true`, `ProtectControlGroups=true`, `RestrictRealtime=true`, `LockPersonality=true`, `SystemCallArchitectures=native`, and a scoped `CapabilityBoundingSet`).
