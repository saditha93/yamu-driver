import { useCallback, useState } from 'react';
import { AppState, Text } from 'react-native';
import * as Location from 'expo-location';
import { request } from './client';
import { Button, styles, useForegroundRefresh } from './Shell';

function Sender({ tripId }: { tripId: string }) {
  const [message, setMessage] = useState('Getting your location…');
  const publish = useCallback(async (signal: AbortSignal) => {
    try {
      const fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      if (signal.aborted || AppState.currentState !== 'active') return;
      const { latitude, longitude, accuracy } = fix.coords;
      if (accuracy == null || accuracy > 100) {
        setMessage('Waiting for a more accurate position…');
        return;
      }
      const result = await request<{ updated: boolean }>('trips/' + tripId + '/location',
        { latitude, longitude, capturedAt: Math.round(fix.timestamp) }, signal);
      if (!signal.aborted) setMessage(result.updated ? 'Location shared with your rider.' : 'Waiting for a fresh position…');
    } catch {
      if (!signal.aborted) setMessage('Location unavailable. Check GPS and connection. Retrying…');
    }
  }, [tripId]);
  useForegroundRefresh(publish);
  return <Text style={styles.muted}>{message}</Text>;
}

export function LocationSharing({ tripId }: { tripId: string }) {
  const [sharing, setSharing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  async function toggle() {
    if (sharing) { setSharing(false); return; }
    setAsking(true);
    setError('');
    try {
      const result = await Location.requestForegroundPermissionsAsync();
      if (result.granted) setSharing(true);
      else setError('Enable location in device settings to share your position.');
    } catch { setError('Could not request location access.'); }
    finally { setAsking(false); }
  }
  return <>
    <Text style={styles.muted}>Share with this rider while Driver is open. The last position is visible for up to 30 seconds.</Text>
    {sharing && <Sender tripId={tripId} />}
    {!!error && <Text style={styles.error}>{error}</Text>}
    <Button secondary disabled={asking} label={sharing ? 'Stop sharing' : 'Share my location'} onPress={() => void toggle()} />
  </>;
}
