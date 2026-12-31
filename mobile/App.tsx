import { createPickupPin } from './pickupPin';
import {PassengerRating} from './PassengerRating';
import {ScreenRecovery} from './ScreenRecovery';
import {confirmRideCall,type RideCall} from './RideCall';
import {packageLabel} from './Language';
import {localized as screenText} from './Language';
import {useFonts} from 'expo-font';
import {Fraunces_700Bold,Fraunces_800ExtraBold} from '@expo-google-fonts/fraunces';
import {PlusJakartaSans_400Regular,PlusJakartaSans_500Medium,PlusJakartaSans_700Bold} from '@expo-google-fonts/plus-jakarta-sans';
import {JetBrainsMono_700Bold} from '@expo-google-fonts/jetbrains-mono';
import {LanguageProvider,useLanguage} from './Language';
import {PickupWait} from './PickupWait';
import {Icon,PulseHalo,Reveal,YamuLoader,locationLabel} from './Design';
import {Safety} from './Safety';
import {TripChat} from './TripChat';
import {TripSharing} from './TripSharing';
import {TrafficEta} from './TrafficEta';
import {DriverMap} from './DriverMap';
import {alertNewOffer,setupOfferChannel} from './RideAlerts';
import { Verification, type Check } from './Verification';
import { LocationSharing } from './LocationSharing';
import { useLayoutEffect, useEffect, useCallback, useRef, useState } from 'react';
import Svg, {Circle} from 'react-native-svg';
import { Alert, Animated, Easing, Image, Linking, Modal, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fare, request, type Trip } from './client';
import {Shell} from './Shell';
import {Button,FareReceipt,RouteCard,notifySync,styles,theme,useForegroundRefresh} from './Ui';

function AnimatedQuestBar({ percent, complete }: { percent: number; complete: boolean }) {
  const fill = useRef(new Animated.Value(0)).current;
  const shimmer = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(fill, {
      toValue: Math.max(0, Math.min(100, percent)),
      duration: 750,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [percent, fill]);
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmer, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.delay(450),
        Animated.timing(shimmer, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [shimmer]);
  const widthPct = fill.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] });
  const sheenX = shimmer.interpolate({ inputRange: [0, 1], outputRange: [-90, 320] });
  return (
    <View style={{ height: 8, borderRadius: 99, backgroundColor: theme.border, overflow: 'hidden' }}>
      <Animated.View style={{ width: widthPct, height: 8, borderRadius: 99, backgroundColor: complete ? theme.emerald : theme.gold, overflow: 'hidden' }}>
        <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, width: 64, backgroundColor: 'rgba(255,255,255,0.42)', transform: [{ translateX: sheenX }] }} />
      </Animated.View>
    </View>
  );
}

function pickupTime(iso: string) {
  return new Date(iso).toLocaleString('en-GB', {
    timeZone: 'Asia/Colombo', weekday:'short', day:'numeric', month:'short',
    hour:'2-digit', minute:'2-digit', hour12:false,
  }) + ' · Sri Lanka';
}

type Offer = { originalFareMinor?:number;discountMinor?:number; categoryName?:string; pickupAt?: string; expiresAt: string; serverTime?: string; id: string; pickup: string; dropoff: string; fareMinor: number; commissionBps?: number; paymentMethod?: Trip['paymentMethod']; mapDetails?:Trip['mapDetails'] };

function offerRemaining(offer: Offer) {
  const now = offer.serverTime ? Date.parse(offer.serverTime) : Date.now();
  const remaining = Date.parse(offer.expiresAt) - now;
  return Number.isFinite(remaining) ? Math.max(0, remaining) : 0;
}

