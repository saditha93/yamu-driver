import {receiptState} from './receipt';
import {localized as screenText} from './Language';
import {useEffect,useRef} from 'react';
import {recoveryLoop} from './recovery';
import {Alert,Share,AppState,Pressable,StyleSheet,Text,View} from 'react-native';
import {Icon,locationLabel,type IconName} from './Design';
import {useLanguage} from './Language';
import {auth,fare,type Trip} from './client';

export const theme = {
  bg: '#FBF9F4',
  surface: '#FFFFFF',
  surface2: '#F3EFE4',
  border: '#E4DEC9',
  borderStrong: '#D5CCB6',
  teal: '#0B3F36',
  tealMid: '#145C4F',
  ink: '#102A26',
  muted: '#546E68',
  gold: '#FFB82E',
  goldLight: '#FFD670',
  goldSoft: '#FFFBEB',
  goldDisabledBg: '#F5E2B3',
  goldDisabledInk: '#8A7C58',
  emerald: '#0E9F6E',
  emeraldSoft: '#E6F4EE',
  emeraldRowBg: '#F0FDF4',
  emeraldBorder: '#86EFAC',
  coral: '#FF6B4A',
  danger: '#DC2626',
  dangerSoft: '#FEF2F2',
  dangerBorder: '#FECACA',
} as const;

export const colors = {
  ink: theme.ink,
  teal: theme.teal,
  amber: theme.gold,
  paper: theme.bg,
  muted: theme.muted,
};

export const styles = StyleSheet.create({
  canvas: { backgroundColor: theme.bg, flex: 1 },
  header: {
    paddingTop: 10,
    paddingHorizontal: 16,
    paddingBottom: 11,
    backgroundColor: theme.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  brand: { color: theme.teal, fontSize: 20, fontFamily: 'Fraunces_700Bold', flex: 1, letterSpacing: -0.4 },
  authHeader: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: theme.bg,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
    gap: 10,
  },
  authHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%', maxWidth: 520, alignSelf: 'center' },
  authTour: { minHeight: 38, flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 13, borderRadius: 999, backgroundColor: theme.surface2, borderWidth: 1, borderColor: theme.border },
  authTourText: { color: theme.teal, fontFamily: 'PlusJakartaSans_700Bold', fontSize: 12 },
  authBrand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  authBrandText: { color: theme.teal, fontFamily: 'Fraunces_700Bold', fontSize: 17 },
  authSegment: { padding: 4, borderWidth: 1, borderColor: theme.border, borderRadius: 999, backgroundColor: theme.surface2, width: '100%', maxWidth: 520, alignSelf: 'center' },
  authLink: { color: theme.teal, fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, textAlign: 'center' },
  authSegmentLabel: { textAlign: 'center', paddingVertical: 9, paddingHorizontal: 10, borderRadius: 999, backgroundColor: theme.surface, color: theme.teal, fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13.5, overflow: 'hidden' },
  page: { paddingHorizontal: 16, paddingTop: 14, gap: 14, paddingBottom: 34, width: '100%', maxWidth: 520, alignSelf: 'center', backgroundColor: theme.bg },
  card: {
    padding: 16,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 18,
    backgroundColor: theme.surface,
    gap: 12,
    shadowColor: theme.teal,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2,
  },
  title: { fontSize: 26, lineHeight: 33, fontFamily: 'Fraunces_800ExtraBold', color: theme.teal, letterSpacing: -0.5 },
  heading: { fontSize: 18.5, lineHeight: 24, fontFamily: 'Fraunces_700Bold', color: theme.teal, letterSpacing: -0.2 },
  body: { fontSize: 15, lineHeight: 22, fontFamily: 'PlusJakartaSans_400Regular', color: theme.ink },
  muted: { fontSize: 13.5, lineHeight: 19, fontFamily: 'PlusJakartaSans_400Regular', color: theme.muted },
  error: { fontSize: 13.5, lineHeight: 19, fontFamily: 'PlusJakartaSans_500Medium', color: theme.danger },
  input: {
    minHeight: 50,
    borderWidth: 1.2,
    borderColor: theme.borderStrong,
    paddingHorizontal: 14,
    borderRadius: 12,
    fontSize: 15,
    fontFamily: 'PlusJakartaSans_400Regular',
    color: theme.ink,
    backgroundColor: theme.surface,
  },
  passwordRow: { position: 'relative' },
  passwordInput: { paddingRight: 52 },
  eye: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 48, alignItems: 'center', justifyContent: 'center' },
  button: {
    width: '100%',
    minHeight: 52,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: theme.gold,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  secondary: { backgroundColor: theme.surface2, borderWidth: 1, borderColor: theme.border },
  disabled: { backgroundColor: theme.goldDisabledBg },
  disabledSecondary: { opacity: 0.5 },
  buttonText: { fontFamily: 'PlusJakartaSans_700Bold', color: theme.teal, fontSize: 15, textAlign: 'center', flexShrink: 1 },
  disabledText: { color: theme.goldDisabledInk },
  pin: { letterSpacing: 5, color: theme.teal, fontSize: 30, fontFamily: 'JetBrainsMono_700Bold' },
});

export function Button({ label, onPress, disabled, secondary, icon }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; icon?: IconName }) {
  const iconColor = !secondary && disabled ? theme.goldDisabledInk : theme.teal;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled:!!disabled}} disabled={disabled}
    style={({pressed})=>[
      styles.button,
      secondary && styles.secondary,
      disabled && (secondary ? styles.disabledSecondary : styles.disabled),
      pressed && !disabled && {transform:[{scale:.98}],opacity:.9},
    ]} onPress={onPress}>
    {icon&&<Icon name={icon} size={19} color={iconColor}/>}
    <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.buttonText, disabled && !secondary && styles.disabledText]}>{label}</Text>
  </Pressable>;
}

