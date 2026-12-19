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

export const CURRENT_APP_VERSION = '1.5.0';

export const RELEASE_NOTES: ReleaseNote[] = [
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
