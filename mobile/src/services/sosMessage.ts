import { PoliceStation, UserProfile } from '../types';

export function formatPermanentAddress(profile: UserProfile | null): string {
  if (!profile?.permanent_address) return '';
  const a = profile.permanent_address;
  return [a.house_street, a.city_village, a.district, a.state, a.pincode]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(', ');
}

export function buildLocalSosMessage(opts: {
  profile: UserProfile | null;
  lat?: number | null;
  lng?: number | null;
  trackingUrl?: string | null;
  nearestPolice?: PoliceStation | null;
  isTest?: boolean;
  locationIsLastKnown?: boolean;
}): string {
  const { profile, lat, lng, trackingUrl, nearestPolice, isTest, locationIsLastKnown } = opts;
  const lang = profile?.language || 'en';
  const name = profile?.name?.trim() || 'User';
  const father = profile?.father_name?.trim() || '';
  const mother = profile?.mother_name?.trim() || '';
  const addr = formatPermanentAddress(profile);
  const mapsLink = lat != null && lng != null ? `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}` : '';

  const lines: string[] = [];
  if (lang === 'hi') {
    if (isTest) lines.push('TEST - यह केवल अभ्यास अलर्ट है।');
    lines.push(`आपातकाल! ${name} को तुरंत मदद चाहिए।`);
    if (father || mother) {
      lines.push(`माता-पिता: ${[father, mother].filter(Boolean).join(' / ')}`);
    }
    if (addr) lines.push(`पता: ${addr}`);
    if (mapsLink) {
      lines.push(`${locationIsLastKnown ? 'अंतिम ज्ञात स्थान' : 'वर्तमान स्थान'}: ${mapsLink}`);
    } else {
      lines.push('स्थान उपलब्ध नहीं है।');
    }
    if (trackingUrl) lines.push(`लाइव लोकेशन: ${trackingUrl}`);
    if (nearestPolice?.name) {
      const pParts = [nearestPolice.name];
      if (nearestPolice.phone) pParts.push(nearestPolice.phone);
      if (nearestPolice.distance_km != null) pParts.push(`${nearestPolice.distance_km} km`);
      lines.push(`नजदीकी थाना: ${pParts.join(', ')}`);
    }
    lines.push('कृपया तुरंत उन्हें या पुलिस (112) को कॉल करें।');
  } else {
    if (isTest) lines.push('TEST - this is a practice alert.');
    lines.push(`EMERGENCY! ${name} needs urgent help.`);
    if (father || mother) {
      lines.push(`Parents: ${[father, mother].filter(Boolean).join(' / ')}`);
    }
    if (addr) lines.push(`Home address: ${addr}`);
    if (mapsLink) {
      lines.push(`${locationIsLastKnown ? 'Last known location' : 'Current location'}: ${mapsLink}`);
    } else {
      lines.push('Location unavailable.');
    }
    if (trackingUrl) lines.push(`Live location: ${trackingUrl}`);
    if (nearestPolice?.name) {
      const pParts = [nearestPolice.name];
      if (nearestPolice.phone) pParts.push(nearestPolice.phone);
      if (nearestPolice.distance_km != null) pParts.push(`${nearestPolice.distance_km} km`);
      lines.push(`Nearest police station: ${pParts.join(', ')}`);
    }
    lines.push('Please call her or the police (112) immediately.');
  }

  return lines.join('\n');
}

export function buildLocalSafeStoppedMessage(profile: UserProfile | null, isTest = false): string {
  const name = profile?.name?.trim() || 'User';
  const prefix = isTest ? 'TEST - ' : '';
  if (profile?.language === 'hi') {
    return `${prefix}${name} अब सुरक्षित हैं। लाइव ट्रैकिंग बंद कर दी गई है।`;
  }
  return `${prefix}${name} is now safe. Live tracking has ended.`;
}
