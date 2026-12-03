export type LanguageCode = 'en' | 'hi';
export type ShakeSensitivity = 'low' | 'medium' | 'high';
export type PlaceCategory = 'police' | 'hospital' | 'pharmacy';

export interface PermanentAddress {
  house_street: string;
  city_village: string;
  district: string;
  state: string;
  pincode: string;
}

export interface UserProfile {
  user_id: string;
  name: string;
  phone: string;
  father_name: string;
  mother_name: string;
  permanent_address: PermanentAddress;
  email?: string | null;
  blood_group: string;
  medical_notes: string;
  language: LanguageCode;
  phone_verified?: boolean;
  created_at?: string;
}

export interface EmergencyContact {
  contact_id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  relation: string;
  is_primary: boolean;
}

export interface PoliceStation {
  name: string;
  lat: number;
  lng: number;
  distance_km: number;
  phone?: string | null;
  opening_hours?: string | null;
  category?: PlaceCategory;
  address?: string | null;
}

export interface ContactResponseItem {
  response_id: string;
  responder_name: string;
  status: 'seen' | 'on_my_way' | 'called_police';
  created_at: string;
}

export interface LocationPoint {
  lat: number;
  lng: number;
  ts?: string;
  accuracy?: number;
}

export interface ActiveSosState {
  event_id: string;
  client_event_id: string;
  tracking_url: string;
  alert_message: string;
  nearest_police: PoliceStation | null;
  contacts: EmergencyContact[];
  is_test: boolean;
  started_at: string;
  last_location: LocationPoint | null;
  last_update_at: string | null;
  responses: ContactResponseItem[];
  is_recording: boolean;
  pending_sync: boolean;
}

export interface SosHistoryItem {
  event_id: string;
  active: boolean;
  is_test: boolean;
  lost_signal: boolean;
  source: string;
  created_at: string;
  stopped_at?: string | null;
  duration_seconds?: number | null;
  last_location?: LocationPoint | null;
  trail: LocationPoint[];
  nearest_police?: PoliceStation | null;
  responses: ContactResponseItem[];
  audio_count: number;
}

export interface SafeTimer {
  timer_id: string;
  duration_minutes: number;
  note: string;
  notify_contacts: boolean;
  status: 'active' | 'arrived' | 'escalated';
  start_time: string;
  end_time: string;
  tracking_url?: string | null;
  escalated_event_id?: string | null;
}

export interface AppSettings {
  language: LanguageCode;
  darkMode: boolean;
  shakeEnabled: boolean;
  shakeSensitivity: ShakeSensitivity;
  fakeCallDefaultName: string;
  quickSosNotification: boolean;
  appLockEnabled: boolean;
  appLockPin: string;
  onboardingDone: boolean;
}

export interface QueuedApiRequest {
  id: string;
  kind: 'sos_start' | 'sos_location' | 'sos_stop' | 'sos_battery';
  client_event_id: string;
  event_id?: string;
  payload: Record<string, unknown>;
  created_at: string;
}
