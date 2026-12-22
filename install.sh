#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# AetherOS — Automated Ubuntu Server Setup & Boot Script
# Installs Node.js v22 LTS, Docker + Compose, NVIDIA Container Toolkit (if GPU
# detected), compiles the React UI, configures systemd, and launches on port 8080.
# ==============================================================================

INSTALL_DIR="/opt/server-os"
APPS_DIR="${INSTALL_DIR}/apps"
SERVICE_FILE="/etc/systemd/system/server-os.service"
SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Error: Please run this installer as root (e.g. sudo ./install.sh)."
  exit 1
fi

echo "==> [1/6] Installing prerequisite system packages..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl ca-certificates gnupg lsb-release pciutils openssl rsync build-essential python3 samba hdparm

# ------------------------------------------------------------------------------
# 1. Install Node.js v22 LTS via NodeSource if missing or < v22
# ------------------------------------------------------------------------------
NEED_NODE=true
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -v | sed -E 's/^v([0-9]+).*/\1/')"
  if [[ "${NODE_MAJOR}" -ge 22 ]]; then
    NEED_NODE=false
    echo "    Node.js $(node -v) already installed."
  fi
fi

if [[ "${NEED_NODE}" == "true" ]]; then
  echo "==> [2/6] Installing Node.js v22 LTS via NodeSource..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
else
  echo "==> [2/6] Node.js v22+ check passed."
fi

# ------------------------------------------------------------------------------
# 2. Install Docker Engine & Docker Compose plugin if missing
# ------------------------------------------------------------------------------
if ! command -v docker >/dev/null 2>&1; then
  echo "==> [3/6] Installing Docker Engine and Docker Compose plugin..."
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc

  ARCH="$(dpkg --print-architecture)"
  CODENAME="$(. /etc/os-release && echo "${VERSION_CODENAME}")"
  echo \
    "deb [arch=${ARCH} signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
    ${CODENAME} stable" > /etc/apt/sources.list.d/docker.list

  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  systemctl enable --now docker
else
  echo "==> [3/6] Docker already installed ($(docker --version))."
  systemctl enable --now docker || true
fi

# ------------------------------------------------------------------------------
# 3. Detect GPU & Configure NVIDIA Container Toolkit if NVIDIA GPU is present
# ------------------------------------------------------------------------------
GPU_STATUS="CPU-only (no hardware GPU detected)"
if lspci | grep -qi nvidia; then
  echo "==> [4/6] NVIDIA GPU detected! Installing NVIDIA Container Toolkit..."
  curl -fsSL https://nvidia.github.io/libnvidia-container/gpgkey | \
    gpg --dearmor --yes -o /usr/share/keyrings/nvidia-container-toolkit-keyring.gpg
  curl -s -L https://nvidia.github.io/libnvidia-container/stable/deb/nvidia-container-toolkit.list | \
    sed 's#deb https://#deb [signed-by=/usr/share/keyrings/nvidia-container-toolkit-keyring.gpg] https://#g' | \
    tee /etc/apt/sources.list.d/nvidia-container-toolkit.list >/dev/null

  apt-get update -y
  apt-get install -y nvidia-container-toolkit
  nvidia-ctk runtime configure --runtime=docker
  systemctl restart docker

  if command -v nvidia-smi >/dev/null 2>&1; then
    GPU_NAME="$(nvidia-smi --query-gpu=name --format=csv,noheader | head -n 1 || echo 'NVIDIA GPU')"
    GPU_STATUS="NVIDIA GPU enabled (${GPU_NAME} + nvidia-container-toolkit configured)"
  else
    GPU_STATUS="NVIDIA hardware detected (nvidia-container-toolkit configured; ensure host NVIDIA driver is loaded)"
  fi
elif [[ -d /dev/dri ]]; then
  echo "==> [4/6] /dev/dri render device detected (Intel/AMD iGPU passthrough ready)."
  GPU_STATUS="Intel/AMD iGPU ready (/dev/dri passthrough available)"
else
  echo "==> [4/6] No NVIDIA or /dev/dri GPU detected. Continuing in CPU-only mode."
fi

# ------------------------------------------------------------------------------
# 4. Deploy Project to /opt/server-os, Install Dependencies, & Build React UI
# ------------------------------------------------------------------------------
echo "==> [5/6] Copying project to ${INSTALL_DIR} and building frontend..."
BACKUP_DIR="${INSTALL_DIR}/backups"
mkdir -p "${INSTALL_DIR}" "${APPS_DIR}" "${BACKUP_DIR}"

