import { useCallback, useState } from 'react';
import { AppState, Text } from 'react-native';
import * as Location from 'expo-location';
import { request } from './client';
import { Button, styles, useForegroundRefresh } from './Shell';

function Sender({ tripId }: { tripId?: string }) {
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
      if (!tripId) {
        const presence = await request<{ online: boolean }>('drivers/me/presence',
          { point: { latitude, longitude, capturedAt: Math.round(fix.timestamp) } }, signal);
        if (!signal.aborted) setMessage(presence.online ? 'Looking for nearby rides' : 'Waiting for a fresh position…');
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

export function LocationSharing({ tripId }: { tripId?: string }) {
  const [sharing, setSharing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  async function toggle() {
    if (sharing) {
      setSharing(false);
      setError('');
      if (!tripId) {
        setAsking(true);
        try { await request('drivers/me/presence', { point: null }); }
        catch { setError('Sharing stopped. Your last position may match rides for up to 30 seconds.'); }
        finally { setAsking(false); }
      }
      return;
    }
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
    <Text style={styles.muted}>{tripId ? 'Share with this rider while Driver is open. The last position is visible for up to 30 seconds.'
      : 'Share your location with dispatch while Driver is open to find nearby rides. Matching expires after 30 seconds without updates.'}</Text>
    {sharing && <Sender tripId={tripId} />}
    {!!error && <Text style={styles.error}>{error}</Text>}
    <Button secondary disabled={asking} label={sharing ? 'Stop sharing' : tripId ? 'Share my location' : 'Find nearby rides'} onPress={() => void toggle()} />
  </>;
}
