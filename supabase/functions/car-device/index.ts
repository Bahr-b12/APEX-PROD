// Pairs, re-keys and removes a car. Creating the car's own login needs admin rights, so it happens here.
import { withSupabase } from 'npm:@supabase/server@1';

const MAX_CARS = 5;
const fail = (message: string, status = 400) => Response.json({ error: message }, { status });

function newPassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_');
}

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return fail('Use POST', 405);
    const admin = ctx.supabaseAdmin;
    const owner = ctx.userClaims?.id;
    const metadata = ctx.jwtClaims?.app_metadata as { role?: string } | undefined;
    if (!owner || metadata?.role === 'car') return fail('Sign in as a driver', 403);

    const body = await req.json().catch(() => null);

    if (body?.action === 'pair') {
      const name = String(body.name ?? '').trim().slice(0, 40);
      if (!name) return fail('Give the car a name');
      const { count, error: countError } = await admin.from('cars').select('id', { count: 'exact', head: true }).eq('owner_id', owner);
      if (countError) return fail('Could not check your cars', 500);
      if ((count ?? 0) >= MAX_CARS) return fail(`You can pair up to ${MAX_CARS} cars`);

      const email = `car-${crypto.randomUUID()}@device.apex-drive.example`;
      const password = newPassword();
      const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { role: 'car' } });
      if (error || !data.user) {
        console.error('createUser', error);
        return fail('Could not create the car login', 500);
      }
      const { data: car, error: insertError } = await admin.from('cars')
        .insert({ owner_id: owner, device_user_id: data.user.id, name })
        .select('id, name, max_power, trim').single();
      if (insertError) {
        console.error('insert car', insertError);
        await admin.auth.admin.deleteUser(data.user.id);
        return fail('Could not save the car', 500);
      }
      return Response.json({ car, device: { email, password } });
    }

    if (body?.action === 'rekey' || body?.action === 'remove') {
      const { data: car } = await admin.from('cars').select('id, device_user_id').eq('id', String(body.carId ?? '')).eq('owner_id', owner).maybeSingle();
      if (!car) return fail('Car not found', 404);
      if (body.action === 'remove') {
        // Deleting the car's login also deletes its row.
        const { error } = await admin.auth.admin.deleteUser(car.device_user_id);
        return error ? fail('Could not remove the car', 500) : Response.json({ removed: true });
      }
      const password = newPassword();
      const { data, error } = await admin.auth.admin.updateUserById(car.device_user_id, { password });
      if (error || !data.user) return fail('Could not make a new key', 500);
      return Response.json({ device: { email: data.user.email, password } });
    }

    return fail('Unknown action');
  }),
};