# Capture existing version before rsync so the UI can show What's New after an upgrade
WAS_EXISTING_INSTALL=false
PREV_VERSION=""
if [[ -f "${INSTALL_DIR}/.admin-hash" ]] || [[ -f "${INSTALL_DIR}/settings.json" ]]; then
  WAS_EXISTING_INSTALL=true
fi
if [[ -f "${INSTALL_DIR}/package.json" ]] && command -v node >/dev/null 2>&1; then
  PREV_VERSION="$(node -e "try{console.log(require('${INSTALL_DIR}/package.json').version||'')}catch{}" 2>/dev/null || echo '')"
fi

rsync -a --delete \
  --exclude node_modules \
  --exclude backend/node_modules \
  --exclude dist \
  --exclude .git \
  --exclude .git-commit \
  --exclude .just-updated \
  --exclude .playwright-cli \
  --exclude .env \
  --exclude .admin-hash \
  --exclude .sessions.json \
  --exclude .devices.json \
  --exclude app-overrides.json \
  --exclude settings.json \
  --exclude apps \
  --exclude backups \
  "${SOURCE_DIR}/" "${INSTALL_DIR}/"

if [[ "${WAS_EXISTING_INSTALL}" == "true" ]] && [[ -f "${INSTALL_DIR}/package.json" ]] && command -v node >/dev/null 2>&1; then
  NEW_VERSION="$(node -e "try{console.log(require('${INSTALL_DIR}/package.json').version||'')}catch{}" 2>/dev/null || echo '')"
  if [[ -n "${NEW_VERSION}" ]] && [[ "${PREV_VERSION}" != "${NEW_VERSION}" ]]; then
    PREV_V="${PREV_VERSION}" NEW_V="${NEW_VERSION}" node -e "const fs=require('fs');fs.writeFileSync('${INSTALL_DIR}/.just-updated', JSON.stringify({fromVersion:process.env.PREV_V||'',toVersion:process.env.NEW_V,updatedAt:new Date().toISOString()},null,2)+'\n',{mode:0o600});" || true
  fi
fi

# Record initial commit SHA and origin repo slug for GitHub auto-update checks
INITIAL_COMMIT="initial"
DETECTED_GITHUB_REPO=""
if command -v git >/dev/null 2>&1 && [[ -d "${SOURCE_DIR}/.git" ]]; then
  INITIAL_COMMIT="$(git -C "${SOURCE_DIR}" rev-parse HEAD 2>/dev/null || echo 'initial')"
  ORIGIN_URL="$(git -C "${SOURCE_DIR}" remote get-url origin 2>/dev/null || echo '')"
  if [[ "${ORIGIN_URL}" =~ github\.com[:/]([^/]+/[^/.]+)(\.git)?$ ]]; then
    DETECTED_GITHUB_REPO="${BASH_REMATCH[1]}"
  fi
fi
if [[ ! -f "${INSTALL_DIR}/.git-commit" ]] || [[ "${INITIAL_COMMIT}" != "initial" ]]; then
  echo "${INITIAL_COMMIT}" > "${INSTALL_DIR}/.git-commit"
fi

cd "${INSTALL_DIR}"
if command -v bun >/dev/null 2>&1 && [[ -f "${INSTALL_DIR}/bun.lock" ]]; then
  bun install --frozen-lockfile || npm install || npm install --legacy-peer-deps
elif [[ -f "${INSTALL_DIR}/package-lock.json" ]]; then
  npm ci || npm install --legacy-peer-deps
else
  npm install || npm install --legacy-peer-deps
fi
if [[ -f "${INSTALL_DIR}/backend/package.json" ]]; then
  npm install --prefix "${INSTALL_DIR}/backend" --omit=dev --no-audit --no-fund
fi

VITE_MOCK_MODE=false npm run build