function OfferCard({ offer, disabled, respond }: {
  offer: Offer; disabled: boolean; respond: (decision: 'accept' | 'decline') => void;
}) {
  const {t}=useLanguage();
  const [seconds, setSeconds] = useState(() => Math.ceil(offerRemaining(offer) / 1000));
  const [declining, setDeclining] = useState(false);
  useEffect(() => {
    const remaining = offerRemaining(offer);
    const end = performance.now() + remaining;
    const tick = () => setSeconds(Math.max(0, Math.ceil((end - performance.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [offer.expiresAt, offer.serverTime]);
  const circumference=2*Math.PI*25;
  const netMinor=Math.max(0,Math.round(offer.fareMinor*(1-(offer.commissionBps??1500)/10000)));
  return <Reveal pop duration={320}><View style={[styles.card,{padding:0,overflow:'hidden',borderWidth:2,borderColor:theme.gold,shadowOpacity:0.16,elevation:5}]}>
    <View style={{backgroundColor:theme.teal,padding:16,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12}}>
      <View style={{flex:1,gap:5}}>
        <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:6}}>
          <View style={{paddingHorizontal:8,paddingVertical:3,borderRadius:99,backgroundColor:theme.gold}}>
            <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:10,color:theme.teal,letterSpacing:0.6}}>{screenText('uiNewRide')}</Text>
          </View>
          {!!offer.categoryName&&<View style={{paddingHorizontal:9,paddingVertical:3,borderRadius:99,backgroundColor:'rgba(255,255,255,0.16)'}}><Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:11,color:'#FFFFFF'}}>{packageLabel(offer.categoryName)}</Text></View>}
          <View style={{paddingHorizontal:8,paddingVertical:3,borderRadius:99,backgroundColor:'rgba(16,185,129,0.22)'}}>
            <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:11,color:'#A7F3D0'}}>{offer.paymentMethod==='wallet'?'Yamu Wallet':offer.paymentMethod==='card'?screenText('flowCard'):offer.paymentMethod==='lankaqr'?'LankaQR':t('cash')}</Text>
          </View>
        </View>
        <Text style={{fontFamily:'Fraunces_800ExtraBold',fontSize:24,color:theme.gold}}>{screenText('copyEstimate')}{fare(netMinor)}</Text>
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:6,alignItems:'center'}}>
          <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:12,color:'rgba(255,255,255,0.9)'}}>{screenText('copyGrossFare')} {fare(offer.fareMinor)}</Text>
          {offer.mapDetails?.meters!=null&&<Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:12,color:'#A7F3D0'}}>{'· '}{(offer.mapDetails.meters/1000).toFixed(1)}{' km'}</Text>}
          {offer.mapDetails?.durationSeconds!=null&&<Text style={{fontFamily:'PlusJakartaSans_500Medium',fontSize:12,color:'rgba(255,255,255,0.78)'}}>{'· ~'}{Math.ceil(offer.mapDetails.durationSeconds/60)} {screenText('copyMinutesAbbr')}</Text>}
        </View>
      </View>
      <View accessibilityLabel={seconds?seconds+' seconds to accept':screenText('uiOfferExpired')}
        style={{width:64,height:64,alignItems:'center',justifyContent:'center'}}>
        <Svg width={64} height={64} viewBox="0 0 60 60" style={{position:'absolute'}} accessible={false}>
          <Circle cx={30} cy={30} r={25} fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.24)" strokeWidth={5}/>
          <Circle cx={30} cy={30} r={25} fill="none" stroke={theme.gold} strokeWidth={5}
            strokeLinecap="round" strokeDasharray={circumference}
            strokeDashoffset={circumference*(1-Math.min(seconds/45,1))} rotation={-90} origin="30, 30"/>
        </Svg>
        <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:15,color:'#FFFFFF'}}>{seconds}{'s'}</Text>
      </View>
    </View>
    <View style={{padding:16,gap:12,backgroundColor:theme.surface}}>
    {offer.pickupAt && <Text style={styles.body}>{screenText('copyScheduledAt')} {pickupTime(offer.pickupAt)}</Text>}
    <RouteCard pickup={offer.pickup} dropoff={offer.dropoff}/>
    {!!offer.discountMinor&&<Text style={styles.body}>{t('originalFare')} {fare(offer.originalFareMinor??offer.fareMinor)} · {t('discount')} {fare(offer.discountMinor)}</Text>}
    {offer.mapDetails?.ridePackage&&<Text style={styles.body}>{t('hireTerms',{hours:offer.mapDetails.ridePackage.hours,km:offer.mapDetails.ridePackage.includedKm})}</Text>}
    {!!offer.mapDetails?.stops?.length&&<Text style={styles.body}>{t('viaCount',{count:offer.mapDetails.stops.length})}</Text>}
    {declining ? <View style={{gap:8,padding:12,borderRadius:12,backgroundColor:theme.bg,borderWidth:1,borderColor:theme.border}}>
      <Text style={styles.heading}>{t('declineReasonTitle')}</Text>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
        {(['declineTooFar','declineBreak','declineTraffic','declineOther'] as const).map(reason=><Pressable key={reason} accessibilityRole="button" disabled={disabled||!seconds} onPress={()=>respond('decline')}
          style={({pressed})=>({paddingHorizontal:12,paddingVertical:9,borderRadius:99,backgroundColor:theme.surface,borderWidth:1,borderColor:theme.border,opacity:pressed?0.7:1})}>
          <Text style={[styles.body,{fontSize:13}]}>{t(reason)}</Text>
        </Pressable>)}
      </View>
      <View style={{flexDirection:'row',gap:8}}>
        <View style={{flex:1}}><Button secondary label={t('back')} disabled={disabled} onPress={()=>setDeclining(false)}/></View>
        <View style={{flex:1}}><Button icon="close" secondary label={t('declineSkip')} disabled={disabled||!seconds} onPress={()=>respond('decline')}/></View>
      </View>
    </View> : <View style={{flexDirection:'row',gap:8}}>
      <View style={{flex:2.5}}><Button secondary label={t('decline')} disabled={disabled || !seconds} onPress={() => setDeclining(true)} /></View>
      <View style={{flex:3.5}}><PulseHalo active={!disabled && seconds > 0} color={theme.gold} radius={16}><Button icon="check" label={t('accept')} disabled={disabled || !seconds} onPress={() => respond('accept')} /></PulseHalo></View>
    </View>}
    </View>
  </View></Reveal>;
}

function ConnectionNotice({stale, retry}: {stale: boolean; retry: () => void}) {
  const {t} = useLanguage();
  return <>{stale && <View accessibilityRole="alert" style={{flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:12,paddingVertical:9,borderRadius:12,backgroundColor:theme.goldSoft,borderWidth:1,borderColor:'#F3C669'}}><View style={{width:8,height:8,borderRadius:4,backgroundColor:'#D97706'}}/><Text style={[styles.body,{flex:1,fontSize:13,color:'#7C4A03'}]}>{t('stale')}</Text>
        <Pressable accessibilityRole="button" hitSlop={6} onPress={retry} style={{minHeight:44,justifyContent:'center'}}>
          <Text style={{fontWeight:'700',color:'#0B3F36'}}>{t('uiRetryNow')}</Text>
        </Pressable></View>}</>;
}

function PickupKeypad({busy, stale, start}: {
  busy: boolean;
  stale: boolean;
  start: (code: string) => Promise<void>;
}) {
  const {t}=useLanguage();
  const [pin, setPin] = useState('');
  const [keypad] = useState(() => createPickupPin(setPin));
  // Cancel on assignment loss, unmount or a connectivity change. Recovery
  // must never submit an old PIN without a new driver action.
  useLayoutEffect(() => keypad.cancel, [keypad, busy, stale]);

  return <>
        <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
          <View style={{width:42,height:42,borderRadius:12,backgroundColor:theme.goldSoft,borderWidth:1,borderColor:theme.gold,alignItems:'center',justifyContent:'center'}}><Icon name="lock" size={20} color={theme.teal}/></View>
          <View style={{flex:1}}><Text style={styles.heading}>{t('askPin')}</Text><Text style={styles.muted}>{t('pinInstructions')}</Text></View>
        </View>
        <View accessibilityLabel={t('pickupCode')} accessibilityRole="text" style={{flexDirection:'row',justifyContent:'center',gap:8}}>
          {Array.from({length:4},(_,index)=><View key={index} style={{width:48,height:52,borderWidth:1.5,borderColor:index===pin.length?theme.teal:theme.borderStrong,backgroundColor:theme.bg,borderRadius:10,alignItems:'center',justifyContent:'center'}}>
            <Text style={[styles.pin,{fontSize:22,letterSpacing:0}]}>{pin[index]??'•'}</Text>
          </View>)}
        </View>
        <View style={{gap:6}}>
          {['123','456','789','C0⌫'].map(row=><View key={row} style={{flexDirection:'row',gap:6}}>
            {[...row].map(key=>{
              const editing=key==='C'||key==='⌫';
              const disabled=busy||stale||(editing?!pin:pin.length===4);
              return <Pressable key={key} accessibilityRole="button" accessibilityLabel={key==='C'?t('clearPickupPin'):key==='⌫'?t('deletePickupDigit'):key}
                disabled={disabled} accessibilityState={{disabled}}
                onPress={() => keypad.press(key, start)}
                style={({pressed})=>({flex:1,minHeight:49,alignItems:'center',justifyContent:'center',borderRadius:10,
                  backgroundColor:editing?theme.surface2:theme.bg,borderWidth:1,borderColor:theme.border,opacity:disabled||pressed?0.45:1})}>
                {editing?<Icon name={key==='C'?'x':'close'} size={18} color={theme.teal}/>:<Text style={styles.heading}>{key}</Text>}
              </Pressable>;
            })}
          </View>)}
        </View>
        <Button icon="key" label={t('startRide')} disabled={busy || stale || pin.length !== 4}
          onPress={() => void keypad.submit(start)} />
  </>;
}

