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
  orientation: 'portrait',
  icon: './logo.png',
  scheme: application.id,
  android: { package: application.id },
  ios: { bundleIdentifier: application.id },
  extra: { environment: variant },
};
