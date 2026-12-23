import { createClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from './config.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  realtime: { params: { eventsPerSecond: 30 } },
});

const carFields = 'id, name, max_power, trim';

export async function listCars() {
  const { data, error } = await supabase.from('cars').select(carFields).order('created_at');
  if (error) throw new Error('Could not load your cars. Check your connection.');
  return data;
}

export async function saveCar(id, changes) {
  const { error } = await supabase.from('cars').update(changes).eq('id', id);
  if (error) throw new Error('Could not save that setting.');
}

async function device(body) {
  const { data, error } = await supabase.functions.invoke('car-device', { body });
  if (error) {
    const detail = await error.context?.json?.().catch(() => null);
    throw new Error(detail?.error ?? 'Could not reach the car service. Try again.');
  }
  return data;
}
export const pairCar = (name) => device({ action: 'pair', name });
export const rekeyCar = (carId) => device({ action: 'rekey', carId });
export const removeCar = (carId) => device({ action: 'remove', carId });

/** The secrets.h file for the car's Wi-Fi board. */
export function secretsFile(carId, { email, password }) {
  return `#pragma once
// Private: this file lets the board drive your car. Do not share or commit it.
#define WIFI_SSID     "your Wi-Fi name"
#define WIFI_PASSWORD "your Wi-Fi password"

#define SUPABASE_HOST "${new URL(SUPABASE_URL).host}"
#define SUPABASE_KEY  "${SUPABASE_KEY}"
#define CAR_ID        "${carId}"
#define CAR_EMAIL     "${email}"
#define CAR_PASSWORD  "${password}"
`;
}
