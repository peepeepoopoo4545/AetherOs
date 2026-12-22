#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# AetherOS — Idempotent Samba (SMB) Physical Drive Setup & Windows 11 Helper
#
# Usage:
#   sudo bash scripts/setup-samba-drive.sh <device> <mount_point> [share_name]
# Example:
#   sudo bash scripts/setup-samba-drive.sh /dev/sdb1 /mnt/1tb-hdd 1tb-hdd
#
# Enforces all 5 safety & persistence guarantees:
#   1. Verifies live mount status via `lsblk -f` / `mountpoint -q` and refuses to
#      share an unmounted directory sitting on the OS root disk.
#   2. Persists the physical drive in /etc/fstab strictly by filesystem UUID
#      with `defaults,nofail,x-systemd.device-timeout=10s`.
#   3. Applies `chown -R aether:aether` and `2775`/`0664` modes strictly AFTER
#      confirming the physical drive is mounted.
#   4. Configures /etc/samba/smb.conf with `valid users = aether`,
#      `force user = aether`, and `force group = aether`, validates via
#      `testparm -s`, opens UFW Samba if UFW is active, and restarts smbd/nmbd.
#   5. Interactively prompts `sudo smbpasswd -a aether` and prints the exact
#      Windows 11 `net use` command to map the share.
# ==============================================================================

if [[ "${EUID}" -ne 0 ]]; then
  echo "Error: Run this script with sudo (e.g. sudo bash scripts/setup-samba-drive.sh /dev/sdb1 /mnt/1tb-hdd 1tb-hdd)."
  exit 1
fi

DEVICE="${1:-}"
MOUNT_POINT="${2:-}"
SHARE_NAME="${3:-}"

if [[ -z "${DEVICE}" || -z "${MOUNT_POINT}" ]]; then
  echo "Connected block devices (lsblk -f):"
  /usr/bin/lsblk -f
  echo ""
  echo "Usage: sudo bash scripts/setup-samba-drive.sh <device> <mount_point> [share_name]"
  echo "Example: sudo bash scripts/setup-samba-drive.sh /dev/sdb1 /mnt/1tb-hdd 1tb-hdd"
  exit 1
fi

if [[ -z "${SHARE_NAME}" ]]; then
  SHARE_NAME="$(basename "${MOUNT_POINT}")"
fi

if [[ ! "${DEVICE}" =~ ^/dev/[A-Za-z0-9/_-]+$ ]]; then
  echo "Error: Invalid block device path '${DEVICE}'."
  exit 1
fi

if [[ ! "${MOUNT_POINT}" =~ ^/(mnt|media)/[A-Za-z0-9._-]+$ ]]; then
  echo "Error: Mount point must be a direct subfolder under /mnt or /media (got '${MOUNT_POINT}')."
  exit 1
fi

if [[ ! "${SHARE_NAME}" =~ ^[A-Za-z0-9_-]{1,32}$ ]]; then
  echo "Error: Share name must be 1-32 letters, numbers, hyphens, or underscores (got '${SHARE_NAME}')."
  exit 1
fi

if [[ ! -b "${DEVICE}" ]]; then
  echo "Error: Block device '${DEVICE}' does not exist."
  /usr/bin/lsblk -f
  exit 1
fi

echo "==> [1/5] Inspecting physical drive '${DEVICE}' with lsblk..."
/usr/bin/lsblk -f "${DEVICE}"

UUID="$(/usr/bin/lsblk -no UUID "${DEVICE}" | head -n 1 | tr -d '[:space:]')"
FSTYPE="$(/usr/bin/lsblk -no FSTYPE "${DEVICE}" | head -n 1 | tr -d '[:space:]')"

if [[ -z "${UUID}" ]]; then
  echo "Error: Could not determine filesystem UUID for '${DEVICE}'. Format the partition first."
  exit 1
fi
if [[ -z "${FSTYPE}" ]]; then
  FSTYPE="auto"
fi

ROOT_DEV="$(stat -c %d /)"
mkdir -p "${MOUNT_POINT}"
chmod 0755 "${MOUNT_POINT}"

if /usr/bin/mountpoint -q "${MOUNT_POINT}"; then
  echo "    '${MOUNT_POINT}' is already an active mountpoint."
else
  echo "==> [2/5] Mounting UUID=${UUID} at ${MOUNT_POINT}..."
  /usr/bin/mount "UUID=${UUID}" "${MOUNT_POINT}" || /usr/bin/mount "${DEVICE}" "${MOUNT_POINT}"
fi

# Double-check the target is NOT sitting on the OS root disk
if ! /usr/bin/mountpoint -q "${MOUNT_POINT}"; then
  echo "Error: '${MOUNT_POINT}' is still NOT mounted. Refusing to continue so we never share the OS root disk."
  exit 1
fi

MOUNT_DEV="$(stat -c %d "${MOUNT_POINT}")"
if [[ "${MOUNT_DEV}" == "${ROOT_DEV}" ]]; then
  echo "Error: '${MOUNT_POINT}' resolves to the OS root disk (same device ID as /). Aborting."
  exit 1
fi

