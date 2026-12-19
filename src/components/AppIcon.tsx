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
  let gradient =
    'linear-gradient(145deg, rgba(186, 200, 255, 0.30) 0%, rgba(110, 128, 220, 0.16) 100%)';
  let textColor = '#DCE4FF';

  if (lower.includes('jellyfin') || lower.includes('plex')) {
    Icon = Film;
    gradient =
      'linear-gradient(145deg, rgba(126, 186, 255, 0.34) 0%, rgba(72, 126, 225, 0.18) 100%)';
    textColor = '#CAE4FF';
  } else if (lower.includes('localai') || lower.includes('ollama')) {
    Icon = BrainCircuit;
    gradient =
      'linear-gradient(145deg, rgba(116, 226, 240, 0.32) 0%, rgba(56, 158, 188, 0.18) 100%)';
    textColor = '#C4F4FA';
  } else if (lower.includes('immich')) {
    Icon = ImageIcon;
    gradient =
      'linear-gradient(145deg, rgba(196, 174, 255, 0.34) 0%, rgba(126, 98, 220, 0.18) 100%)';
    textColor = '#E6DDFF';
  } else if (lower.includes('nextcloud')) {
    Icon = Cloud;
    gradient =
      'linear-gradient(145deg, rgba(112, 198, 255, 0.34) 0%, rgba(54, 134, 212, 0.18) 100%)';
    textColor = '#CBEBFF';
  } else if (lower.includes('adguard') || lower.includes('vaultwarden')) {
    Icon = ShieldCheck;
    gradient =
      'linear-gradient(145deg, rgba(134, 226, 168, 0.32) 0%, rgba(62, 160, 102, 0.18) 100%)';
    textColor = '#D2F7DF';
  } else if (lower.includes('qbittorrent') || category === 'Utilities') {
    Icon = Download;
    gradient =
      'linear-gradient(145deg, rgba(255, 178, 144, 0.32) 0%, rgba(212, 112, 76, 0.18) 100%)';
    textColor = '#FFE2D4';
  }

  return (
    <div
      style={{
        background: gradient,
        color: textColor,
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
