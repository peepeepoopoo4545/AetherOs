import {
  Activity,
  ArrowDownCircle,
  BarChart3,
  Book,
  BookOpen,
  Boxes,
  BrainCircuit,
  Camera,
  Clapperboard,
  Cloud,
  Cpu,
  Disc,
  Download,
  FileCheck,
  FileText,
  Film,
  Fingerprint,
  Flame,
  FolderOpen,
  Gamepad2,
  Globe,
  HardDriveDownload,
  Headphones,
  Home,
  Image as ImageIcon,
  KeyRound,
  LayoutGrid,
  Lock,
  MessageSquare,
  Mic,
  Music,
  Network,
  PenTool,
  PlayCircle,
  RefreshCw,
  Search,
  Server,
  Shield,
  ShieldCheck,
  Sparkles,
  Subtitles,
  Swords,
  Terminal,
  Tv,
  Video,
  Wand2,
  Youtube,
  type LucideIcon,
} from 'lucide-react';

interface AppIconProps {
  slug: string;
  category: string;
  icon?: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES = {
  sm: 'h-9 w-9 rounded-xl',
  md: 'h-11 w-11 rounded-2xl',
  lg: 'h-14 w-14 rounded-2xl',
};

const ICON_SIZE = {
  sm: 18,
  md: 20,
  lg: 26,
};

const ICON_MAP: Record<string, LucideIcon> = {
  activity: Activity,
  'arrow-down-circle': ArrowDownCircle,
  'bar-chart-3': BarChart3,
  book: Book,
  'book-open': BookOpen,
  boxes: Boxes,
  brain: BrainCircuit,
  camera: Camera,
  clapperboard: Clapperboard,
  cloud: Cloud,
  cpu: Cpu,
  disc: Disc,
  download: Download,
  'file-check': FileCheck,
  'file-text': FileText,
  film: Film,
  fingerprint: Fingerprint,
  flame: Flame,
  'folder-open': FolderOpen,
  gamepad: Gamepad2,
  'gamepad-2': Gamepad2,
  globe: Globe,
  'hard-drive-download': HardDriveDownload,
  headphones: Headphones,
  home: Home,
  image: ImageIcon,
  'key-round': KeyRound,
  'layout-grid': LayoutGrid,
  lock: Lock,
  'message-square': MessageSquare,
  mic: Mic,
  music: Music,
  network: Network,
  'pen-tool': PenTool,
  'play-circle': PlayCircle,
  'refresh-cw': RefreshCw,
  search: Search,
  server: Server,
  shield: Shield,
  'shield-check': ShieldCheck,
  sparkles: Sparkles,
  subtitles: Subtitles,
  swords: Swords,
  terminal: Terminal,
  tv: Tv,
  video: Video,
  'wand-2': Wand2,
  youtube: Youtube,
};

function getCategoryStyle(category: string): { gradient: string; textColor: string; fallback: LucideIcon } {
  const c = category.toLowerCase();
  if (c.includes('media')) {
    return {
      gradient: 'linear-gradient(145deg, rgba(126, 186, 255, 0.34) 0%, rgba(72, 126, 225, 0.18) 100%)',
      textColor: '#CAE4FF',
      fallback: Film,
    };
  }
  if (c.includes('arr') || c.includes('download')) {
    return {
      gradient: 'linear-gradient(145deg, rgba(255, 186, 128, 0.32) 0%, rgba(212, 118, 62, 0.18) 100%)',
      textColor: '#FFE3C8',
      fallback: Download,
    };
  }
  if (c.includes('ai') || c.includes('llm')) {
    return {
      gradient: 'linear-gradient(145deg, rgba(116, 226, 240, 0.34) 0%, rgba(56, 158, 188, 0.18) 100%)',
      textColor: '#C4F4FA',
      fallback: BrainCircuit,
    };
  }
  if (c.includes('cloud') || c.includes('photo') || c.includes('productivity')) {
    return {
      gradient: 'linear-gradient(145deg, rgba(186, 168, 255, 0.34) 0%, rgba(116, 94, 212, 0.18) 100%)',
      textColor: '#E5DCFF',
      fallback: Cloud,
    };
  }
  if (c.includes('network') || c.includes('security')) {
    return {
      gradient: 'linear-gradient(145deg, rgba(134, 226, 168, 0.32) 0%, rgba(62, 160, 102, 0.18) 100%)',
      textColor: '#D2F7DF',
      fallback: ShieldCheck,
    };
  }
  if (c.includes('smart home') || c.includes('monitor')) {
    return {
      gradient: 'linear-gradient(145deg, rgba(250, 214, 126, 0.30) 0%, rgba(196, 146, 52, 0.18) 100%)',
      textColor: '#FCE9BD',
      fallback: Home,
    };
  }
  if (c.includes('game')) {
    return {
      gradient: 'linear-gradient(145deg, rgba(255, 148, 178, 0.32) 0%, rgba(202, 74, 118, 0.18) 100%)',
      textColor: '#FFD6E3',
      fallback: Gamepad2,
    };
  }
  return {
    gradient: 'linear-gradient(145deg, rgba(186, 200, 255, 0.30) 0%, rgba(110, 128, 220, 0.16) 100%)',
    textColor: '#DCE4FF',
    fallback: Server,
  };
}

export function AppIcon({ slug, category, icon, size = 'md' }: AppIconProps) {
  const catStyle = getCategoryStyle(category);
  const lower = slug.toLowerCase();
  let Icon = (icon && ICON_MAP[icon]) || catStyle.fallback;

  if (!icon) {
    if (lower.includes('jellyfin') || lower.includes('plex') || lower.includes('emby')) Icon = Film;
    else if (lower.includes('localai') || lower.includes('ollama')) Icon = BrainCircuit;
    else if (lower.includes('immich')) Icon = ImageIcon;
    else if (lower.includes('nextcloud')) Icon = Cloud;
    else if (lower.includes('adguard') || lower.includes('pihole')) Icon = ShieldCheck;
    else if (lower.includes('vaultwarden')) Icon = KeyRound;
    else if (lower.includes('qbittorrent') || lower.includes('transmission')) Icon = Download;
    else if (lower.includes('crafty') || lower.includes('palworld') || lower.includes('valheim')) Icon = Gamepad2;
    else if (lower.includes('uptime')) Icon = Activity;
    else if (lower.includes('portainer')) Icon = Boxes;
  }

  return (
    <div
      style={{
        background: catStyle.gradient,
        color: catStyle.textColor,
        boxShadow:
          'inset 0 1px 0 rgba(255, 255, 255, 0.42), inset 0 -1px 0 rgba(255, 255, 255, 0.08), 0 8px 18px -8px rgba(0, 0, 0, 0.55)',
      }}
      className={`flex shrink-0 items-center justify-center border border-white/22 backdrop-blur-md ${SIZE_CLASSES[size]}`}
      aria-hidden="true"
    >
      <Icon size={ICON_SIZE[size]} strokeWidth={1.85} />
    </div>
  );
}