# Persist UUID entry in /etc/fstab (idempotent)
FSTAB_LINE="UUID=${UUID} ${MOUNT_POINT} ${FSTYPE} defaults,nofail,x-systemd.device-timeout=10s 0 2"
if [[ ! -f /etc/fstab.aetheros.bak ]]; then
  cp -p /etc/fstab /etc/fstab.aetheros.bak
fi

TMP_FSTAB="$(mktemp)"
grep -vE "^[[:space:]]*UUID=${UUID}[[:space:]]+" /etc/fstab | \
  awk -v mp="${MOUNT_POINT}" '($1 ~ /^#/ || $2 != mp) { print }' > "${TMP_FSTAB}"
echo "${FSTAB_LINE}" >> "${TMP_FSTAB}"
chmod 0644 "${TMP_FSTAB}"
mv "${TMP_FSTAB}" /etc/fstab
systemctl daemon-reload
echo "    Persisted in /etc/fstab: ${FSTAB_LINE}"

# Ensure dedicated non-login aether account exists
if ! id aether >/dev/null 2>&1; then
  useradd -M -s /usr/sbin/nologin aether
fi

echo "==> [3/5] Applying ownership & permissions strictly AFTER mount..."
case "${FSTYPE,,}" in
  ext2|ext3|ext4|xfs|btrfs|f2fs|zfs)
    chown -R aether:aether "${MOUNT_POINT}"
    find "${MOUNT_POINT}" -type d -exec chmod 2775 {} +
    find "${MOUNT_POINT}" -type f -exec chmod 0664 {} +
    echo "    Applied aether:aether (dirs 2775, files 0664) on ${FSTYPE} volume."
    ;;
  *)
    echo "    Note: ${FSTYPE} is non-POSIX; skipping chown/chmod (Samba force user/group will govern access)."
    ;;
esac

echo "==> [4/5] Updating /etc/samba/smb.conf and restarting smbd/nmbd..."
if ! command -v smbd >/dev/null 2>&1; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y
  apt-get install -y samba
fi

SMB_CONF="/etc/samba/smb.conf"
if [[ ! -f "${SMB_CONF}" ]]; then
  cat > "${SMB_CONF}" <<'EOF'
[global]
   workgroup = WORKGROUP
   server min protocol = SMB2
   disable netbios = no
EOF
fi

cp -p "${SMB_CONF}" "${SMB_CONF}.aetheros.bak"
TMP_SMB="$(mktemp)"
awk -v start="# --- AETHEROS_SHARE_START:${SHARE_NAME} ---" \
    -v end="# --- AETHEROS_SHARE_END:${SHARE_NAME} ---" '
  $0 == start { skip=1; next }
  $0 == end { skip=0; next }
  !skip { print }
' "${SMB_CONF}" > "${TMP_SMB}"

cat >> "${TMP_SMB}" <<EOF

# --- AETHEROS_SHARE_START:${SHARE_NAME} ---
[${SHARE_NAME}]
   comment = AetherOS share (${SHARE_NAME})
   path = ${MOUNT_POINT}
   available = yes
   browseable = yes
   writable = yes
   read only = no
   guest ok = no
   valid users = aether
   force user = aether
   force group = aether
   create mask = 0664
   force create mode = 0664
   directory mask = 0775
   force directory mode = 0775
# --- AETHEROS_SHARE_END:${SHARE_NAME} ---
EOF

chmod 0644 "${TMP_SMB}"
/usr/bin/testparm -s "${TMP_SMB}" >/dev/null
mv "${TMP_SMB}" "${SMB_CONF}"
chmod 0644 "${SMB_CONF}"

if command -v ufw >/dev/null 2>&1 && ufw status | grep -qi "Status: active"; then
  ufw allow Samba >/dev/null || true
  echo "    Allowed Samba through active UFW firewall."
fi

systemctl enable smbd nmbd >/dev/null 2>&1 || true
systemctl restart smbd nmbd

echo "==> [5/5] Setting interactive Samba password for user 'aether'..."
echo "Enter the SMB password you will use from Windows 11 (user: aether):"
smbpasswd -a aether
smbpasswd -e aether

SERVER_IP="$(hostname -I | awk '{for (i=1;i<=NF;i++) if ($i !~ /^(127\.|172\.1[7-9]\.|172\.2[0-9]\.|172\.3[0-1]\.)/) {print $i; exit}}')"
if [[ -z "${SERVER_IP}" ]]; then
  SERVER_IP="$(hostname -I | awk '{print $1}')"
fi

echo ""
echo "=============================================================================="
echo "  Samba Share Ready!"
echo "=============================================================================="
echo "  Drive      : ${DEVICE} (UUID=${UUID}, ${FSTYPE})"
echo "  Mounted At : ${MOUNT_POINT} (persisted in /etc/fstab)"
echo "  UNC Path   : \\\\${SERVER_IP}\\${SHARE_NAME}"
echo "  Username   : aether"
echo ""
echo "  Map on Windows 11 (Command Prompt / PowerShell):"
echo "    net use Z: \\\\${SERVER_IP}\\${SHARE_NAME} /user:aether * /persistent:yes"
echo "=============================================================================="
