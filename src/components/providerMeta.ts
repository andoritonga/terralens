import { ProviderId } from '../engine/types';

export { getCategoryIcon } from './GcpIcons';

export interface ProviderBadgeMeta {
  label: string;
  short: string;
  accentHex: string;
  lightTextHex: string;
  darkTextHex: string;
  badgeBgClass: string;
  badgeTextClass: string;
  borderHex: string;
}

export const PROVIDER_META: Record<ProviderId, ProviderBadgeMeta> = {
  gcp: {
    label: 'Google Cloud',
    short: 'GCP',
    accentHex: '#1A73E8',
    lightTextHex: '#1967D2',
    darkTextHex: '#8AB4F8',
    badgeBgClass: 'bg-[#E8F0FE] dark:bg-[#8AB4F8]/15',
    badgeTextClass: 'text-[#174EA6] dark:text-[#8AB4F8]',
    borderHex: 'rgba(26, 115, 232, 0.42)',
  },
  alicloud: {
    label: 'Alibaba Cloud',
    short: 'ALI',
    accentHex: '#C2410C',
    lightTextHex: '#9A3412',
    darkTextHex: '#FB923C',
    badgeBgClass: 'bg-[#FFF0E6] dark:bg-[#FB923C]/15',
    badgeTextClass: 'text-[#9A3412] dark:text-[#FDBA74]',
    borderHex: 'rgba(194, 65, 12, 0.42)',
  },
  aws: {
    label: 'AWS',
    short: 'AWS',
    accentHex: '#92400E',
    lightTextHex: '#92400E',
    darkTextHex: '#FCD34D',
    badgeBgClass: 'bg-[#FEF3C7] dark:bg-[#F59E0B]/15',
    badgeTextClass: 'text-[#78350F] dark:text-[#FCD34D]',
    borderHex: 'rgba(180, 83, 9, 0.4)',
  },
  azurerm: {
    label: 'Azure',
    short: 'AZR',
    accentHex: '#0369A1',
    lightTextHex: '#075985',
    darkTextHex: '#7DD3FC',
    badgeBgClass: 'bg-[#E0F2FE] dark:bg-[#38BDF8]/15',
    badgeTextClass: 'text-[#075985] dark:text-[#7DD3FC]',
    borderHex: 'rgba(3, 105, 161, 0.4)',
  },
  terraform: {
    label: 'Terraform',
    short: 'TF',
    accentHex: '#1E293B',
    lightTextHex: '#334155',
    darkTextHex: '#CBD5E1',
    badgeBgClass: 'bg-[#ECEFF1] dark:bg-[#3C4043]/70',
    badgeTextClass: 'text-[#37474F] dark:text-[#E8EAED]',
    borderHex: 'rgba(100, 116, 139, 0.45)',
  },
  generic: {
    label: 'Other',
    short: 'GEN',
    accentHex: '#475569',
    lightTextHex: '#334155',
    darkTextHex: '#CBD5E1',
    badgeBgClass: 'bg-[#F1F3F4] dark:bg-[#3C4043]/60',
    badgeTextClass: 'text-[#3C4043] dark:text-[#BDC1C6]',
    borderHex: 'rgba(100, 116, 139, 0.4)',
  },
};
