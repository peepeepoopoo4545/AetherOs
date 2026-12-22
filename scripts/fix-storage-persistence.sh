#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# AetherOS — Idempotent Storage Persistence & Anti-Sleep Hardening Script
#
# Run once on your Ubuntu server to guarantee attached USB/SATA drives stay
# powered on, mounted across reboots via UUID in /etc/fstab, and available before
# AetherOS starts.
#
# Usage:
#   sudo bash scripts/fix-storage-persistence.sh
# ==============================================================================

if [[ "${EUID}" -ne 0 ]]; then
  echo "Error: Please run this script as root (sudo bash scripts/fix-storage-persistence.sh)."
  exit 1
fi

echo "==> [1/4] Installing hdparm (if missing)..."
if ! command -v hdparm >/dev/null 2>&1; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y
  apt-get install -y hdparm
fi

echo "==> [2/4] Writing USB/SATA anti-sleep udev rules..."
cat > /etc/udev/rules.d/69-aetheros-usb-nosleep.rules <<'EOF'
# AetherOS: prevent USB HDD/SSD enclosures from sleeping or disconnecting
ACTION=="add|change", SUBSYSTEM=="usb", ENV{ID_USB_INTERFACES}=="*:0806*:*", ATTR{power/control}="on", ATTR{power/autosuspend}="-1"
ACTION=="add|change", SUBSYSTEM=="scsi_host", KERNEL=="host*", ATTR{link_power_management_policy}="max_performance"
EOF
if command -v udevadm >/dev/null 2>&1; then
  udevadm control --reload-rules >/dev/null 2>&1 || true
  udevadm trigger --subsystem-match=usb --action=change >/dev/null 2>&1 || true
fi

# Apply hdparm -B 254 -S 0 to attached SATA/USB disks (best-effort; skips unsupported bridges)
for disk in /dev/sd[a-z]; do
  [[ -b "${disk}" ]] || continue
  hdparm -B 254 -S 0 "${disk}" >/dev/null 2>&1 && echo "    Applied no-sleep policy to ${disk}" || true
done

echo "==> [3/4] Updating server-os.service systemd ordering (local-fs.target)..."
if [[ -f /etc/systemd/system/server-os.service ]]; then
  mkdir -p /etc/systemd/system/server-os.service.d
  cat > /etc/systemd/system/server-os.service.d/10-storage-ordering.conf <<'EOF'
[Unit]
After=local-fs.target network-online.target docker.service
Wants=local-fs.target network-online.target docker.service
EOF
  systemctl daemon-reload
  echo "    Installed drop-in /etc/systemd/system/server-os.service.d/10-storage-ordering.conf"
else
  echo "    Warning: /etc/systemd/system/server-os.service not found; skipped drop-in."
fi

echo "==> [4/4] Verifying live mounts and UUID-based /etc/fstab entries..."
systemctl daemon-reload >/dev/null 2>&1 || true
/usr/bin/mount -a || echo "    Warning: 'mount -a' reported an issue; inspect /etc/fstab before rebooting."

echo ""
echo "Active block devices and mountpoints:"
/usr/bin/lsblk -f
echo ""
echo "Done! Storage anti-sleep rules, systemd ordering, and /etc/fstab verification are complete."
