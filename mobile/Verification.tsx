import { useState } from 'react';
import { Image, Text, TextInput, View } from 'react-native';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { Button, styles } from './Shell';
import { request } from './client';

const labels = {
  fullName: 'Full name on licence', plate: 'Registration number', vehicle: 'Vehicle make and model',
  colour: 'Colour', licenceUntil: 'Licence expiry', insuranceUntil: 'Insurance expiry',
};
const documents = { licence: 'Driving licence', registration: 'Vehicle registration', insurance: 'Insurance certificate' };
type Field = keyof typeof labels;
type Kind = keyof typeof documents;
type Photo = { uri: string; base64: string };
export type Check = Partial<Record<Field, string>> & {
  status: 'missing' | 'pending' | 'rejected' | 'approved' | 'expired' | 'suspended';
  revision?: string; reason?: string;categoryCode?:string;
};

export function Verification({ check, submitted }: { check: Check; submitted: (next: Check) => void }) {
  const [details, setDetails] = useState(() => Object.fromEntries(Object.keys(labels).map(k => [k, check[k as Field] ?? ''])));
  const [photos, setPhotos] = useState<Partial<Record<Kind, Photo>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function choose(kind: Kind) {
    setBusy(true);
    setError('');
    try {
      const result = await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (result.canceled) return;
      const { uri, width, height } = result.assets[0];
      const resize = width > height ? { width: Math.min(width, 1400) } : { height: Math.min(height, 1400) };
      const photo = await manipulateAsync(uri, [{ resize }], { format: SaveFormat.JPEG, compress: 0.72, base64: true });
      if (!photo.base64 || photo.base64.length > 900000 || Math.min(photo.width, photo.height) < 240) {
        setError('Choose a clear, tightly cropped photo with both sides at least 240 pixels.');
        return;
      }
      setPhotos(prev => ({ ...prev, [kind]: { uri: photo.uri, base64: photo.base64 } }));
    } catch { setError('Could not read that image. Choose another photo.'); }
    finally { setBusy(false); }
  }
  async function send() {
    if (!photos.licence || !photos.registration || !photos.insurance || Object.values(details).some(value => !value.trim())) {
      setError('Complete all six fields and choose all three photos.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      submitted(await request<Check>('drivers/me/verification', {
        ...details, licence: photos.licence.base64, registration: photos.registration.base64, insurance: photos.insurance.base64,
      }));
    } catch (e) { setError(e instanceof Error ? e.message : 'Try submitting again.'); }
    finally { setBusy(false); }
  }
  const editable = ['missing', 'rejected', 'expired'].includes(check.status);
  return <View style={styles.card}>
    <Text style={styles.heading}>{{
      missing: 'Verify your driver account', rejected: 'Corrections needed', expired: 'Renew your documents',
      suspended: 'Approval suspended', pending: 'Under review', approved: 'Verified',
    }[check.status]}</Text>
    {!!check.categoryCode&&<Text style={styles.muted}>Vehicle category · {check.categoryCode}</Text>}
    {!!check.plate && <Text style={styles.body}>{check.colour} {check.vehicle} · {check.plate}</Text>}
    {!!check.reason && <Text style={styles.body}>Reviewer note · {check.reason}</Text>}
    {check.status === 'pending' && <Text style={styles.muted}>Your documents are with dispatch. Offers will appear here once approved.</Text>}
    {check.status === 'suspended' && <Text style={styles.muted}>Contact dispatch to reopen your review.</Text>}
    {editable && <>
      <Text style={styles.muted}>Submit your licence, registration and insurance for review before taking rides.</Text>
      {(Object.keys(labels) as Field[]).map(field => {
        const date = field.endsWith('Until');
        return <View key={field}>
          <Text style={styles.body}>{labels[field]}</Text>
          <TextInput style={styles.input} accessibilityLabel={labels[field]} editable={!busy}
            maxLength={date ? 10 : field === 'plate' ? 18 : 80} autoCapitalize={field === 'plate' ? 'characters' : 'words'}
            placeholder={date ? 'YYYY-MM-DD' : undefined} placeholderTextColor="#61736b" value={details[field]}
            onChangeText={value => setDetails(prev => ({ ...prev, [field]: value }))} />
        </View>;
      })}
      {(Object.keys(documents) as Kind[]).map(kind => <View key={kind}>
        {photos[kind] && <Image resizeMode="contain" source={{ uri: photos[kind].uri }} style={{ height: 110 }} />}
        <Button secondary disabled={busy} label={(photos[kind] ? 'Replace · ' : 'Add · ') + documents[kind]} onPress={() => void choose(kind)} />
      </View>)}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <Button label={busy ? 'Please wait…' : 'Submit for review'} disabled={busy} onPress={() => void send()} />
    </>}
  </View>;
}