# Generate persistent .env if not already present (leaving ADMIN_PASSWORD blank for Setup Wizard)
ENV_FILE="${INSTALL_DIR}/.env"
HASH_FILE="${INSTALL_DIR}/.admin-hash"
if [[ -f "${ENV_FILE}" ]]; then
  if [[ -s "${HASH_FILE}" ]]; then
    chmod 600 "${HASH_FILE}"
    ADMIN_SETUP_STATUS="Preserved (existing admin password hash kept)"
  elif grep -qE '^ADMIN_PASSWORD=.+' "${ENV_FILE}"; then
    ADMIN_SETUP_STATUS="Preserved (existing admin password kept)"
  else
    ADMIN_SETUP_STATUS="Pending — complete the First-Time Setup Wizard in your browser"
  fi
else
  SESSION_SECRET="$(openssl rand -hex 32)"
  cat > "${ENV_FILE}" <<EOF
PORT=8080
VITE_MOCK_MODE=false
APPS_BASE_DIR=${APPS_DIR}
BACKUP_BASE_DIR=${BACKUP_DIR}
ADMIN_PASSWORD=
SESSION_SECRET=${SESSION_SECRET}
GITHUB_REPO=${DETECTED_GITHUB_REPO}
GITHUB_BRANCH=main
EOF
  chmod 600 "${ENV_FILE}"
  if [[ -s "${HASH_FILE}" ]]; then
    chmod 600 "${HASH_FILE}"
    ADMIN_SETUP_STATUS="Preserved (existing admin password hash kept)"
  else
    ADMIN_SETUP_STATUS="Pending — complete the First-Time Setup Wizard in your browser"
  fi
fi

# ------------------------------------------------------------------------------
# 5. Create and Enable systemd Service
# ------------------------------------------------------------------------------
echo "==> [6/6] Configuring systemd service (${SERVICE_FILE})..."
NODE_BIN="$(command -v node)"
# Disable USB autosuspend for external storage enclosures (usb-storage / uas)
cat > /etc/udev/rules.d/69-aetheros-usb-nosleep.rules <<'EOF'
# AetherOS: prevent USB HDD/SSD enclosures from sleeping or disconnecting
ACTION=="add|change", SUBSYSTEM=="usb", ENV{ID_USB_INTERFACES}=="*:0806*:*", ATTR{power/control}="on", ATTR{power/autosuspend}="-1"
ACTION=="add|change", SUBSYSTEM=="scsi_host", KERNEL=="host*", ATTR{link_power_management_policy}="max_performance"
EOF
if command -v udevadm >/dev/null 2>&1; then
  udevadm control --reload-rules >/dev/null 2>&1 || true
fi

# Configure hdparm anti-spindown defaults for rotational SATA/USB drives (best-effort)
if [[ -f /etc/hdparm.conf ]] && ! grep -q "AETHEROS_NO_SLEEP" /etc/hdparm.conf 2>/dev/null; then
  cat >> /etc/hdparm.conf <<'EOF'

# AETHEROS_NO_SLEEP: keep attached storage drives responsive (no idle spindown)
# Per-drive tuning can also be applied via scripts/fix-storage-persistence.sh
EOF
fi

cat > "${SERVICE_FILE}" <<EOF
[Unit]
Description=AetherOS Web Server Operating System
After=local-fs.target network-online.target docker.service
Wants=local-fs.target network-online.target docker.service

[Service]
Type=simple
User=root
WorkingDirectory=${INSTALL_DIR}
EnvironmentFile=${ENV_FILE}
ExecStart=${NODE_BIN} ${INSTALL_DIR}/backend/server.js
Restart=always
RestartSec=5
UMask=0077
PrivateTmp=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictRealtime=true
LockPersonality=true
SystemCallArchitectures=native
CapabilityBoundingSet=CAP_DAC_OVERRIDE CAP_CHOWN CAP_FOWNER CAP_SETUID CAP_SETGID CAP_SYS_ADMIN CAP_NET_ADMIN CAP_NET_BIND_SERVICE CAP_SYS_BOOT CAP_AUDIT_WRITE CAP_KILL
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable server-os
systemctl restart server-os

SERVER_IP="$(hostname -I | awk '{print $1}')"
if [[ -z "${SERVER_IP}" ]]; then
  SERVER_IP="localhost"
fi

echo ""
echo "=============================================================================="
echo "  AetherOS Installation Complete"
echo "=============================================================================="
echo "  Local Access URL : http://${SERVER_IP}:8080"
echo "  GPU Status       : ${GPU_STATUS}"
echo "  Admin Setup      : ${ADMIN_SETUP_STATUS}"
echo "  Service Status   : systemctl status server-os"
echo "=============================================================================="
