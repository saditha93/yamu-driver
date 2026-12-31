import {ReleaseReview,resumeTime,type ReleaseCase} from './ReleaseReview';
import { localized as screenText } from './Language';
import { useLanguage, type Message } from './Language';
import { useCallback, useRef, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { Icon } from './Design';
import { startTracking, stopTracking, trackingStatus, refreshPosition, serverTracking } from './backgroundLocation';
import { Button, styles, theme, useForegroundRefresh } from './Ui';

const NO_GPS_PHONE_SVG = `<svg viewBox="0 0 64 84" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect x="6" y="4" width="52" height="76" rx="10" fill="#FF6B4A" stroke="#C2412D" stroke-width="2.2"/>
  <rect x="24" y="10" width="16" height="3" rx="1.5" fill="#FBF9F4" opacity="0.8"/>
  <circle cx="32" cy="42" r="12" stroke="#FFFFFF" stroke-width="2.8"/>
  <path d="M32 25v5M32 54v5M15 42h5M44 42h5" stroke="#FFFFFF" stroke-width="2.8" stroke-linecap="round"/>
  <line x1="17" y1="27" x2="47" y2="57" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round"/>
</svg>`;

export function LocationSharing({ tripId }: { tripId?: string }) {
  const { t,language } = useLanguage();
  const [resumeAt,setResumeAt]=useState<string|null>(null);
  const [review,setReview]=useState<ReleaseCase|null>(null);
  const [enabled, setEnabled] = useState(false);
  const [message, setMessage] = useState<Message>('checkAvailability');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const revision=useRef(0);
  const changing=useRef(false);
  const refresh = useCallback(async (signal: AbortSignal, manual=false) => {
    if(changing.current&&!manual)return;
    const version=revision.current;
    const current=()=>!signal.aborted&&version===revision.current;
    try {
      const running = await trackingStatus();
      if(!current())return;
      let status = await serverTracking();
      if(running&&!status.sharing&&current()){
        await refreshPosition();
        if(current())status=await serverTracking();
      }
      if (!current()) return;
      setEnabled(running);
      setResumeAt(status.offerResumeAt??null);
      setReview(status.releaseCase??null);
      if (running) setError('');
      setMessage(running ? status.sharing ? (tripId ? 'sharedWithRider' : 'nearbySearch') : 'freshLocation' : 'driverOffline');
    } catch {
      if (current()) setMessage('trackingLost');
    }
  }, [tripId]);

  useForegroundRefresh(refresh);

  async function toggle(retry = false) {
    if (changing.current) return;
    changing.current=true;
    revision.current++;
    setBusy(true);
    setError('');
    try {
      if (enabled && retry) {
        await refresh(new AbortController().signal,true);
      } else if (enabled) {
        await stopTracking();
        setEnabled(false);
        setMessage('driverOffline');
      } else {
        await startTracking();
        setEnabled(true);
        setMessage('freshLocation');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : screenText('uiLocationUnavailable'));
    } finally {
      changing.current=false;
      setBusy(false);
    }
  }

  const paused=!!resumeAt||!!(review?.until&&review.decision!=='excuse'&&Date.parse(review.until)>Date.now());
  const locationBlocked = Boolean(error) || message === 'trackingLost';

  return (
    <>
      <View
        style={{
          backgroundColor: enabled ? theme.emeraldSoft : theme.bg,
          borderWidth: 1,
          borderColor: enabled ? theme.emeraldBorder : theme.border,
          padding: 14,
          borderRadius: 14,
          gap: 8,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name="power" size={24} color={enabled ? theme.emerald : theme.muted} />
          <Text style={[styles.heading, { flex: 1 }]}>
            {t(!enabled ? 'driverOffline' : message === 'freshLocation' ? 'gpsWaiting' : message === 'trackingLost' ? 'copyGpsFailed' : 'driverOnline')}
          </Text>
        </View>
        {resumeAt&&<Text style={styles.body}>{t('offerPauseNotice',{time:resumeTime(resumeAt,language)})}</Text>}
        {message !== 'driverOffline' && !(paused&&message==='nearbySearch') && (
          <Text accessibilityLiveRegion="polite" style={styles.body}>{t(message)}</Text>
        )}
        <Text style={styles.muted}>{t('gpsNotice')}</Text>
      </View>

      {review&&<ReleaseReview key={review.id} review={review}/>}
      {locationBlocked && (
        <View
          accessibilityRole="alert"
          style={{
            paddingHorizontal: 20,
            paddingTop: 14,
            paddingBottom: 20,
            borderRadius: 20,
            backgroundColor: theme.surface,
            borderWidth: 1.2,
            borderColor: theme.border,
            alignItems: 'center',
            gap: 11,
            shadowColor: theme.teal,
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: 0.08,
            shadowRadius: 14,
            elevation: 3,
          }}>
          <View style={{ width: 38, height: 4, borderRadius: 99, backgroundColor: theme.borderStrong, marginBottom: 2 }} />
          <SvgXml xml={NO_GPS_PHONE_SVG} width={54} height={70} />
          <Text style={[styles.heading, { color: theme.teal, textAlign: 'center', fontSize: 19 }]}>
            {screenText('copyGpsFailed')}
          </Text>
          <Text style={[styles.muted, { color: theme.muted, textAlign: 'center', fontSize: 14, lineHeight: 20 }]}>
            {error || t('gpsRestart')}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={screenText('uiGoToSettings')}
            onPress={() => void Linking.openSettings().catch(() => {})}
            style={({ pressed }) => ({
              width: '100%',
              minHeight: 48,
              borderRadius: 999,
              borderWidth: 1.5,
              borderColor: theme.teal,
              backgroundColor: theme.surface,
              alignItems: 'center',
              justifyContent: 'center',
              marginTop: 4,
              opacity: pressed ? 0.72 : 1,
            })}>
            <Text style={{ color: theme.teal, fontFamily: 'PlusJakartaSans_700Bold', fontSize: 15 }}>
              {screenText('copySettingsLink')}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={screenText('retryGps')}
            disabled={busy}
            onPress={() => void toggle(true)}
            style={({ pressed }) => ({
              width: '100%',
              minHeight: 48,
              borderRadius: 14,
              backgroundColor: theme.gold,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed || busy ? 0.65 : 1,
            })}>
            <Text style={{ color: theme.teal, fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14.5 }}>
              {t(busy ? 'waitGps' : 'againGps')}
            </Text>
          </Pressable>
        </View>
      )}

      <Button
        icon="power"
        secondary={enabled}
        disabled={busy}
        label={t(enabled ? 'offline' : tripId ? 'resumeGPS' : 'online')}
        onPress={() => void toggle()}
      />
    </>
  );
}
