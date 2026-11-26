import React from 'react';
import { ServiceCategory } from '../engine/types';

export interface IconProps {
  className?: string;
  size?: number;
}

function Svg({
  size = 18,
  className,
  children,
}: {
  size?: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {children}
    </svg>
  );
}

export function GcpBrandPrism({ size = 20, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 2.5L20.5 7.25V16.75L12 21.5L3.5 16.75V7.25L12 2.5Z" stroke="#1A73E8" strokeWidth="2" />
      <path d="M12 2.5L20.5 7.25L12 12L3.5 7.25L12 2.5Z" fill="#4285F4" fillOpacity="0.22" />
      <path d="M12 12V21.5" stroke="#34A853" strokeWidth="2" />
      <circle cx="12" cy="12" r="2.6" fill="#EA4335" />
    </svg>
  );
}

export function VpcIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <circle cx="8" cy="12" r="2" />
      <circle cx="16" cy="9" r="1.7" />
      <circle cx="16" cy="15" r="1.7" />
      <path d="M10 11.4L14.3 9.5M10 12.6L14.3 14.5" />
    </Svg>
  );
}

export function ComputeIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="6" y="6" width="12" height="12" rx="2" />
      <rect x="9.5" y="9.5" width="5" height="5" rx="0.8" />
      <path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" />
    </Svg>
  );
}

export function KubernetesIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <polygon points="12,2.8 20,7.4 20,16.6 12,21.2 4,16.6 4,7.4" />
      <circle cx="12" cy="12" r="2.4" />
      <path d="M12 5.2v4.4M17.8 15.3l-3.7-2.1M6.2 15.3l3.7-2.1" />
    </Svg>
  );
}

export function DatabaseIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <ellipse cx="12" cy="6" rx="7.5" ry="2.8" />
      <path d="M4.5 6v12c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8V6" />
      <path d="M4.5 12c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8" />
    </Svg>
  );
}

export function StorageIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M4 6h16l-1.6 13H5.6L4 6z" />
      <path d="M4 10h16" />
      <path d="M9 14h6" />
    </Svg>
  );
}

export function SecurityIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M12 3l7.5 3v5.5c0 4.9-3.2 8.4-7.5 9.8-4.3-1.4-7.5-4.9-7.5-9.8V6L12 3z" />
      <path d="M9.5 12.2l1.8 1.8 3.5-3.8" />
    </Svg>
  );
}

export function LoadBalancerIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <circle cx="12" cy="5.5" r="2.2" />
      <circle cx="6" cy="18.5" r="2" />
      <circle cx="18" cy="18.5" r="2" />
      <path d="M12 7.7v4.3M12 12H6v4.5M12 12h6v4.5" />
    </Svg>
  );
}

export function ServerlessIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M4 7h10l3 5-3 5H4l3-5-3-5z" />
      <path d="M17 7l3 5-3 5" />
    </Svg>
  );
}

export function IntegrationIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="3.5" y="4.5" width="6.5" height="5" rx="1.2" />
      <rect x="14" y="14.5" width="6.5" height="5" rx="1.2" />
      <path d="M10 7h4a2 2 0 012 2v5.5" />
    </Svg>
  );
}

export function ModuleIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
      <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
    </Svg>
  );
}

export function GenericResourceIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="4" y="4" width="16" height="16" rx="2.5" />
      <path d="M8.5 9.5h7M8.5 14.5h4.5" />
    </Svg>
  );
}

export function getCategoryIcon(category: ServiceCategory): React.ComponentType<IconProps> {
  switch (category) {
    case 'network':
      return VpcIcon;
    case 'compute':
      return ComputeIcon;
    case 'kubernetes':
      return KubernetesIcon;
    case 'database':
      return DatabaseIcon;
    case 'storage':
      return StorageIcon;
    case 'security':
      return SecurityIcon;
    case 'loadbalancer':
      return LoadBalancerIcon;
    case 'serverless':
      return ServerlessIcon;
    case 'integration':
      return IntegrationIcon;
    case 'module':
      return ModuleIcon;
    default:
      return GenericResourceIcon;
  }
}

