import { useCallback, useState } from 'react';
import { Text,View } from 'react-native';
import {Icon} from './Design';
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
    <View style={{backgroundColor:enabled?"#e0f1e8":"#eef2f0",padding:14,borderRadius:16,gap:8}}><View style={{flexDirection:"row",alignItems:"center",gap:10}}><Icon name="power" size={28}/><Text style={[styles.heading,{flex:1}]}>{enabled?"Online":"Offline"}</Text></View><Text accessibilityLiveRegion="polite" style={styles.body}>{message}</Text><Text style={styles.muted}>Online shares your GPS with dispatch and your assigned rider. Location sharing continues in the background; go offline to stop.</Text></View>
    {!!error && <Text style={styles.error}>{error}</Text>}
    <Button icon="power" secondary={enabled} disabled={busy} label={enabled?'Go offline':tripId?'Resume GPS sharing':'Go online'} onPress={()=>void toggle()}/>
  </>;
}
