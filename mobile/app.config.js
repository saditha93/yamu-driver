const variant = process.env.APP_VARIANT ?? 'local';
const application = {
  local: { name: 'yamu.taxi Driver Dev', id: 'taxi.yamu.driver.dev' },
  staging: { name: 'yamu.taxi Driver Staging', id: 'taxi.yamu.driver.staging', api: 'https://api-staging.yamu.taxi' },
  production: { name: 'yamu.taxi Driver', id: 'taxi.yamu.driver', api: 'https://api.yamu.taxi' },
}[variant];

if (!application) throw new Error('Unknown Yamu app variant.');
if (application.api && process.env.EXPO_PUBLIC_API_URL !== application.api) {
  throw new Error('Yamu app variant and API URL must match.');
}

if (application.api) {
  const stagingAuth = require('./eas.json').build.staging.env.EXPO_PUBLIC_SUPABASE_URL;
  const auth = process.env.EXPO_PUBLIC_SUPABASE_URL;
  let origin;
  try { origin = new URL(auth); } catch { throw new Error('Missing or invalid Auth URL.'); }
  if (origin.protocol !== 'https:' || origin.origin !== auth ||
      (variant === 'staging' ? auth !== stagingAuth : origin.hostname === new URL(stagingAuth).hostname)) {
    throw new Error('Yamu app variant and Auth URL must match.');
  }
}

const push = process.env.EXPO_PUBLIC_ANDROID_PUSH === '1';
if (push && variant !== 'staging') throw Error('Only staging push is configured.');
if (push) {
  const config = require('./google-services.json');
  if (!config.client?.some(c=>c.client_info?.android_client_info?.package_name===application.id))
    throw Error('Firebase Android application does not match this variant.');
}
const mapsKey = process.env.YAMU_ANDROID_MAPS_KEY;
if (process.env.EXPO_PUBLIC_GOOGLE_MAPS === '1' && !mapsKey) {
  throw new Error('Set YAMU_ANDROID_MAPS_KEY to enable native Google Maps.');
}
module.exports = {
  name: application.name,
  slug: 'yamu-driver',
  version: '0.1.0',
  plugins: [...(mapsKey ? [['react-native-maps',{androidGoogleMapsApiKey:mapsKey}]] : []),...(push ? [['expo-notifications',{defaultChannel:'rides',color:'#104b41',sounds:['./assets/yamu_offer.wav']}]] : []), 'expo-secure-store', ['expo-image-picker', {
    photosPermission: 'Choose driver and vehicle documents for review.',
    microphonePermission: false, cameraPermission: 'Allow Yamu Driver to photograph your verification documents.',
  }], ['expo-local-authentication', {
    faceIDPermission: 'Allow $(PRODUCT_NAME) to use Face ID to unlock your signed-in account.',
  }], ['expo-location', {
    locationWhenInUsePermission: 'Find nearby rides or share your position with your assigned rider while you are online, including when Driver is minimized.',
    locationAlwaysPermission: false,
    locationAlwaysAndWhenInUsePermission: false,
    isAndroidBackgroundLocationEnabled: true,
    isAndroidForegroundServiceEnabled: true,
    isIosBackgroundLocationEnabled: false,
  }]],
  orientation: 'portrait',
  icon: './logo.png',
  scheme: application.id,
  android: { allowBackup: false, package: application.id, adaptiveIcon: { foregroundImage: './logo-adaptive.png', backgroundColor: '#0A3A31' }, ...(push ? {googleServicesFile:'./google-services.json'} : {}) },
  ios: { bundleIdentifier: application.id },
  owner: 'lotuspath',
  extra: { environment: variant, eas: { projectId: 'a270c8de-c50c-4c57-860a-3f1f727d8812' } },
};
