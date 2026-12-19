import { useCallback, useState } from 'react';
import { Text } from 'react-native';
import { startTracking, stopTracking, trackingStatus, serverTracking } from './backgroundLocation';
import { Button, styles, useForegroundRefresh } from './Shell';

export function LocationSharing({tripId}:{tripId?:string}) {
  const [enabled,setEnabled]=useState(false);
  const [message,setMessage]=useState('Checking availability…');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const refresh=useCallback(async(signal:AbortSignal)=>{
    try {
      const running=await trackingStatus();
      const status=await serverTracking();
      if(signal.aborted)return;
      setEnabled(running);
      setMessage(running ? status.sharing ? (tripId?'Location shared with rider.':'Online · Looking for nearby rides') :
        'Waiting for a fresh GPS fix…' : 'Offline');
    } catch {if(!signal.aborted)setMessage('Connection unavailable. Availability expires if GPS updates stop.');}
  },[tripId]);
  useForegroundRefresh(refresh);
  async function toggle(){
    if(busy)return;
    setBusy(true);setError('');
    try {
      if(enabled){await stopTracking();setEnabled(false);setMessage('Offline');}
      else {await startTracking();setEnabled(true);setMessage('Waiting for a fresh GPS fix…');}
    } catch(e){setError(e instanceof Error?e.message:'Location unavailable.');}
    finally{setBusy(false);}
  }
  return <>
    <Text style={styles.muted}>Going online shares your precise GPS with dispatch and your assigned rider, even when Driver is minimized. Android shows a persistent notification. Go offline to stop sharing.</Text>
    <Text accessibilityLiveRegion="polite" style={styles.body}>{message}</Text>
    {!!error && <Text style={styles.error}>{error}</Text>}
    <Button secondary disabled={busy} label={enabled?'Go offline':tripId?'Resume GPS sharing':'Go online'} onPress={()=>void toggle()}/>
  </>;
}