export function SearchIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </Svg>
  );
}

export function FolderIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M3 6.5a2 2 0 012-2h4.2l2 2H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2v-11z" />
    </Svg>
  );
}

export function ArchiveIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M12 4v16M9.5 8h2M12.5 11h2M9.5 14h2" />
    </Svg>
  );
}

export function DownloadIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M12 4v11M7.5 11.5L12 16l4.5-4.5M4.5 19.5h15" />
    </Svg>
  );
}

export function UploadCloudIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M7 18h10a4 4 0 00.6-7.95A5.5 5.5 0 006.8 8.7 3.8 3.8 0 007 18z" />
      <path d="M12 16V10.5M9.5 13L12 10.5 14.5 13" />
    </Svg>
  );
}

export function CopyIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
    </Svg>
  );
}

export function CheckIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </Svg>
  );
}

export function CloseIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Svg>
  );
}

export function SunIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </Svg>
  );
}

export function MoonIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M20.2 14.8A8.5 8.5 0 019.2 3.8a8.5 8.5 0 1011 11z" />
    </Svg>
  );
}

export function ChevronDownIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M6 9l6 6 6-6" />
    </Svg>
  );
}

export function ChevronRightIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M9 6l6 6-6 6" />
    </Svg>
  );
}

export function FitViewIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </Svg>
  );
}

export function CollapseIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M4 14h6v6M20 10h-6V4M14 10l6-6M10 14l-6 6" />
    </Svg>
  );
}

export function ExpandIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M15 4h5v5M9 20H4v-5M20 4l-6 6M4 20l6-6" />
    </Svg>
  );
}

export function AlertIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M12 3.5L21 19.5H3L12 3.5z" />
      <path d="M12 9.5v4.5M12 16.8h.01" />
    </Svg>
  );
}

export function PrintIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M6 9V4h12v5M6 17H4a2 2 0 01-2-2v-4a2 2 0 012-2h16a2 2 0 012 2v4a2 2 0 01-2 2h-2" />
      <rect x="6" y="14" width="12" height="6" rx="1" />
    </Svg>
  );
}

export function TrashIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13" />
    </Svg>
  );
}

export function CodeIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M8.5 7.5L3.5 12l5 4.5M15.5 7.5L20.5 12l-5 4.5M13.5 5l-3 14" />
    </Svg>
  );
}

export function FileDocIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M6 3.5h8.5L19 8v12.5a1 1 0 01-1 1H6a1 1 0 01-1-1v-16a1 1 0 011-1z" />
      <path d="M14 3.5V8.5h5M8.5 13h7M8.5 17h5" />
    </Svg>
  );
}

export function ImageIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="M5 17.5l5-5 3.5 3.5 2.5-2.5 3 4" />
    </Svg>
  );
}

export function FocusTargetIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
    </Svg>
  );
}

export function DiagramIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="3" y="4" width="7" height="5" rx="1.2" />
      <rect x="14" y="15" width="7" height="5" rx="1.2" />
      <rect x="14" y="4" width="7" height="5" rx="1.2" />
      <path d="M10 6.5h4M6.5 9v8.5h7.5" />
    </Svg>
  );
}

export function MenuIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M4 6.5h16M4 12h16M4 17.5h16" />
    </Svg>
  );
}

export function PanelLeftCloseIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M9.5 4.5v15M15.5 9.5L13 12l2.5 2.5" />
    </Svg>
  );
}

export function PanelLeftOpenIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M9.5 4.5v15M13.5 9.5L16 12l-2.5 2.5" />
    </Svg>
  );
}

export function MapIcon({ size, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M3.5 6.5l5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2v-13z" />
      <path d="M9 4.5v13M15 6.5v13" />
    </Svg>
  );
}
