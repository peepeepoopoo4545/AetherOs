import {
  BrainCircuit,
  Cloud,
  Download,
  Film,
  Image as ImageIcon,
  Server,
  ShieldCheck,
} from 'lucide-react';

interface AppIconProps {
  slug: string;
  category: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES = {
  sm: 'h-9 w-9 rounded-xl',
  md: 'h-11 w-11 rounded-2xl',
  lg: 'h-12 w-12 rounded-2xl',
};

const ICON_SIZE = {
  sm: 18,
  md: 20,
  lg: 22,
};

export function AppIcon({ slug, category, size = 'md' }: AppIconProps) {
  const lower = slug.toLowerCase();
  let Icon = Server;
  let accentClass = 'bg-[#2B2E3B] text-[#B8C4FF]';

  if (lower.includes('jellyfin') || lower.includes('plex')) {
    Icon = Film;
    accentClass = 'bg-[#26344A] text-[#9ECAFF]';
  } else if (lower.includes('localai') || lower.includes('ollama')) {
    Icon = BrainCircuit;
    accentClass = 'bg-[#24383B] text-[#8CE0E6]';
  } else if (lower.includes('immich')) {
    Icon = ImageIcon;
    accentClass = 'bg-[#312D46] text-[#C8BFFF]';
  } else if (lower.includes('nextcloud')) {
    Icon = Cloud;
    accentClass = 'bg-[#22354D] text-[#9BD0FF]';
  } else if (lower.includes('adguard') || lower.includes('vaultwarden')) {
    Icon = ShieldCheck;
    accentClass = 'bg-[#21382B] text-[#A6D5B0]';
  } else if (lower.includes('qbittorrent') || category === 'Utilities') {
    Icon = Download;
    accentClass = 'bg-[#3E2F26] text-[#FFB59D]';
  }

  return (
    <div
      className={`flex shrink-0 items-center justify-center ${SIZE_CLASSES[size]} ${accentClass}`}
      aria-hidden="true"
    >
      <Icon size={ICON_SIZE[size]} strokeWidth={1.8} />
    </div>
  );
}
