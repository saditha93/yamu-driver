import {useLanguage,type Message} from './Language';
import { useCallback, useState } from 'react';
import { Text,View } from 'react-native';
import {Icon} from './Design';
import { startTracking, stopTracking, trackingStatus, serverTracking } from './backgroundLocation';
import { Button, styles, useForegroundRefresh } from './Ui';

export function LocationSharing({tripId}:{tripId?:string}) {
  const {t}=useLanguage();
  const [enabled,setEnabled]=useState(false);
  const [message,setMessage]=useState<Message>('checkAvailability');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const refresh=useCallback(async(signal:AbortSignal)=>{
    try {
      const running=await trackingStatus();
      const status=await serverTracking();
      if(signal.aborted)return;
      setEnabled(running);
      setMessage(running ? status.sharing ? (tripId?'sharedWithRider':'nearbySearch') :
        'freshLocation' : 'driverOffline');
    } catch {if(!signal.aborted)setMessage('trackingLost');}
  },[tripId]);
  useForegroundRefresh(refresh);
  async function toggle(){
    if(busy)return;
    setBusy(true);setError('');
    try {
      if(enabled){await stopTracking();setEnabled(false);setMessage('driverOffline');}
      else {await startTracking();setEnabled(true);setMessage('freshLocation');}
    } catch(e){setError(e instanceof Error?e.message:'Location unavailable.');}
    finally{setBusy(false);}
  }
  return <>
    <View style={{backgroundColor:enabled?"#e0f1e8":"#eef2f0",padding:14,borderRadius:16,gap:8}}><View style={{flexDirection:"row",alignItems:"center",gap:10}}><Icon name="power" size={28}/><Text style={[styles.heading,{flex:1}]}>{t(enabled?'driverOnline':'driverOffline')}</Text></View>{message!=='driverOffline'&&<Text accessibilityLiveRegion="polite" style={styles.body}>{t(message)}</Text>}<Text style={styles.muted}>{t('gpsNotice')}</Text></View>
    {!!error && <Text style={styles.error}>{error}</Text>}
    <Button icon="power" secondary={enabled} disabled={busy} label={t(enabled?'offline':tripId?'resumeGPS':'online')} onPress={()=>void toggle()}/>
  </>;
}
