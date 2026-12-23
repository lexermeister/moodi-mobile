import { AuthClient } from '@supabase/auth-js';
import { fetch } from 'expo/fetch';
import { AppState } from 'react-native';
import { isPrivateSession, leaveWorkspace, startPrivateSession } from './workspaceSession';

let auth: InstanceType<typeof AuthClient> | undefined;

function client() {
  if (auth) return auth;
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.replace(/\/+$/, '');
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !/^https:\/\/[a-z0-9.-]+$/i.test(url) || !key?.startsWith('sb_publishable_')) {
    throw new Error('Private sign-in is unavailable. You can still try the demo.');
  }
  auth = new AuthClient({ url: url + '/auth/v1', headers: { apikey: key },
    fetch: (input, init) => fetch(input, { ...init, credentials: 'omit', redirect: 'error' }),
    persistSession: false, detectSessionInUrl: false, autoRefreshToken: false, storageKey: 'moodi.private.native' });
  const current = auth;
  AppState.addEventListener('change', state => {
    if (state === 'active') void current.startAutoRefresh();
    else void current.stopAutoRefresh();
  });
  if (AppState.currentState === 'active') void current.startAutoRefresh();
  current.onAuthStateChange(event => {
    if (event === 'SIGNED_OUT' && isPrivateSession()) setTimeout(() => void leaveWorkspace(), 0);
  });
  return current;
}

export async function sendCode(email: string) {
  const { error } = await client().signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error && error.status !== 400 && error.status !== 422) throw new Error('Could not request a code. Wait a minute and try again.');
}

export async function verifyCode(email: string, token: string) {
  const auth = client();
  const { data, error } = await auth.verifyOtp({ email, token, type: 'email' });
  if (error || !data.session || !data.user) throw new Error('Check your code or request a new one.');
  const userId = data.user.id;
  const signOut = async () => { await auth.signOut({ scope: 'local' }); };
  try {
    await startPrivateSession({ userId, signOut, accessToken: async () => {
      const { data: { session } } = await auth.getSession();
      return session?.user.id === userId ? session.access_token : undefined;
    } });
  } catch (failure) {
    void signOut();
    throw failure;
  }
}