export function RouteCard({ pickup, dropoff }: { pickup: string; dropoff: string }) {
  const { t } = useLanguage();
  const rows = [
    { title: t('pickup'), value: pickup, icon: 'pin' as const, badgeBg: theme.emeraldSoft, iconColor: theme.emerald },
    { title: t('dropoff'), value: dropoff, icon: 'route' as const, badgeBg: theme.goldSoft, iconColor: '#D97706' },
  ];
  return (
    <View style={{ gap: 10, paddingVertical: 4 }}>
      {rows.map((row, i) => (
        <View key={row.title} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: row.badgeBg, borderWidth: 1, borderColor: theme.border, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={row.icon} size={20} color={row.iconColor} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.muted, fontSize: 12.5, fontFamily: 'PlusJakartaSans_500Medium' }}>{row.title}</Text>
            <Text style={{ color: theme.ink, fontFamily: 'PlusJakartaSans_700Bold', fontSize: 16 }}>
              {row.value === t('currentLocation') || row.value === 'Current location'
                ? t('currentLocation')
                : locationLabel(row.value, i ? t('destinationPin') : t('pickupPin'))}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const receiptTime = new Intl.DateTimeFormat('en-LK', {
  timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short',
});

export function FareReceipt({ trip }: { trip: Trip }) {
  const {t}=useLanguage();
  if (!trip.cashRecordedAt) return <Text style={styles.error}>{t('noReceipt')}</Text>;
  const state=receiptState(trip);
  const paid=state==='cash'||state==='paid';
  const method=trip.paymentMethod==='card'?t('flowCard'):trip.paymentMethod==='lankaqr'?'LankaQR':
    trip.paymentMethod==='wallet'?'Yamu Wallet':trip.paymentMethod==='cash'?t('cash'):t('receipt');
  const label={paid:t('receiptPaid'),cash:t('cashReceived'),failed:t('receiptFailed'),pending:t('receiptPending'),
    refunded:t('receiptRefunded'),unconfirmed:t('receiptUnknown')}[state];
  const when=receiptTime.format(new Date(trip.cashRecordedAt));
  const total=fare(trip.fareMinor+(trip.tipMinor??0));
  const rows=[
    [t('receiptFare'),fare((trip.originalFareMinor??trip.fareMinor+(trip.discountMinor??0))-(trip.waitingMinor??0))],
    ...(trip.waitingMinor?[[t('receiptWait'),fare(trip.waitingMinor)]]:[]),
    ...(trip.discountMinor?[[t('discount'),'−'+fare(trip.discountMinor)]]:[]),
    ...(trip.tipMinor?[[t('copyTipFromRider'), '+'+fare(trip.tipMinor)]]:[]),
  ];
  async function share(){
    const message=['Yamu · '+t('receipt'),when,method+' · '+label,...rows.map(row=>row.join('  ')),t('receiptTotal')+'  '+total].join('\n');
    try{await Share.share({message});}catch{Alert.alert(t('failed'));}
  }
  return <View style={receiptStyles.panel}>
    <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
      <Icon name={paid?'check':state==='pending'?'clock':'receipt'} size={20} color={paid?'#087558':'#92400E'}/>
      <Text style={[styles.heading,{flex:1,fontSize:16}]}>{method} · {label}</Text>
    </View>
    <Text style={styles.muted}>{when}</Text>
    <View style={{borderBottomWidth:1,borderStyle:'dashed',borderColor:'#D3C9B6',marginVertical:6}}/>
    {rows.map(([title,amount])=><View key={title} style={{flexDirection:'row',gap:8,flexWrap:'wrap',justifyContent:'space-between'}}>
      <Text style={styles.muted}>{title}</Text><Text style={styles.body}>{amount}</Text>
    </View>)}
    <View style={{flexDirection:'row',gap:8,flexWrap:'wrap',justifyContent:'space-between',marginVertical:5}}>
      <Text style={styles.heading}>{t('receiptTotal')}</Text><Text style={styles.heading}>{total}</Text>
    </View>
    <Button secondary icon="share" label={t('receiptShare')} onPress={()=>void share()}/>
  </View>;
}

const receiptStyles = StyleSheet.create({
  panel: { padding: 14, gap: 6, borderRadius: 14, backgroundColor: theme.bg, borderWidth: 1, borderColor: theme.border },
});


export function notifySync(topic = 'dispatch') {
  if (!auth) return;
  try {
    const ch = auth.channel('yamu:sync:' + topic);
    void ch.send({ type: 'broadcast', event: 'sync', payload: { ts: Date.now() } }).catch(() => {});
  } catch {}
}

export function useForegroundRefresh(load: (signal: AbortSignal) => Promise<void|boolean>, realtimeTopic?: string, activeTrip=false) {
  const active=useRef<ReturnType<typeof recoveryLoop>|undefined>(undefined);
  useEffect(() => {
    const loop=recoveryLoop(load,()=>AppState.currentState==='active'||AppState.currentState===null,activeTrip);
    active.current=loop;
    const subscription=AppState.addEventListener('change',state=>{
      if(state==='active') void loop.refresh();
      else loop.pause();
    });
    const channel=auth && realtimeTopic ? auth.channel('yamu:sync:'+realtimeTopic)
      .on('broadcast',{event:'sync'},()=>{void loop.refresh();})
      .subscribe(status=>loop.connection(status==='SUBSCRIBED')) : undefined;
    void loop.refresh();
    return ()=>{
      active.current=undefined;
      loop.stop();
      subscription.remove();
      if(auth && channel) void auth.removeChannel(channel);
    };
  },[load,realtimeTopic,activeTrip]);
  return ()=>{void active.current?.refresh();};
}
