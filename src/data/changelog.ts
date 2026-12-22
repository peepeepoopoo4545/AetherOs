export type ChangelogCategory = 'feature' | 'improvement' | 'fix' | 'security';

export interface ChangelogEntry {
  category: ChangelogCategory;
  title: string;
  description: string;
  tag?: string;
}

export interface ReleaseNote {
  version: string;
  releaseDate: string;
  title: string;
  codename: string;
  summary: string;
  highlights: string[];
  entries: ChangelogEntry[];
}

export const CURRENT_APP_VERSION = '1.6.3';

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: '1.6.3',
    releaseDate: '2026-12-22',
    title: 'Anchor — Persistent UUID Mounts, GPU Pre-Flight & Safe SMB Setup',
    codename: 'Anchor',
    summary:
      'AetherOS V1.6.3 "Anchor" fixes drives appearing unmounted after navigating back or rebooting by querying live kernel mounts and persisting UUID entries in /etc/fstab, eliminates dracut/initramfs GPU driver failures with pre-flight container/kernel checks and one-click package repair, and hardens Samba share creation so unmounted OS root directories are never shared by mistake.',
    highlights: [
      'Live kernel mount detection combining /usr/bin/lsblk with /proc/mounts (zero caching) and persistent UUID /etc/fstab entries across reboots',
      'USB/SATA anti-sleep udev rules, hdparm tuning, and local-fs.target systemd ordering in install.sh and scripts/fix-storage-persistence.sh',
      'GPU driver pre-flight checks for containers/WSL, missing /lib/modules/<kernel>, orphaned /boot entries, automatic dpkg recovery, and a "Repair Broken Packages" button',
      'Authenticated SMB shares now emit force group = aether, block sharing unmounted /mnt/* folders on the OS root disk, and include scripts/setup-samba-drive.sh for Windows 11 mapping',
    ],
    entries: [
      {
        category: 'fix',
        title: 'Live Kernel Mounts & Persistent UUID /etc/fstab Mounting',
        description:
          'Rebuilt /api/drives to query /usr/bin/lsblk with UUID/FSAVAIL/FSUSE%/MOUNTPOINTS merged directly with live /proc/mounts on every request (no-store). /api/drives/mount and /api/drives/format now mount by UUID, verify with mountpoint -q, persist defaults,nofail,x-systemd.device-timeout=10s entries in /etc/fstab, and run systemctl daemon-reload. FileExplorerModal preserves loaded drives on transient errors and displays fstab UUID status badges.',
        tag: 'Storage',
      },
      {
        category: 'improvement',
        title: 'Storage Persistence & Anti-Sleep Hardening',
        description:
          'Updated server-os.service in install.sh with After=/Wants=local-fs.target, added hdparm alongside samba, wrote USB autosuspend disable udev rules (/etc/udev/rules.d/69-aetheros-usb-nosleep.rules), and included an idempotent scripts/fix-storage-persistence.sh helper.',
        tag: 'Storage',
      },
      {
        category: 'fix',
        title: 'GPU Driver Pre-Flight Checks, dracut Recovery & Package Repair',
        description:
          'Prevents apt-get exit code 100 failures during NVIDIA/AMD/Intel driver installs by detecting container/WSL environments (skipping kernel drivers and initramfs rebuilds, with optional user-space nvidia-utils install), verifying /lib/modules/$(uname -r), cleaning orphaned /boot kernel images, running dpkg --configure -a before and after failures, and surfacing exact failed command + stderr excerpts alongside a new Repair Broken Packages button (/api/gpu/drivers/repair).',
        tag: 'Hardware',
      },
      {
        category: 'security',
        title: 'Root-Disk SMB Share Guard, force group & Windows 11 Setup Script',
        description:
          'Authenticated SMB shares now emit force group = aether alongside valid users and force user. POST /api/shares refuses to share unmounted /mnt/* or /media/* folders sitting on the OS root disk. Added idempotent scripts/setup-samba-drive.sh to verify mounts, write UUID fstab entries, apply post-mount 2775/0664 permissions, configure Samba/UFW, prompt smbpasswd interactively, and print the exact Windows 11 net use command.',
        tag: 'Storage',
      },
    ],
  },
  {
    version: '1.6.2',
    releaseDate: '2026-12-21',
    title: 'Harbor — SMB Reliability, Clean Drive Manager & Wipe/Mount',
    codename: 'Harbor',
    summary:
      'AetherOS V1.6.2 "Harbor" fixes Samba/SMB share discovery and connectivity from Windows/macOS/Linux PCs, declutters the Drive Manager by hiding system mounts and OS partitions by default, and adds a safeguarded Wipe, Repartition & Mount workflow for data drives.',
    highlights: [
      'Fixed SMB/Samba sharing: SMB2+ global defaults, guest mapping, valid/force user rules, nmbd discovery, UFW firewall opening, and live modal diagnostics',
      'Added one-click "Fix & Restart Samba" repair action for existing shares in the SMB modal',
      'Hidden system mounts and OS partitions (/dev/loop*, /boot, /boot/efi, /, swap, /dev/sda3, LVM2_member) by default with an eye-icon toggle',
      'Added Wipe, Repartition & Mount next to drives with typed confirmation, live mount-tree protection, and ext4/GPT formatting',
    ],
    entries: [
      {
        category: 'fix',
        title: 'SMB / Samba Share Discovery, Firewall & Auth Fixes',
        description:
          'Automatically ensures [global] Samba defaults (workgroup = WORKGROUP, server min protocol = SMB2, disable netbios = no, and map to guest = bad user for guest shares), emits explicit available/writable/public or valid users/force user = aether directives, enables the aether Samba account, restarts nmbd alongside smbd, and opens Samba ports (445/tcp, 139/tcp, 137-138/udp) in UFW when active.',
        tag: 'Storage',
      },
      {
        category: 'feature',
        title: 'Live SMB Diagnostics & One-Click Repair',
        description:
          'The Network Share (SMB) modal now displays live health indicators for smbd, nmbd, Firewall (445/tcp), and the aether Samba user, warns when a Samba password is missing, and includes a Fix & Restart Samba button (/api/shares/repair) to upgrade existing shares.',
        tag: 'Storage',
      },
      {
        category: 'improvement',
        title: 'Clean Drive Manager with Hidden System Mounts Toggle',
        description:
          'Automatically hides loop/snap/squashfs mounts, /boot, /boot/efi, /, swap, small EFI partitions, parent disk containers, /dev/sda3 (default Ubuntu Server OS partition), and unmounted LVM2_member volumes by default. Use the eye-icon toggle to reveal them with locked system badges.',
        tag: 'Storage',
      },
      {
        category: 'feature',
        title: 'Safeguarded Wipe, Repartition & Mount Workflow',
        description:
          'Added a Wipe & Mount button next to eligible drives that creates a fresh GPT partition table, formats ext4/xfs/btrfs/exfat, and mounts the drive cleanly behind a typed confirmation dialog, live lsblk subtree protection, and a format mutex lock.',
        tag: 'Storage',
      },
    ],
  },
  {
    version: '1.6.1',
    releaseDate: '2026-12-21',
    title: 'Orbit — App Folders, Static IP Control & Tether Polish',
    codename: 'Orbit',
    summary:
      'AetherOS V1.6.1 "Orbit" introduces drag-and-drop app folders to keep large server stacks tidy, DHCP and static/reserved IP switching with Netplan rollback safety, native-Android-friendly Tether pairing upgrades, and a Crafty Controller volume permission fix.',
    highlights: [
      'Named app folders with drag-and-drop organization, mini icon previews, accent dots, and keyboard/touch Move menus',
      'Switch between DHCP and Static / Reserved IP addresses in Settings → Network & Firewall with Netplan rollback',
      'Native Android Tether upgrades: persistent serverId, admin/readonly token scopes, /api/auth/me, and /api/mobile/summary',
      'Fixed Crafty Controller installs by adding the missing /crafty/import mount and repairing 1000:0 bind-mount permissions',
    ],
    entries: [
      {
        category: 'feature',
        title: 'Drag-and-Drop App Folders & Organization',
        description:
          'Create named folders with accent color swatches, drag app cards directly into folders (or drag back out inside a folder view), rename or delete folders safely without uninstalling containers, and move apps on touch or keyboard via the card folder menu. Folders persist in localStorage and sync across devices via /api/settings/folders.',
        tag: 'UI',
      },
      {
        category: 'feature',
        title: 'DHCP & Static / Reserved IP Switching',
        description:
          'Added IP configuration inside Settings → Network & Firewall to toggle physical interfaces between automatic DHCP and static IPv4 settings (address, subnet mask, gateway, DNS) backed by Netplan v2 drop-ins (/etc/netplan/99-aetheros-network.yaml) with validation and automatic rollback.',
        tag: 'Network',
      },
      {
        category: 'feature',
        title: 'Native Android Tether Pairing Enhancements',
        description:
          'Added a persistent serverId UUID exposed in GET /api/health and QR pairing payloads, optional "admin" | "readonly" device token scopes enforced on REST and WebSocket terminal, GET /api/auth/me, lightweight GET /api/mobile/summary for home-screen widgets, absent-Origin WebSocket auth for native clients, and copyable Token / Pairing JSON fallbacks.',
        tag: 'Mobile',
      },
      {
        category: 'fix',
        title: 'Crafty Controller Mount & Bind Permission Fix',
        description:
          'Added the missing /crafty/import host bind mount to the Crafty Controller catalog template and introduced automatic 1000:0 / 2775/664 ownership and permission repair inside managed appdata directories during install.',
        tag: 'Apps',
      },
    ],
  },
  {
    version: '1.6.0',
    releaseDate: '2026-12-20',
    title: 'Tether — Mobile Pairing, Alerts & PWA Readiness',
    codename: 'Tether',
    summary:
      'AetherOS V1.6.0 "Tether" connects your phone or companion app securely with scannable QR device pairing, revocable hashed tokens, push webhook/ntfy alerts, an installable PWA shell, and touch-friendly mobile controls including a soft-key terminal toolbar.',
    highlights: [
      'Scannable QR pairing with customizable Local LAN & Remote Tunnel URLs and revocable device tokens',
      'Mobile push webhook & ntfy alert hooks for crashes, thermals, disk space, backups, and updates',
      'Installable PWA manifest, icons, safe offline banner, and mobile-first responsive touch controls',
      'Mobile Terminal soft-key toolbar (ESC, TAB, CTRL, arrows, Ctrl+C/D, Paste) and font scaling',
    ],
    entries: [
      {
        category: 'feature',
        title: 'Paired Device Tokens & QR Code Pairing',
        description:
          'Create named, revocable device tokens under Settings → Security and scan a QR code containing your Local LAN URL, Remote Tunnel URL, and one-time token so your companion app connects at home or away without typing passwords.',
        tag: 'Mobile',
      },
      {
        category: 'security',
        title: 'Hashed Token Storage & Instant Revocation',
        description:
          'Device tokens are generated with 32 bytes of cryptographic randomness, stored strictly as SHA-256 hashes in a 0600 file excluded from updates, verified in constant time, and immediately terminate live REST and WebSocket terminal sessions when revoked.',
        tag: 'Security',
      },
      {
        category: 'feature',
        title: 'Push Webhook & ntfy Alert Readiness',
        description:
          'Configure push webhooks or ntfy endpoints under Settings → Notifications with event toggles, thermal and disk thresholds, delivery history, and test alerts. Private LAN targets require explicit admin opt-in while cloud metadata addresses stay blocked.',
        tag: 'Alerts',
      },
      {
        category: 'feature',
        title: 'Installable PWA & Mobile Soft-Key Terminal',
        description:
          'Added a standalone web app manifest, PNG icons, safe static-only service worker, offline indicator, safe-area inset spacing, 44px touch confirmation dialogs, and a mobile terminal toolbar with sticky CTRL, arrow keys, paste, and font sizing.',
        tag: 'PWA',
      },
    ],
  },
  {
    version: '1.5.3',
    releaseDate: '2026-12-20',
    title: 'Clear Skies — Reliability, Security & Desktop Polish',
    codename: 'Clear Skies',
    summary:
      'AetherOS V1.5.3 "Clear Skies" unifies app directories across install, backup, restore, and uninstall; prevents GPU driver installs from interrupting the dashboard; hardens tunnel tokens, backups, updates, and auth modals; and smooths out Aether Desktop interactions.',
    highlights: [
      'Unified app directory model across installs, backups, restores, and uninstalls',
      'Safer GPU driver restarts, streaming Compose working directories, and strict numeric validation',
      'Hardened sign-in modal stacking, archive validation, tunnel log redaction, and update boot-ID checks',
      'Working Desktop right-click menu, iframe drag shield, direct Dock Terminal launch, and responsive dock',
    ],
    entries: [
      {
        category: 'fix',
        title: 'Unified App Directories & Streaming Compose Working Dir',
        description:
          'Standardized installs, backups, restores, and uninstall cleanup around your configured apps directory (while keeping legacy folders supported and guarded), and ensured streaming Compose installs run inside the stack folder.',
        tag: 'Storage',
      },
      {
        category: 'fix',
        title: 'Resilient GPU Driver Restarts & Numeric Validation',
        description:
          'Decoupled systemd startup dependencies so restarting Docker during GPU driver installation no longer stops AetherOS mid-stream, and added strict finite-number checks for container CPU and memory limits.',
        tag: 'Reliability',
      },
      {
        category: 'security',
        title: 'Archive Validation, Token Redaction & Modal Locking',
        description:
          'Added pre-extract archive checks on backup restore, redacted Cloudflare Tunnel tokens from status and logs, gated proxy trust behind explicit config, locked concurrent system updates, and guaranteed the sign-in screen always renders above open modals.',
        tag: 'Security',
      },
      {
        category: 'fix',
        title: 'Aether Desktop Context Menu, Dock & Drag Polish',
        description:
          'Fixed Desktop right-click menu actions, prevented embedded iframes from intercepting window drags, wired the Dock Terminal straight to the live shell, constrained the Dock width on narrow viewports, and confirmed restarts using server boot IDs.',
        tag: 'Desktop',
      },
    ],
  },
  {
    version: '1.5.2',
    releaseDate: '2026-12-20',
    title: 'Aether Desktop (OS Mode), Live Wallpapers & Welcome Wizard',
    codename: 'Atmosphere',
    summary:
      'AetherOS V1.5.2 introduces Aether Desktop (OS Mode)—a full-screen browser desktop with animated live wallpapers, customizable snap-to-grid widgets, floating resizable windows, edge snapping, and a Ctrl+K Spotlight command bar—while keeping every existing UI style one click away.',
    highlights: [
      'New selectable Aether Desktop (OS Mode) alongside all 9 classic UI styles',
      'Live wallpaper engine with animated shaders, video loops, and custom images',
      'Draggable, resizable floating windows with left/right edge snapping & iframe Web UIs',
      'Ctrl+K Spotlight command bar and animated First-Time Setup Wizard welcome hero',
    ],
    entries: [
      {
        category: 'feature',
        title: 'Aether Desktop (OS Mode)',
        description:
          'Switch seamlessly between any classic AetherOS dashboard and a full-screen browser desktop featuring a floating dock, compact top bar, desktop context menu, and persistent window workspace.',
        tag: 'Desktop',
      },
      {
        category: 'feature',
        title: 'Live Wallpaper Engine & Customizable Widgets',
        description:
          'Choose between built-in animated shader wallpapers (Nebula Flow, Cyber Grid, Deep Space Minimal), looping MP4/WebM videos, or custom uploaded images, plus draggable Telemetry, Storage, Quick Actions, and Pinned App widgets.',
        tag: 'Personalization',
      },
      {
        category: 'feature',
        title: 'Floating Windows with Edge Snapping & Spotlight (Ctrl+K)',
        description:
          'Open system tools and Docker web UIs inside floating, resizable, edge-snapping windows with Minimize/Maximize/Close and sandboxed iframe embedding, plus a keyboard-navigable Ctrl+K Spotlight command palette.',
        tag: 'Workspace',
      },
      {
        category: 'improvement',
        title: 'Animated First-Time Setup Wizard Welcome',
        description:
          'Refreshed the initial setup experience with an animated V1.5.2 welcome hero, staggered text entrance, smooth step transitions, and Aether Desktop selection right inside setup.',
        tag: 'Onboarding',
      },
      {
        category: 'fix',
        title: 'Multi-Container Stack Grouping',
        description:
          'Grouped multi-container Docker Compose stacks like Immich, Nextcloud, and Paperless-ngx into a single dashboard app card with combined metrics, stack-wide controls, and a Stack Services breakdown inside Manage → Config.',
        tag: 'Docker',
      },
    ],
  },
  {
    version: '1.5.1',
    releaseDate: '2026-12-20',
    title: 'Fluid Motion, Optical Spotlights & Modal Polish',
    codename: 'Cascade',
    summary:
      'AetherOS v1.5.1 elevates the feel of the entire workspace with expanded animations across cards, menus, tabs, meters, and button clicks—all controllable via the Animations toggle in Settings.',
    highlights: [
      'Spring-loaded click ripples & expanding border ring pulse on every button',
      'Cursor-reactive optical spotlight glow across interactive dashboard cards',
      'Smooth tab, release-history, filter, and popover menu entrance transitions',
      'Live breathing pulse on Running dots & subtle shimmer across telemetry bars',
    ],
    entries: [
      {
        category: 'feature',
        title: 'Click Ring Pulse & Cursor-Reactive Card Spotlights',
        description:
          'Interactive buttons now emit a subtle expanding border ring alongside the tactile ripple, while dashboard cards softly track the pointer with an accent-tinted specular glow.',
        tag: 'Motion',
      },
      {
        category: 'feature',
        title: 'Animated Popovers, Tabs & Staggered Lists',
        description:
          'Dropdown menus, Settings tabs, What’s New release switches, and filtered changelog cards now transition smoothly with spring easing and staggered reveals.',
        tag: 'UI',
      },
      {
        category: 'improvement',
        title: 'Living Telemetry Shimmer & Status Breathing',
        description:
          'Running container indicators gently pulse with a soft emerald glow, telemetry meters carry a subtle optical sheen, and icon wells lift playfully on hover.',
        tag: 'Telemetry',
      },
      {
        category: 'improvement',
        title: 'Spring Button Press & Reduced-Motion Respect',
        description:
          'Refined spring-based press/release curves across controls and switches while ensuring turning off Animations in Settings (or OS reduced motion) disables every effect immediately.',
        tag: 'Accessibility',
      },
      {
        category: 'fix',
        title: 'Clean Modal Backdrop & Duplicate Tag Cleanup',
        description:
          'Eliminated nested backdrop-filter seams inside frosted modal sheets, stabilized the What’s New modal height between versions, and removed duplicate Security category tags.',
        tag: 'UI',
      },
    ],
  },
  {
    version: '1.5.0',
    releaseDate: '2026-12-19',
    title: '51-App One-Click Store & Post-Update Release Notes',
    codename: 'Horizon',
    summary:
      'AetherOS v1.5.0 expands the App Store into a full 51-app curated Docker catalog across seven categories, adds pre-install customization with live port conflict checks, and introduces this What’s New screen after Ubuntu server updates.',
    highlights: [
      '51 curated one-click Docker apps across 7 categories with multi-container stacks',
      'Pre-install customization drawer with live host & container port conflict detection',
      'Automatic What’s New screen showing release notes after every server update',
      'Real-time streaming pull & startup progress directly from Docker Compose',
    ],
    entries: [
      {
        category: 'feature',
        title: 'Post-Update What’s New & Changelog Screen',
        description:
          'When AetherOS finishes updating on an Ubuntu server via the one-click updater or install.sh, the UI now detects the version jump and presents a summary of new features, improvements, and fixes.',
        tag: 'System',
      },
      {
        category: 'feature',
        title: '51-App Curated Docker Catalog',
        description:
          'Browse Media & Entertainment, Arr Stack & Downloads, AI & Local LLMs, Cloud & Productivity, Networking & Security, Smart Home & Monitoring, and Game Servers from a category sidebar or mobile pills.',
        tag: 'App Store',
      },
      {
        category: 'feature',
        title: 'Complete Multi-Container Stacks',
        description:
          'Deploy full multi-service templates including Immich (Postgres + Valkey), Nextcloud (MariaDB + Redis), Paperless-ngx, TubeArchivist, BookStack, and Authentik with a single click.',
        tag: 'Docker',
      },
      {
        category: 'feature',
        title: 'Pre-Install Customization & Port Conflict Check',
        description:
          'Adjust host ports, volume paths, environment variables, or raw Compose YAML before installing. AetherOS automatically warns you if a host port is already used by a container or system service.',
        tag: 'App Store',
      },
      {
        category: 'feature',
        title: 'Hardware-Aware NVIDIA GPU Passthrough Toggle',
        description:
          'Apps that support acceleration (such as Ollama, Jellyfin, Frigate, and ComfyUI) highlight an NVIDIA Recommended toggle when a compatible GPU is detected on the Ubuntu host.',
        tag: 'GPU',
      },
      {
        category: 'improvement',
        title: 'Streaming One-Click Stack Deployment',
        description:
          'POST /api/apps/install now writes stacks to /opt/aetheros/stacks/<app-id>/docker-compose.yml, creates safe bind-mount folders under /opt/aetheros/appdata, and streams live pull and startup logs.',
        tag: 'Backend',
      },
      {
        category: 'improvement',
        title: 'Version-Aware Update Tracking',
        description:
          'The server now reports the installed package version alongside commit SHAs, tracks the last acknowledged release in settings.json, and exposes a View Release Notes shortcut inside System Settings.',
        tag: 'Updater',
      },
      {
        category: 'fix',
        title: 'Preserved YAML Indentation for Multi-Service Templates',
        description:
          'Fixed whitespace trimming when generating multi-container Compose definitions so secondary services like immich-redis and immich-postgres always produce valid YAML.',
        tag: 'Docker',
      },
    ],
  },
  {
    version: '1.4.0',
    releaseDate: '2026-12-18',
    title: 'Ubuntu GPU Driver Setup & Upgraded Welcome Wizard',
    codename: 'Ignition',
    summary:
      'Adds guided NVIDIA GPU driver detection and installation tailored to your card generation, introduces a 5-step Setup Wizard with workspace style selection, and cleans up redundant dock controls.',
    highlights: [
      'Automatic GPU card detection with Ubuntu driver recommendations (including GTX 1050 Ti)',
      '5-step Setup Wizard featuring a welcome tour and live UI layout switcher',
      'Streamlined bottom dock by removing the redundant GPU shortcut',
    ],
    entries: [
      {
        category: 'feature',
        title: 'Guided Ubuntu GPU Driver Installer',
        description:
          'Detects NVIDIA GPUs (including Pascal cards like the GTX 1050 Ti) and filters out incompatible open-kernel driver packages so you can install the right proprietary driver directly from Settings or Setup.',
        tag: 'GPU',
      },
      {
        category: 'feature',
        title: 'Expanded 5-Step Setup Wizard',
        description:
          'Guides new users through a Welcome & Intro tour, UI layout and accent selection, admin account creation, Storage & GPU configuration, and final launch summary.',
        tag: 'Onboarding',
      },
      {
        category: 'improvement',
        title: 'Cleaner Bottom Dock Navigation',
        description:
          'Removed the redundant GPU filter button from the bottom dock because GPU telemetry and controls already live in the main Overview tab.',
        tag: 'UI',
      },
    ],
  },
  {
    version: '1.3.2',
    releaseDate: '2026-12-17',
    title: 'Tactile UI Animations & Toggleable Motion',
    codename: 'Pulse',
    summary:
      'Introduces smooth micro-animations and tactile click feedback across every button and surface, enabled by default with a one-click preference toggle in Settings.',
    highlights: [
      'Fluid button click effects and surface transitions across the workspace',
      'Instant “Animations” toggle in General & Appearance settings for reduced motion',
      'Opaque frosted backdrop fix so the Setup Wizard stays crisp and readable',
    ],
    entries: [
      {
        category: 'feature',
        title: 'UI & Button Click Animations',
        description:
          'Added subtle ripple and press animations to buttons, tabs, and modal transitions while respecting the Animations setting toggle.',
        tag: 'UI',
      },
      {
        category: 'fix',
        title: 'Setup Wizard Backdrop Readability',
        description:
          'Hid the underlying workspace dashboard while the first-time Setup Wizard is active so text and accent previews remain high-contrast.',
        tag: 'Onboarding',
      },
    ],
  },
  {
    version: '1.3.1',
    releaseDate: '2026-12-16',
    title: 'Security Hardening & Reliability Fixes',
    codename: 'Bastion',
    summary:
      'Major hardening release safeguarding user data during installer reruns, closing path-traversal gaps, adding login rate limiting, and fixing container terminal fallbacks.',
    highlights: [
      'Safe install.sh upgrades that preserve apps, .env, .admin-hash, and settings',
      'Strict symlink-aware path guards across File Explorer, Downloads, and SMB',
      'Login rate limiting, scoped JSON body limits, and SSRF-safe registry fetches',
    ],
    entries: [
      {
        category: 'security',
        title: 'Protected System Paths & Symlink Resolution',
        description:
          'Hardened path guards to block recursive access to sensitive directories, resolve symlinks before checking downloads, and validate device-path unmount requests.',
        tag: 'Security',
      },
      {
        category: 'security',
        title: 'Auth Rate Limiting & Safe Redirect Handling',
        description:
          'Added brute-force throttling to /api/auth/login, restricted 50 MB JSON parsing to file uploads only, and stopped forwarding auth tokens across cross-origin registry redirects.',
        tag: 'Security',
      },
      {
        category: 'fix',
        title: 'Safe Upgrades in install.sh',
        description:
          'Excluded apps, .admin-hash, and .git-commit from rsync --delete so re-running install.sh updates AetherOS without wiping containers or resetting your password.',
        tag: 'Installer',
      },
      {
        category: 'fix',
        title: 'CPU-Only Compose YAML & Terminal Stability',
        description:
          'Prevented invalid NVIDIA reservations on CPU-only servers and ensured container shells wait for server auth confirmation before reporting Connected.',
        tag: 'Stability',
      },
    ],
  },
];
