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

module.exports = {
  name: application.name,
  slug: 'yamu-driver',
  version: '0.1.0',
  plugins: ['expo-secure-store', ['expo-image-picker', {
    photosPermission: 'Choose driver and vehicle documents for review.',
    microphonePermission: false, cameraPermission: false,
  }], ['expo-local-authentication', {
    faceIDPermission: 'Allow $(PRODUCT_NAME) to use Face ID to unlock your signed-in account.',
  }], ['expo-location', {
    locationWhenInUsePermission: 'Find nearby rides or share your position with your assigned rider while Driver is open.',
    locationAlwaysPermission: false,
    locationAlwaysAndWhenInUsePermission: false,
    isAndroidBackgroundLocationEnabled: false,
    isIosBackgroundLocationEnabled: false,
  }]],
  orientation: 'portrait',
  icon: './logo.png',
  scheme: application.id,
  android: { package: application.id },
  ios: { bundleIdentifier: application.id },
  owner: 'lotuspath',
  extra: { environment: variant, eas: { projectId: 'a270c8de-c50c-4c57-860a-3f1f727d8812' } },
};