function Driver({revealOffer}: {revealOffer?: () => void}) {
  const {t}=useLanguage();
  const [trip, setTrip] = useState<Trip>();
  const ride = useRef<Trip | undefined>(undefined);
  const generation = useRef(0);
  const [check, setCheck] = useState<Check>();
  const [offers, setOffers] = useState<Offer[]>([]);
  const firstOffer = !trip && check?.status === 'approved' ? offers[0]?.id : undefined;
  useLayoutEffect(() => {
    if (firstOffer) revealOffer?.();
  }, [firstOffer, revealOffer]);
  const seenOfferIds = useRef<Set<string>>(new Set());
  useEffect(() => {
    for (const o of offers) {
      if (!seenOfferIds.current.has(o.id)) {
        seenOfferIds.current.add(o.id);
        alertNewOffer(locationLabel(o.pickup, 'Pickup'), locationLabel(o.dropoff, screenText('flowDestination')), fare(o.fareMinor));
      }
    }
  }, [offers]);
  const [todayEarnings, setTodayEarnings] = useState<{ today: number; rides: number }>();
  const [financeInfo, setFinanceInfo] = useState<{ balance?: { balanceMinor: number }; commissionLimitMinor?: number; ridesHidden?: boolean; commissionCard?: { id: string; brand: string; last4: string } | null }>();
  const [prefs, setPrefs] = useState<{ destinationLabel: string | null; acceptNextRide: boolean }>({ destinationLabel: null, acceptNextRide: false });
  const [platformCfg, setPlatformCfg] = useState<{ dailyQuestTargetRides: number; dailyQuestBonusLkr: number; docExpiryWarningDays: number; announcementBanner?: string }>({ dailyQuestTargetRides: 5, dailyQuestBonusLkr: 500, docExpiryWarningDays: 30 });
  const [zoneNames, setZoneNames] = useState<string[]>([]);
  const [onMyWayOpen, setOnMyWayOpen] = useState(false);
  const [destInput, setDestInput] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [stale, setStale] = useState(false);
  const [releaseFor,setReleaseFor]=useState<string>();
  const [cashTripId,setCashTripId]=useState<string>();
  const [lankaQr,setLankaQr]=useState<{tripId:string;reference:string;amountMinor:number;qrImageBase64:string}>();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState('');

  function clearAssignment(){
    ride.current=undefined;
    setTrip(undefined);setCashTripId(undefined);setLankaQr(undefined);
    setOffers([]);setReleaseFor(undefined);setError('');
  }

  function apply(value: Trip) {
    if (ride.current?.id === value.id && ride.current.version > value.version) return;
    if (ride.current?.id === value.id && ride.current.status === 'in_progress' && value.status === 'completed') {
      setCashTripId(undefined);
      setError('');
    }
    ride.current = value;
    setTrip(value);
  }
  const refresh = useCallback(async (signal: AbortSignal) => {
    if (pending.current) return;
    const observed = ride.current;
    try {
      if (observed) {
        if (!['completed', 'cancelled'].includes(observed.status) ||
          (observed.status==='completed' && ['card','lankaqr'].includes(observed.paymentMethod??'') && observed.paymentStatus!=='refunded')) {
          const [latest, incoming] = await Promise.all([
            request<Trip>('trips/' + observed.id, undefined, signal),
            observed.status === 'in_progress'
              ? request<Offer[]>('drivers/me/offers', undefined, signal).catch(() => null)
              : Promise.resolve(null),
          ]);
          if (!signal.aborted && ride.current === observed && !pending.current) {
            apply(latest);
            if (incoming) setOffers(incoming);
          }
        }
      } else {
        const version = generation.current;
        const active=await request<{ trip: Trip | null }>('trips/active',undefined,signal);
        if(signal.aborted || ride.current || pending.current)return;
        if(active.trip){
          apply(active.trip);
          setOffers([]);
          setLoaded(true);
          setStale(false);
          return;
        }
        const [incoming, verification, totals, savedPrefs, pubCfg, zones, fin] = await Promise.all([
          request<Offer[]>('drivers/me/offers', undefined, signal).catch(() => null),
          request<Check>('drivers/me/verification', undefined, signal).catch(() => null),
          request<{ today: number; rides: number }>('earnings', undefined, signal).catch(() => null),
          request<{ destinationLabel: string | null; acceptNextRide: boolean }>('drivers/me/preferences', undefined, signal).catch(() => null),
          request<{ dailyQuestTargetRides: number; dailyQuestBonusLkr: number; docExpiryWarningDays: number; announcementBanner?: string }>('config/public', undefined, signal).catch(() => null),
          request<{ pickup: string }[]>('drivers/me/zones', undefined, signal).catch(() => null),
          request<{ balance?: { balanceMinor: number }; commissionLimitMinor?: number; ridesHidden?: boolean; commissionCard?: { id: string; brand: string; last4: string } | null }>('finance', undefined, signal).catch(() => null),
        ]);
        if (!signal.aborted && !ride.current && !pending.current) {
          setOffers(incoming ?? []);
          if (verification && version === generation.current) setCheck(verification);
          if (totals) setTodayEarnings(totals);
          if (savedPrefs) setPrefs(savedPrefs);
          if (pubCfg) setPlatformCfg(pubCfg);
          if (zones?.length) setZoneNames([...new Set(zones.map(z => z.pickup))].slice(0, 8));
          if (fin) setFinanceInfo(fin);
          if (!verification || !incoming) throw new Error();
        }
      }
      if (!signal.aborted) { setLoaded(true); setStale(false); }
    } catch (failure) {
      if(signal.aborted)return;
      if(observed && ride.current===observed && !pending.current && (failure as {status?:number})?.status===404){
        clearAssignment();
        setStale(true);
        retryRefresh();
      }else setStale(true);
      return false;
    }
  }, []);
  const retryRefresh=useForegroundRefresh(refresh, 'dispatch', !!trip && ['assigned','arrived','in_progress'].includes(trip.status));
  useEffect(()=>{void setupOfferChannel().catch(()=>{});},[]);

  const pickupId = trip?.status === 'arrived' ? trip.id : undefined;
  async function startRide(pin: string) {
    if (!pickupId || ride.current?.id !== pickupId || ride.current.status !== 'arrived' || pending.current || stale) return;
    await action(async () => {
      const started = await request<Trip>('trips/' + pickupId + '/start', { pin });
      if (ride.current?.id === pickupId) apply(started);
    });
  }

  async function action(work: () => Promise<void>) {
    if (pending.current) return;
    setError(''); pending.current = true; setBusy(true);
    try { await work(); notifySync('dispatch'); }
    catch (failure) { setError(failure instanceof Error ? failure.message : screenText('uiCouldNotUpdateThisRide')); }
    finally { pending.current = false; setBusy(false); retryRefresh(); }
  }
  return <>
    {trip &&
      <Reveal key={trip.status}><Text accessibilityRole="header" style={styles.title}>{t(trip.status)}</Text></Reveal>}

    <ConnectionNotice stale={stale} retry={retryRefresh}/>
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {trip ? <>
      {!!revealOffer && !['completed','cancelled'].includes(trip.status)&&<DriverMap trip={trip} compact={trip.status==='arrived'}/>}
      <View style={[styles.card,{borderTopLeftRadius:24,borderTopRightRadius:24,marginTop:!['completed','cancelled'].includes(trip.status)?-18:0}]}>
      <View accessible={false} style={{width:40,height:4.5,borderRadius:99,backgroundColor:theme.borderStrong,alignSelf:'center'}}/>
      {['assigned','arrived','in_progress','completed'].includes(trip.status)&&<View style={{flexDirection:'row',gap:5}}>
        {(['assigned','arrived','in_progress','completed'] as const).map((step,idx)=>{
          const cur=(['assigned','arrived','in_progress','completed'] as const).indexOf(trip.status as 'assigned'|'arrived'|'in_progress'|'completed');
          const lbl=['Pickup','Arrived','On trip','Done'][idx];
          return <View key={step} style={{flex:1,minHeight:32,justifyContent:'center',alignItems:'center',borderRadius:9,backgroundColor:idx===cur?theme.goldSoft:idx<cur?theme.emeraldSoft:theme.surface2,borderWidth:1,borderColor:idx===cur?theme.gold:idx<cur?theme.emeraldBorder:theme.border}}>
            <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:idx===cur?theme.teal:idx<cur?'#065F46':theme.muted}}>{lbl}</Text>
          </View>;
        })}
      </View>}
      {trip.pickupAt && <Text style={styles.body}>{screenText('copyScheduledAt')} {pickupTime(trip.pickupAt)}</Text>}
      {(trip.status==='assigned'||trip.status==='in_progress') && <TrafficEta key={trip.id+trip.status+trip.version} id={trip.id} phase={trip.status}/>}
      {trip.status==='assigned'?<View style={{flexDirection:'row',alignItems:'center',gap:12,padding:12,borderRadius:14,backgroundColor:theme.bg,borderWidth:1,borderColor:theme.border}}>
        <View style={{width:44,height:44,borderRadius:22,backgroundColor:theme.teal,alignItems:'center',justifyContent:'center'}}><Icon name="mapPin" color="#FFFFFF"/></View>
        <View style={{flex:1}}><Text style={styles.muted}>{t('pickup')}</Text><Text style={styles.heading}>{locationLabel(trip.pickup,t('pickupPin'))}</Text>{!!trip.guestName&&<Text style={styles.body}>{trip.guestName}</Text>}</View>
      </View>:trip.status!=='arrived'&&<RouteCard pickup={trip.pickup} dropoff={trip.dropoff}/>}
      {trip.status!=='arrived'&&!!trip.categoryName&&<Text style={styles.heading}>{packageLabel(trip.categoryName)}</Text>}
      <PickupWait trip={trip} disabled={busy||stale} onNoShow={()=>Alert.alert(t('noShow'),t('confirmNoShow'),[{text:t('keepWaiting'),style:'cancel'},{text:t('confirmNoShow'),onPress:()=>void action(async()=>apply(await request<Trip>('trips/'+trip.id+'/no-show',{})))}])}/>
      {!!trip.discountMinor&&<Text style={styles.body}>{t('originalFare')} {fare(trip.originalFareMinor??trip.fareMinor)} · {t('discount')} {fare(trip.discountMinor)}</Text>}
      {!!trip.waitingMinor&&<Text style={styles.body}>{t('waitIncluded')} · {fare(trip.waitingMinor)}</Text>}
      {!!trip.cancellationMinor&&<Text style={styles.body}>{t('cancellationFee')} · {fare(trip.cancellationMinor)} · {t('uncollected')}</Text>}

      {trip.guestName && <Text style={styles.body}>{t('guest')} · {trip.guestName}</Text>}
      {trip.mapDetails?.stops?.map((p,i)=><Text key={i} style={styles.muted}>{screenText('copyStopAt')} {i+1} {screenText('copyPinAt')}{i<(trip.completedStops??0)?screenText('stopDone'):''}</Text>)}

      {trip.status === 'completed' ? <><FareReceipt trip={trip} /><PassengerRating key={trip.id} trip={trip}/></> : trip.status!=='arrived'&&<Text style={styles.body}>{fare(trip.fareMinor)} · {trip.paymentMethod==='card'?`${t('flowCard')} · ${trip.paymentStatus==='paid'?t('receiptPaid'):trip.paymentStatus==='failed'?t('receiptFailed'):trip.paymentStatus==='refunded'?t('receiptRefunded'):t('receiptPending')}`:trip.paymentMethod==='lankaqr'?`LankaQR · ${trip.paymentStatus==='paid'?t('receiptPaid'):trip.paymentStatus==='refunded'?t('receiptRefunded'):screenText('uiScanToPay')}`:trip.paymentMethod==='wallet'?`Yamu Wallet · ${t('receiptPaid')}`:t('cash')}</Text>}
      {trip.paymentMethod==='lankaqr'&&['arrived','in_progress'].includes(trip.status)&&<View style={{padding:13,borderRadius:14,backgroundColor:trip.paymentStatus==='paid'?theme.emeraldRowBg:theme.bg,borderWidth:1,borderColor:trip.paymentStatus==='paid'?theme.emeraldBorder:theme.border,gap:8}}>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:theme.teal}]}>{screenText('uiLankaqrPayment')}</Text>
          <View style={{paddingHorizontal:9,paddingVertical:3,borderRadius:99,backgroundColor:trip.paymentStatus==='paid'?theme.emeraldSoft:theme.goldSoft}}>
            <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:trip.paymentStatus==='paid'?theme.emerald:'#92400E'}}>{trip.paymentStatus==='paid'?t('receiptPaid'):trip.paymentStatus==='failed'?t('receiptFailed'):trip.paymentStatus==='refunded'?t('receiptRefunded'):t('receiptPending')}</Text>
          </View>
        </View>
        {trip.paymentStatus!=='paid'&&trip.paymentStatus!=='refunded'&&<>
          {lankaQr?.tripId===trip.id && lankaQr.amountMinor===trip.fareMinor+(trip.tipMinor??0) && !stale ? <View style={{alignItems:'center',gap:6,paddingVertical:6}}>
            <Image source={{uri:'data:image/png;base64,'+lankaQr.qrImageBase64}} style={{width:210,height:210,borderRadius:12,backgroundColor:'#FFFFFF'}} resizeMode="contain"/>
            <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:theme.teal}]}>{fare(lankaQr.amountMinor)}</Text>
            <Text style={[styles.muted,{fontSize:11}]}>{screenText('copyBankScan')} {lankaQr.reference}</Text>
          </View> : <Button secondary icon="qr" label={screenText('uiShowLankaqrForRider')} disabled={busy||stale} onPress={()=>void action(async()=>{
            const qr=await request<{reference:string;amountMinor:number;qrImageBase64:string}>('payments/trips/'+trip.id+'/lankaqr',{});
            setLankaQr({tripId:trip.id,reference:qr.reference,amountMinor:qr.amountMinor,qrImageBase64:qr.qrImageBase64});
          })}/>}
          <Button icon="check" label={screenText('uiCheckBankConfirmation')} disabled={busy||stale} onPress={()=>void action(async()=>{
            await request('payments/trips/'+trip.id+'/lankaqr/confirm',{});
            apply(await request<Trip>('trips/'+trip.id));
            setLankaQr(undefined);
          })}/>
        </>}
      </View>}

      {['assigned','in_progress'].includes(trip.status) && <Button icon="navigation" secondary label={trip.status==='assigned'?t('navigatePickup'):t('navigateStop')} onPress={() => {
        const stop = trip.status === 'assigned' ? 'pickup' : 'dropoff';
        const point = trip.status==='in_progress' ? trip.mapDetails?.stops?.[trip.completedStops??0]??trip.mapDetails?.dropoff : trip.mapDetails?.[stop];
        const destination = point ? point.latitude + ',' + point.longitude : trip[stop] + ', Sri Lanka';
        void Linking.openURL('https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(destination) + '&travelmode=driving')
          .catch(() => setError(t('mapsError')));
      }} />}
      {trip.status === 'assigned' && <Button icon="pin" label={t('arrival')} disabled={busy || stale} onPress={() => void action(async () => apply(await request<Trip>('trips/' + trip.id + '/arrive', {})))} />}
      {trip.status === 'arrived' && <PickupKeypad key={trip.id} busy={busy} stale={stale} start={startRide} />}
      {trip.status==='in_progress' && <Pressable accessibilityRole="switch" accessibilityState={{checked:prefs.acceptNextRide}} disabled={busy||stale}
        onPress={()=>void action(async()=>{
          const next=await request<{destinationLabel:string|null;acceptNextRide:boolean}>('drivers/me/preferences',{acceptNextRide:!prefs.acceptNextRide});
          setPrefs(next);
        })}
        style={({pressed})=>({flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,padding:12,borderRadius:12,
          backgroundColor:prefs.acceptNextRide?theme.emeraldSoft:theme.bg,
          borderWidth:1,borderColor:prefs.acceptNextRide?theme.emeraldBorder:theme.border,opacity:pressed?0.75:1})}>
        <View style={{flex:1,gap:2}}>
          <Text style={[styles.body,{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:theme.teal}]}>{screenText('uiBackToBackNextRide')}</Text>
          <Text style={[styles.muted,{fontSize:12}]}>{prefs.acceptNextRide?'Ready to queue next offer near dropoff':'Paused until this ride ends'}</Text>
        </View>
        <View style={{paddingHorizontal:10,paddingVertical:5,borderRadius:99,backgroundColor:prefs.acceptNextRide?theme.teal:theme.surface2}}>
          <Text style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:prefs.acceptNextRide?'#FFFFFF':theme.muted}}>{prefs.acceptNextRide?'ON':'OFF'}</Text>
        </View>
      </Pressable>}
      {trip.status==='in_progress' && prefs.acceptNextRide && offers.length > 0 && <View style={{padding:13,borderRadius:14,backgroundColor:theme.goldSoft,borderWidth:1.4,borderColor:theme.gold,gap:4}}>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <Text style={[styles.body,{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:theme.teal}]}>{screenText('copyQueuedRide')}{offers.length}{')'}</Text>
          <Text style={[styles.body,{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:'#92400E'}]}>{fare(offers[0].fareMinor)}</Text>
        </View>
        <Text numberOfLines={1} style={[styles.muted,{fontSize:12,color:theme.ink}]}>{offers[0].pickup} {'→'} {offers[0].dropoff}</Text>
        <Text style={[styles.muted,{fontSize:11}]}>{screenText('uiFinishThisRideToAcceptYourQueued')}</Text>
      </View>}
      {trip.status==='in_progress' && (trip.completedStops??0)<(trip.mapDetails?.stops?.length??0) && <Button icon="check" label={'Complete stop '+((trip.completedStops??0)+1)} disabled={busy||stale} onPress={()=>void action(async()=>apply(await request<Trip>('trips/'+trip.id+'/stop-complete',{version:trip.version})))}/>}
      {trip.status === 'in_progress' && (trip.completedStops??0)>=(trip.mapDetails?.stops?.length??0) && <Button icon="receipt" label={t('finishRide')} disabled={busy || stale} onPress={()=>{setError('');setCashTripId(trip.id);}} />}
      {cashTripId===trip.id&&trip.status==='in_progress'&&<Modal transparent animationType="none" onRequestClose={()=>{if(!busy)setCashTripId(undefined);}}>
        <View style={{flex:1,backgroundColor:'rgba(11,63,54,0.52)',justifyContent:'flex-end'}}>
          <Reveal pop duration={320}><SafeAreaView accessibilityViewIsModal edges={['bottom']} style={{backgroundColor:theme.surface,borderTopLeftRadius:24,borderTopRightRadius:24,padding:18,gap:12,borderTopWidth:1,borderColor:theme.border}}>
            <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8}}>
              <Text accessibilityRole="header" style={[styles.heading,{flex:1}]}>{trip.paymentMethod==='cash'?t('collectCash'):t('finishRide')}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t('back')} disabled={busy} onPress={()=>setCashTripId(undefined)}
                style={{width:40,height:40,borderRadius:20,alignItems:'center',justifyContent:'center',backgroundColor:theme.surface2}}>
                <Icon name="close" size={18} color={theme.teal}/>
              </Pressable>
            </View>
            <Text style={[styles.title,{textAlign:'center'}]}>{fare(trip.fareMinor)}</Text>
            {(trip.paymentMethod==='card'||trip.paymentMethod==='lankaqr')&&<Text style={[styles.muted,{textAlign:'center'}]}>
              {trip.paymentMethod==='card'?t('flowCard'):'LankaQR'} · {trip.paymentStatus==='paid'?t('receiptPaid'):trip.paymentStatus==='refunded'?t('receiptRefunded'):trip.paymentStatus==='failed'?t('receiptFailed'):t('receiptPending')}
            </Text>}
            {trip.paymentMethod==='wallet'&&<Text style={[styles.muted,{textAlign:'center'}]}>{screenText('uiPaidViaYamuWalletDoNotCollect')}</Text>}
            <ConnectionNotice stale={stale} retry={retryRefresh}/>
            {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
            <Button icon={trip.paymentMethod==='card'||trip.paymentMethod==='lankaqr'||trip.paymentMethod==='wallet'?'check':'cash'} label={trip.paymentMethod==='card'?screenText('uiCompleteCardRide'):trip.paymentMethod==='lankaqr'?screenText('uiCompleteLankaqrRide'):trip.paymentMethod==='wallet'?screenText('uiCompleteWalletRide'):t('cashConfirm')} disabled={busy||stale} onPress={()=>void action(async()=>{
              try {
                apply(await request<Trip>('trips/'+trip.id+'/complete',{}));
              } catch (failure) {
                const status=(failure as {status?:number})?.status;
                if (status && status < 500) throw failure;
                // The receipt may already exist. Block another tap until a fresh read.
                setStale(true);
              }
            })}/>
          </SafeAreaView></Reveal>
        </View>
      </Modal>}
      {trip.status==='arrived'&&<View style={[styles.card,{backgroundColor:theme.bg}]}><RouteCard pickup={trip.pickup} dropoff={trip.dropoff}/><Text style={styles.heading}>{fare(trip.fareMinor)} · {trip.paymentMethod==='card'?screenText('flowCard'):trip.paymentMethod==='lankaqr'?'LankaQR':trip.paymentMethod==='wallet'?'Yamu Wallet':t('cash')}</Text></View>}
      <Safety trip={trip} tripId={['assigned','arrived','in_progress'].includes(trip.status)?trip.id:undefined}/>
      {['assigned','arrived','in_progress'].includes(trip.status)&&<>
        <Button secondary icon="phone" label={screenText('voiceOptions')} disabled={busy||stale} onPress={()=>void action(async()=>{
          confirmRideCall(await request<RideCall>('trips/'+trip.id+'/call',{}));
        })}/>
        <TripChat key={'chat:'+trip.id+':'+(trip.dispatchRound??0)} round={trip.dispatchRound??0} id={trip.id}/><TripSharing key={'share:'+trip.id} id={trip.id}/>
      </>}
      {['assigned','arrived'].includes(trip.status) && (releaseFor===trip.id ?
        <View style={[styles.card,{gap:10}]}>
          <Text accessibilityRole="header" style={styles.heading}>{t('releaseWhy')}</Text>
          <Text style={styles.body}>{t('releaseInfo')}</Text>
          {(['vehicle','pickup','personal'] as const).map(reason=>{
            const label=t(reason==='vehicle'?'releaseVehicle':reason==='pickup'?'releasePickup':'releasePersonal');
            return <Button key={reason} secondary label={label} disabled={busy||stale}
              onPress={()=>Alert.alert(t('releaseTitle'),label+'\n\n'+t('releaseInfo'),[
                {text:t('keepRide'),style:'cancel'},
                {text:t('releaseRide'),style:'destructive',onPress:()=>void action(async()=>{
                  await request('trips/'+trip.id+'/release',{reason,version:trip.version});
                  clearAssignment();
                })},
              ])}/>;
          })}
          <Button label={t('keepRide')} disabled={busy} onPress={()=>setReleaseFor(undefined)}/>
        </View> :
        <Button icon="close" secondary label={t('releaseRide')} disabled={busy||stale} onPress={()=>setReleaseFor(trip.id)}/>
      )}
      <LocationSharing tripId={['assigned','arrived','in_progress'].includes(trip.status)?trip.id:undefined}/>
      {['completed','cancelled'].includes(trip.status) && <Button icon="home" label={t('backOffers')} onPress={() => { ride.current = undefined; setTrip(undefined); setOffers([]); }} />}
    </View></> : <>
      {!check ? <YamuLoader label={screenText('uiCheckingVerification')}/> : check.status!=='approved'&&
        <Verification key={check.revision ?? 'new'} check={check} submitted={next => { generation.current++; setCheck(next); }} />}
      {check?.status === 'approved' && <>
      {offers.length > 0 && offers.map(offer => <OfferCard key={offer.id} offer={offer} disabled={busy || stale}
        respond={decision => void action(async () => {
          const path = 'offers/' + offer.id + '/' + decision;
          if (decision === 'accept') apply(await request<Trip>(path, {}));
          else {
            await request(path, {});
            setOffers(current => current.filter(item => item.id !== offer.id));
          }
        })} />)}
      {!!revealOffer && <DriverMap overlay={<View pointerEvents="none" style={{position:'absolute',top:12,left:12,right:12,flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',alignItems:'center',gap:6}}>
        {todayEarnings&&<View style={{flexDirection:'row',alignItems:'center',gap:7,maxWidth:'100%',paddingHorizontal:12,paddingVertical:7,borderRadius:99,backgroundColor:'rgba(11,63,54,0.94)',borderWidth:1.5,borderColor:theme.gold}}>
          <Icon name="wallet" size={16} color={theme.gold}/>
          <Text numberOfLines={1} style={{color:'#FFFFFF',fontFamily:'PlusJakartaSans_700Bold',fontSize:13,flexShrink:1}}>{screenText('copyTodayAmount')} {fare(todayEarnings.today)}</Text>
        </View>}
        {!!prefs.destinationLabel&&<View style={{maxWidth:'100%',flexDirection:'row',alignItems:'center',gap:5,paddingHorizontal:11,paddingVertical:7,borderRadius:99,backgroundColor:theme.gold}}>
          <Icon name="navigation" size={14} color={theme.teal}/>
          <Text numberOfLines={1} style={{color:theme.teal,fontFamily:'PlusJakartaSans_700Bold',fontSize:12,flexShrink:1}}>{prefs.destinationLabel}</Text>
        </View>}
      </View>}/>}
      <Reveal duration={260}><View style={[styles.card,{borderTopLeftRadius:24,borderTopRightRadius:24,marginTop:-18}]}>
        <View accessible={false} style={{width:40,height:4.5,borderRadius:99,backgroundColor:theme.borderStrong,alignSelf:'center'}}/>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <View style={{flexDirection:'row',alignItems:'center',gap:6,paddingHorizontal:10,paddingVertical:5,borderRadius:99,backgroundColor:theme.emeraldSoft,borderWidth:1,borderColor:theme.emeraldBorder}}>
            <Icon name="shield" size={14} color={theme.emerald}/>
            <Text style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:theme.teal}}>{t('verifiedPartner')}</Text>
          </View>
          {todayEarnings&&<Text style={[styles.muted,{fontSize:12}]}>{todayEarnings.rides} {todayEarnings.rides===1?'ride':'rides'}</Text>}
        </View>
        {!!platformCfg.announcementBanner&&<View style={{padding:10,borderRadius:12,backgroundColor:theme.emeraldSoft,borderWidth:1,borderColor:theme.emeraldBorder}}><Text style={[styles.body,{fontSize:13,color:theme.teal}]}>{platformCfg.announcementBanner}</Text></View>}
        {financeInfo?.ridesHidden ? <View style={{padding:14,borderRadius:14,backgroundColor:theme.dangerSoft,borderWidth:1.4,borderColor:theme.dangerBorder,gap:8}}>
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
            <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:'#991B1B',flex:1}]}>{screenText('uiRidesHiddenCommissionDue')}</Text>
            <View style={{paddingHorizontal:8,paddingVertical:3,borderRadius:99,backgroundColor:'#FEE2E2'}}>
              <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:'#B91C1C'}}>{fare(financeInfo.balance?.balanceMinor??0)}</Text>
            </View>
          </View>
          <Text style={[styles.muted,{fontSize:12,color:'#7F1D1D'}]}>{screenText('copyLimitReached')} {fare(financeInfo.commissionLimitMinor??0)} {screenText('copySettleFirst')}</Text>
          {financeInfo.commissionCard ? <Button icon="wallet" label={`Pay ${fare(financeInfo.balance?.balanceMinor??0)} (${financeInfo.commissionCard.brand} ••${financeInfo.commissionCard.last4})`} disabled={busy||stale} onPress={()=>void action(async()=>{
            const updated=await request<typeof financeInfo>('finance/settle-card',{});
            if(updated)setFinanceInfo(updated);
          })}/> : <Text style={[styles.muted,{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:'#991B1B'}]}>{screenText('uiAddACommissionCardInProfileTo')}</Text>}
        </View> : (financeInfo?.balance?.balanceMinor??0)>0&&(financeInfo?.commissionLimitMinor??0)>0&&<View style={{padding:12,borderRadius:12,backgroundColor:theme.bg,borderWidth:1,borderColor:theme.border,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <View style={{flex:1}}>
            <Text style={[styles.body,{fontSize:12.5,fontFamily:'PlusJakartaSans_700Bold',color:theme.teal}]}>{screenText('copyDueAmount')} {fare(financeInfo?.balance?.balanceMinor??0)}</Text>
            <Text style={[styles.muted,{fontSize:11}]}>{screenText('copyMaxDebt')} {fare(financeInfo?.commissionLimitMinor??0)} {screenText('copyPauseAt')}</Text>
          </View>
          {financeInfo?.commissionCard&&<Pressable accessibilityRole="button" disabled={busy||stale} onPress={()=>void action(async()=>{
            const updated=await request<typeof financeInfo>('finance/settle-card',{});
            if(updated)setFinanceInfo(updated);
          })} style={({pressed})=>({paddingHorizontal:12,paddingVertical:7,borderRadius:99,backgroundColor:theme.teal,opacity:pressed||busy?0.7:1})}>
            <Text style={{fontSize:11.5,fontFamily:'PlusJakartaSans_700Bold',color:'#FFFFFF'}}>{screenText('uiPayNow')}</Text>
          </Pressable>}
        </View>}
        {(() => {
          const warnDays = platformCfg.docExpiryWarningDays || 30;
          const soon = [
            check?.licenceUntil ? { label: screenText('uiDrivingLicence'), days: Math.ceil((Date.parse(check.licenceUntil) - Date.now()) / 864e5) } : null,
            check?.insuranceUntil ? { label: 'Insurance', days: Math.ceil((Date.parse(check.insuranceUntil) - Date.now()) / 864e5) } : null,
          ].filter((d): d is { label: string; days: number } => Boolean(d && Number.isFinite(d.days) && d.days <= warnDays));
          return soon.length > 0 ? <View style={{flexDirection:'row',alignItems:'center',gap:8,padding:11,borderRadius:12,backgroundColor:theme.goldSoft,borderWidth:1,borderColor:'#F3C669'}}>
            <Icon name="fileCheck" size={18} color="#92400E"/>
            <Text style={[styles.body,{flex:1,fontSize:13,color:'#7C4A03'}]}>{soon[0].label} {soon[0].days <= 0 ? 'expired' : `expires in ${soon[0].days}d`} {screenText('copyRenewNow')}</Text>
          </View> : null;
        })()}
        {todayEarnings&&(() => {
          const target = Math.max(1, platformCfg.dailyQuestTargetRides || 5);
          const bonus = platformCfg.dailyQuestBonusLkr ?? 0;
          return <View style={{padding:13,borderRadius:14,backgroundColor:theme.bg,borderWidth:1,borderColor:theme.border,gap:8,overflow:'hidden'}}>
            <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8}}>
              <Text numberOfLines={1} style={[styles.body,{flex:1,minWidth:0,fontSize:14,fontFamily:'PlusJakartaSans_700Bold',color:theme.teal}]}>{screenText('uiDailyQuest')}</Text>
              <View style={{flexShrink:0,paddingHorizontal:10,paddingVertical:3,borderRadius:99,backgroundColor:todayEarnings.rides>=target?theme.emeraldSoft:theme.goldSoft}}>
                <Text style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:todayEarnings.rides>=target?theme.emerald:'#92400E'}}>{Math.min(todayEarnings.rides,target)} {'/'} {target}</Text>
              </View>
            </View>
            <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8}}>
              <Text numberOfLines={1} style={[styles.muted,{flex:1,minWidth:0,fontSize:12}]}>{screenText('copyGoalStart')} {target} {screenText('copyGoalEnd')}</Text>
              {bonus>0&&<Text numberOfLines={1} style={{flexShrink:0,fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:todayEarnings.rides>=target?theme.emerald:'#92400E'}}>+LKR {bonus} {screenText('copyExtraBonus')}</Text>}
            </View>
            <AnimatedQuestBar percent={Math.min(100,Math.round((todayEarnings.rides/target)*100))} complete={todayEarnings.rides>=target}/>
          </View>;
        })()}
        <LocationSharing/>
        <Pressable accessibilityRole="button" disabled={busy||stale} onPress={()=>{setDestInput(prefs.destinationLabel??'');setOnMyWayOpen(true);}}
          style={({pressed})=>({flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,padding:12,borderRadius:12,
            backgroundColor:prefs.destinationLabel?theme.goldSoft:theme.bg,
            borderWidth:1,borderColor:prefs.destinationLabel?theme.gold:theme.border,opacity:pressed?0.75:1})}>
          <View style={{flexDirection:'row',alignItems:'center',gap:10,flex:1}}>
            <Icon name="navigation" size={18} color={theme.teal}/>
            <View style={{flex:1}}>
              <Text style={[styles.body,{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:theme.teal}]}>{prefs.destinationLabel?'On My Way · '+prefs.destinationLabel:'On My Way filter'}</Text>
              <Text style={[styles.muted,{fontSize:12}]}>{prefs.destinationLabel?'Prioritizing rides heading toward your area':'Set a destination when heading home'}</Text>
            </View>
          </View>
          <Text style={[styles.body,{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:theme.teal}]}>{prefs.destinationLabel?'Edit':'Set'}</Text>
        </Pressable>
        {onMyWayOpen&&<Modal transparent animationType="none" onRequestClose={()=>{if(!busy)setOnMyWayOpen(false);}}>
          <View style={{flex:1,backgroundColor:'rgba(11,63,54,0.52)',justifyContent:'flex-end'}}>
            <Reveal duration={260}><SafeAreaView accessibilityViewIsModal edges={['bottom']} style={{backgroundColor:theme.surface,borderTopLeftRadius:24,borderTopRightRadius:24,padding:18,gap:12,borderTopWidth:1,borderColor:theme.border}}>
              <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
                <Text accessibilityRole="header" style={styles.heading}>{screenText('uiOnMyWayDestination')}</Text>
                <Pressable accessibilityRole="button" disabled={busy} onPress={()=>setOnMyWayOpen(false)} style={{width:40,height:40,borderRadius:20,backgroundColor:theme.surface2,alignItems:'center',justifyContent:'center'}}><Icon name="close" size={18} color={theme.teal}/></Pressable>
              </View>
              <Text style={styles.muted}>{screenText('uiChooseATownOrEnterYourArea')}</Text>
              {zoneNames.length > 0 && <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
                {zoneNames.map(city=><Pressable key={city} accessibilityRole="button" onPress={()=>setDestInput(city)}
                  style={{paddingHorizontal:12,paddingVertical:8,borderRadius:99,backgroundColor:destInput===city?theme.teal:theme.surface2,borderWidth:1,borderColor:destInput===city?theme.teal:theme.border}}>
                  <Text style={{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:destInput===city?'#FFFFFF':theme.ink}}>{city}</Text>
                </Pressable>)}
              </View>}
              <TextInput accessibilityLabel={screenText('uiDestinationArea')} style={styles.input} placeholder={screenText('uiEGDehiwalaKandyTown')} placeholderTextColor={theme.muted} value={destInput} onChangeText={setDestInput} maxLength={80}/>
              <View style={{flexDirection:'row',gap:8}}>
                {!!prefs.destinationLabel&&<View style={{flex:1}}><Button secondary label={screenText('uiClear')} disabled={busy} onPress={()=>void action(async()=>{
                  const next=await request<{destinationLabel:string|null;acceptNextRide:boolean}>('drivers/me/preferences',{destinationLabel:null});
                  setPrefs(next);setOnMyWayOpen(false);
                })}/></View>}
                <View style={{flex:2}}><Button icon="check" label={screenText('uiSaveDestination')} disabled={busy||destInput.trim().length<2} onPress={()=>void action(async()=>{
                  const next=await request<{destinationLabel:string|null;acceptNextRide:boolean}>('drivers/me/preferences',{destinationLabel:destInput.trim()});
                  setPrefs(next);setOnMyWayOpen(false);
                })}/></View>
              </View>
            </SafeAreaView></Reveal>
          </View>
        </Modal>}
        <Text accessibilityRole="header" style={styles.heading}>{offers.length?t('incomingRides'):t('rideRequests')}</Text>
        {!offers.length&&<Text style={styles.muted}>{loaded?t('newRides'):t('checkingRides')}</Text>}
      </View></Reveal>
      <Safety/>
      </>}
    </>}
  </>;
}

export default function App() {
  const [loaded,error]=useFonts({Fraunces_700Bold,Fraunces_800ExtraBold,PlusJakartaSans_400Regular,PlusJakartaSans_500Medium,PlusJakartaSans_700Bold,JetBrainsMono_700Bold});
  if(!loaded&&!error)return null;
  return <LanguageProvider><ScreenRecovery><Shell role="driver">{revealOffer => <Driver revealOffer={revealOffer} />}</Shell></ScreenRecovery></LanguageProvider>;
}
