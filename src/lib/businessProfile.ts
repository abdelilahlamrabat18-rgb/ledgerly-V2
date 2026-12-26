import type { TVARate } from '../types';
import type { UserProfile } from '../context/AuthContext';

export interface BusinessProfileDetails {
  business_name: string | null;
  logo_url: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  ice: string | null;
  if_number: string | null;
  rc: string | null;
  tva_rate: TVARate | null;
}

const STORAGE_KEY_PREFIX = 'ledgerly:business-profile:';

export const EMPTY_BUSINESS_PROFILE: BusinessProfileDetails = {
  business_name: null,
  logo_url: null,
  address: null,
  phone: null,
  email: null,
  ice: null,
  if_number: null,
  rc: null,
  tva_rate: null,
};

function keyFor(userId?: string | null): string {
  return `${STORAGE_KEY_PREFIX}${userId || 'default'}`;
}

export function loadBusinessProfile(userId?: string | null): BusinessProfileDetails {
  try {
    const raw = window.localStorage.getItem(keyFor(userId)) || window.localStorage.getItem(keyFor('default'));
    if (!raw) return { ...EMPTY_BUSINESS_PROFILE };
    const parsed = JSON.parse(raw) as Partial<BusinessProfileDetails>;
    return {
      business_name: parsed.business_name ?? null,
      logo_url: parsed.logo_url ?? null,
      address: parsed.address ?? null,
      phone: parsed.phone ?? null,
      email: parsed.email ?? null,
      ice: parsed.ice ?? null,
      if_number: parsed.if_number ?? null,
      rc: parsed.rc ?? null,
      tva_rate: (parsed.tva_rate as TVARate | null) ?? null,
    };
  } catch {
    return { ...EMPTY_BUSINESS_PROFILE };
  }
}

export function saveBusinessProfile(details: BusinessProfileDetails, userId?: string | null): void {
  try {
    window.localStorage.setItem(keyFor(userId), JSON.stringify(details));
    if (userId) {
      window.localStorage.setItem(keyFor('default'), JSON.stringify(details));
    }
  } catch {
    // Ignore storage quota errors (e.g., very large data URLs).
  }
}

export function mergeBusinessProfile(
  profile: UserProfile | null | undefined,
  userId?: string | null,
  fallbackEmail?: string | null,
): BusinessProfileDetails {
  const local = loadBusinessProfile(userId);
  return {
    business_name: profile?.business_name || local.business_name || profile?.name || null,
    logo_url: local.logo_url || null,
    address: local.address || null,
    phone: local.phone || null,
    email: local.email || fallbackEmail || null,
    ice: profile?.ice || local.ice || null,
    if_number: profile?.if || profile?.tax_id || local.if_number || null,
    rc: profile?.rc || local.rc || null,
    tva_rate: local.tva_rate || null,
  };
}
