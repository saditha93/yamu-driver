import {useFonts} from 'expo-font';
import {Fraunces_700Bold,Fraunces_800ExtraBold} from '@expo-google-fonts/fraunces';
import {PlusJakartaSans_400Regular,PlusJakartaSans_500Medium,PlusJakartaSans_700Bold} from '@expo-google-fonts/plus-jakarta-sans';
import {JetBrainsMono_700Bold} from '@expo-google-fonts/jetbrains-mono';
import {LanguageProvider,useLanguage} from './Language';
import {PickupWait} from './PickupWait';
import {Icon,PulseHalo,Reveal,RouteSummary,Tile,StatusIllustration,YamuLoader,locationLabel} from './Design';
import {palette} from './HeritageAssets';
import {Safety} from './Safety';
import {TripChat} from './TripChat';
import {TripSharing} from './TripSharing';
import {TrafficEta} from './TrafficEta';
import {DriverMap} from './DriverMap';
import {alertNewOffer,setupOfferChannel} from './RideAlerts';
import { Verification, type Check } from './Verification';
import { LocationSharing } from './LocationSharing';
import { useEffect, useCallback, useRef, useState } from 'react';
import Svg, {Circle} from 'react-native-svg';
import { Alert, Animated, Easing, Image, Linking, Modal, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fare, request, type Trip } from './client';
import {Shell} from './Shell';
import {Button,CashReceipt,notifySync,styles,useForegroundRefresh} from './Ui';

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
    <View style={{ height: 8, borderRadius: 99, backgroundColor: palette['bg-surface-3'], overflow: 'hidden' }}>
      <Animated.View style={{ width: widthPct, height: 8, borderRadius: 99, backgroundColor: complete ? '#10B981' : palette['brand-accent'], overflow: 'hidden' }}>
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

function OfferCard({ offer, disabled, respond }: {
  offer: Offer; disabled: boolean; respond: (decision: 'accept' | 'decline') => void;
}) {
  const {t}=useLanguage();
  const [seconds, setSeconds] = useState(0);
  const [declining, setDeclining] = useState(false);
  useEffect(() => {
    const remaining = Date.parse(offer.expiresAt) - (offer.serverTime ? Date.parse(offer.serverTime) : Date.now());
    const end = performance.now() + remaining;
    const tick = () => setSeconds(Math.max(0, Math.ceil((end - performance.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [offer.expiresAt, offer.serverTime]);
  const circumference=2*Math.PI*25;
  const netMinor=Math.max(0,Math.round(offer.fareMinor*(1-(offer.commissionBps??1500)/10000)));
  return <Reveal pop duration={320}><View style={[styles.card,{padding:0,overflow:'hidden',borderWidth:2,borderColor:palette['brand-accent'],shadowOpacity:0.18,elevation:6}]}>
    <View style={{backgroundColor:palette['brand-primary'],padding:16,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12}}>
      <View style={{flex:1,gap:4}}>
        <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:6}}>
          <View style={{paddingHorizontal:8,paddingVertical:3,borderRadius:99,backgroundColor:palette['brand-accent']}}>
            <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:10,color:palette.ink,letterSpacing:0.6}}>NEW RIDE</Text>
          </View>
          {!!offer.categoryName&&<View style={{paddingHorizontal:9,paddingVertical:3,borderRadius:99,backgroundColor:'rgba(255,255,255,0.16)'}}><Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:11,color:'white'}}>{offer.categoryName}</Text></View>}
          <View style={{paddingHorizontal:8,paddingVertical:3,borderRadius:99,backgroundColor:'rgba(16,185,129,0.22)'}}>
            <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:11,color:'#A7F3D0'}}>{offer.paymentMethod==='wallet'?'Yamu Wallet':offer.paymentMethod==='card'?'Card':offer.paymentMethod==='lankaqr'?'LankaQR':t('cash')}</Text>
          </View>
        </View>
        <Text style={{fontFamily:'Fraunces_800ExtraBold',fontSize:23,color:palette['brand-accent']}}>You earn ~{fare(netMinor)}</Text>
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:6,alignItems:'center'}}>
          <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:12,color:'rgba(255,255,255,0.88)'}}>Fare {fare(offer.fareMinor)}</Text>
          {offer.mapDetails?.meters!=null&&<Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:12,color:'#A7F3D0'}}>· {(offer.mapDetails.meters/1000).toFixed(1)} km</Text>}
          {offer.mapDetails?.durationSeconds!=null&&<Text style={{fontFamily:'PlusJakartaSans_500Medium',fontSize:12,color:'rgba(255,255,255,0.78)'}}>· ~{Math.ceil(offer.mapDetails.durationSeconds/60)} min</Text>}
        </View>
      </View>
      <View accessibilityLabel={seconds?seconds+' seconds to accept':'Offer expired'}
        style={{width:64,height:64,alignItems:'center',justifyContent:'center'}}>
        <Svg width={64} height={64} viewBox="0 0 60 60" style={{position:'absolute'}} accessible={false}>
          <Circle cx={30} cy={30} r={25} fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.22)" strokeWidth={5}/>
          <Circle cx={30} cy={30} r={25} fill="none" stroke={palette['brand-accent']} strokeWidth={5}
            strokeLinecap="round" strokeDasharray={circumference}
            strokeDashoffset={circumference*(1-Math.min(seconds/45,1))} rotation={-90} origin="30, 30"/>
        </Svg>
        <Text style={{fontFamily:'PlusJakartaSans_700Bold',fontSize:15,color:'white'}}>{seconds}s</Text>
      </View>
    </View>
    <View style={{padding:16,gap:12}}>
    {offer.pickupAt && <Text style={styles.body}>Scheduled · {pickupTime(offer.pickupAt)}</Text>}
    <RouteSummary pickup={offer.pickup} dropoff={offer.dropoff}/>
    {!!offer.discountMinor&&<Text style={styles.body}>{t('originalFare')} {fare(offer.originalFareMinor??offer.fareMinor)} · {t('discount')} {fare(offer.discountMinor)}</Text>}
    {!!offer.mapDetails?.stops?.length&&<Text style={styles.body}>{offer.mapDetails.stops.length} intermediate stops</Text>}
    {declining ? <View style={{gap:8,padding:12,borderRadius:14,backgroundColor:palette['bg-surface-2'],borderWidth:1,borderColor:palette.border}}>
      <Text style={styles.heading}>{t('declineReasonTitle')}</Text>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
        {(['declineTooFar','declineBreak','declineTraffic','declineOther'] as const).map(reason=><Pressable key={reason} accessibilityRole="button" disabled={disabled||!seconds} onPress={()=>respond('decline')}
          style={({pressed})=>({paddingHorizontal:12,paddingVertical:9,borderRadius:99,backgroundColor:palette['bg-surface'],borderWidth:1,borderColor:palette.border,opacity:pressed?0.7:1})}>
          <Text style={[styles.body,{fontSize:13}]}>{t(reason)}</Text>
        </Pressable>)}
      </View>
      <View style={{flexDirection:'row',gap:8}}>
        <View style={{flex:1}}><Button secondary label={t('back')} disabled={disabled} onPress={()=>setDeclining(false)}/></View>
        <View style={{flex:1}}><Button icon="close" secondary label={t('declineSkip')} disabled={disabled||!seconds} onPress={()=>respond('decline')}/></View>
      </View>
    </View> : <View style={{flexDirection:'row',gap:8}}>
      <View style={{flex:2.5}}><Button secondary label={t('decline')} disabled={disabled || !seconds} onPress={() => setDeclining(true)} /></View>
      <View style={{flex:3.5}}><PulseHalo active={!disabled && seconds > 0} color={palette['brand-accent']} radius={18}><Button icon="check" label={t('accept')} disabled={disabled || !seconds} onPress={() => respond('accept')} /></PulseHalo></View>
    </View>}
    </View>
  </View></Reveal>;
}

function Driver() {
  const {t}=useLanguage();
  const [trip, setTrip] = useState<Trip>();
  const ride = useRef<Trip | undefined>(undefined);
  const generation = useRef(0);
  const [check, setCheck] = useState<Check>();
  const [offers, setOffers] = useState<Offer[]>([]);
  const seenOfferIds = useRef<Set<string>>(new Set());
  useEffect(() => {
    for (const o of offers) {
      if (!seenOfferIds.current.has(o.id)) {
        seenOfferIds.current.add(o.id);
        alertNewOffer(locationLabel(o.pickup, 'Pickup'), locationLabel(o.dropoff, 'Destination'), fare(o.fareMinor));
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
  const [pin, setPin] = useState('');
  const [cashTripId,setCashTripId]=useState<string>();
  const [lankaQr,setLankaQr]=useState<{tripId:string;reference:string;amountMinor:number;qrImageBase64:string}>();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState('');

  function apply(value: Trip) {
    if (ride.current?.id === value.id && ride.current.version > value.version) return;
    ride.current = value;
    setTrip(value);
  }
  const refresh = useCallback(async (signal: AbortSignal) => {
    if (pending.current) return;
    const observed = ride.current;
    try {
      if (observed) {
        if (!['completed', 'cancelled'].includes(observed.status)) {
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
        const [active, incoming, verification, totals, savedPrefs, pubCfg, zones, fin] = await Promise.all([
          request<{ trip: Trip | null }>('trips/active', undefined, signal),
          request<Offer[]>('drivers/me/offers', undefined, signal).catch(() => null),
          request<Check>('drivers/me/verification', undefined, signal).catch(() => null),
          request<{ today: number; rides: number }>('earnings', undefined, signal).catch(() => null),
          request<{ destinationLabel: string | null; acceptNextRide: boolean }>('drivers/me/preferences', undefined, signal).catch(() => null),
          request<{ dailyQuestTargetRides: number; dailyQuestBonusLkr: number; docExpiryWarningDays: number; announcementBanner?: string }>('config/public', undefined, signal).catch(() => null),
          request<{ pickup: string }[]>('drivers/me/zones', undefined, signal).catch(() => null),
          request<{ balance?: { balanceMinor: number }; commissionLimitMinor?: number; ridesHidden?: boolean; commissionCard?: { id: string; brand: string; last4: string } | null }>('finance', undefined, signal).catch(() => null),
        ]);
        if (!signal.aborted && !ride.current && !pending.current) {
          if (active.trip) apply(active.trip);
          setOffers(incoming ?? []);
          if (verification && version === generation.current) setCheck(verification);
          if (totals) setTodayEarnings(totals);
          if (savedPrefs) setPrefs(savedPrefs);
          if (pubCfg) setPlatformCfg(pubCfg);
          if (zones?.length) setZoneNames([...new Set(zones.map(z => z.pickup))].slice(0, 8));
          if (fin) setFinanceInfo(fin);
          if (!active.trip && (!verification || !incoming)) throw new Error();
        }
      }
      if (!signal.aborted) { setLoaded(true); setStale(false); }
    } catch { if (!signal.aborted) setStale(true); }
  }, []);
  useForegroundRefresh(refresh, 'dispatch');
  useEffect(()=>{void setupOfferChannel().catch(()=>{});},[]);

  async function action(work: () => Promise<void>) {
    if (pending.current) return;
    setError(''); pending.current = true; setBusy(true);
    try { await work(); notifySync('dispatch'); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not update this ride.'); }
    finally { pending.current = false; setBusy(false); }
  }
  return <>
    {(trip || check?.status!=='approved') &&
      <Reveal key={trip?.status??'verification'}><Text accessibilityRole="header" style={styles.title}>{trip?t(trip.status):t('verification')}</Text></Reveal>}

    {stale && <View accessibilityRole="alert" style={{flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:12,paddingVertical:9,borderRadius:14,backgroundColor:'#FFF4DB',borderWidth:1,borderColor:'#F3C669'}}><View style={{width:8,height:8,borderRadius:4,backgroundColor:'#D97706'}}/><Text style={[styles.body,{flex:1,fontSize:13,color:'#7C4A03'}]}>{t('stale')}</Text></View>}
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {trip ? <>
      {!['completed','cancelled'].includes(trip.status)&&<DriverMap trip={trip} compact={trip.status==='arrived'}/>}
      <View style={[styles.card,{borderTopLeftRadius:28,borderTopRightRadius:28,marginTop:!['completed','cancelled'].includes(trip.status)?-18:0}]}>
      <View accessible={false} style={{width:40,height:5,borderRadius:99,backgroundColor:palette['border-strong'],alignSelf:'center'}}/>
      {['assigned','arrived','in_progress','completed'].includes(trip.status)&&<View style={{flexDirection:'row',gap:5}}>
        {(['assigned','arrived','in_progress','completed'] as const).map((step,idx)=>{
          const cur=(['assigned','arrived','in_progress','completed'] as const).indexOf(trip.status as 'assigned'|'arrived'|'in_progress'|'completed');
          const lbl=['Pickup','Arrived','On trip','Done'][idx];
          return <View key={step} style={{flex:1,minHeight:32,justifyContent:'center',alignItems:'center',borderRadius:9,backgroundColor:idx===cur?palette['brand-accent-soft']:idx<cur?'#E4F3EB':palette['bg-surface-2']}}>
            <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}}>{lbl}</Text>
          </View>;
        })}
      </View>}
      {trip.pickupAt && <Text style={styles.body}>Scheduled · {pickupTime(trip.pickupAt)}</Text>}
      {(trip.status==='assigned'||trip.status==='in_progress') && <TrafficEta key={trip.id+trip.status+trip.version} id={trip.id} phase={trip.status}/>}
      {trip.status==='assigned'?<View style={{flexDirection:'row',alignItems:'center',gap:12,padding:12,borderRadius:16,backgroundColor:palette['bg-surface-2']}}>
        <View style={{width:46,height:46,borderRadius:23,backgroundColor:palette['brand-primary'],alignItems:'center',justifyContent:'center'}}><Icon name="mapPin" color="white"/></View>
        <View style={{flex:1}}><Text style={styles.muted}>{t('pickup')}</Text><Text style={styles.heading}>{locationLabel(trip.pickup,t('pickupPin'))}</Text>{!!trip.guestName&&<Text style={styles.body}>{trip.guestName}</Text>}</View>
      </View>:trip.status!=='arrived'&&<RouteSummary pickup={trip.pickup} dropoff={trip.dropoff}/>}
      {trip.status!=='arrived'&&!!trip.categoryName&&<Text style={styles.heading}>{trip.categoryName}</Text>}
      <PickupWait trip={trip} disabled={busy||stale} onNoShow={()=>Alert.alert(t('noShow'),t('confirmNoShow'),[{text:t('keepWaiting'),style:'cancel'},{text:t('confirmNoShow'),onPress:()=>void action(async()=>apply(await request<Trip>('trips/'+trip.id+'/no-show',{})))}])}/>
      {!!trip.discountMinor&&<Text style={styles.body}>{t('originalFare')} {fare(trip.originalFareMinor??trip.fareMinor)} · {t('discount')} {fare(trip.discountMinor)}</Text>}
      {!!trip.waitingMinor&&<Text style={styles.body}>{t('waitIncluded')} · {fare(trip.waitingMinor)}</Text>}
      {!!trip.cancellationMinor&&<Text style={styles.body}>{t('cancellationFee')} · {fare(trip.cancellationMinor)} · {t('uncollected')}</Text>}

      {trip.guestName && <Text style={styles.body}>{t('guest')} · {trip.guestName}</Text>}
      {trip.mapDetails?.stops?.map((p,i)=><Text key={i} style={styles.muted}>Stop {i+1} · Map pin{i<(trip.completedStops??0)?' · Completed':''}</Text>)}

      {trip.status === 'completed' ? <CashReceipt trip={trip} /> : trip.status!=='arrived'&&<Text style={styles.body}>{fare(trip.fareMinor)} · {trip.paymentMethod==='card'?`Card · ${trip.paymentStatus==='paid'?'Paid':'Pending'}`:trip.paymentMethod==='lankaqr'?`LankaQR · ${trip.paymentStatus==='paid'?'Paid':'Scan to pay'}`:trip.paymentMethod==='wallet'?'Yamu Wallet · Paid':t('cash')}</Text>}
      {trip.paymentMethod==='lankaqr'&&['arrived','in_progress'].includes(trip.status)&&<View style={{padding:13,borderRadius:15,backgroundColor:trip.paymentStatus==='paid'?'#E4F3EB':palette['bg-surface-2'],borderWidth:1,borderColor:trip.paymentStatus==='paid'?'#6EE7B7':palette.border,gap:8}}>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>LankaQR Payment</Text>
          <View style={{paddingHorizontal:9,paddingVertical:3,borderRadius:99,backgroundColor:trip.paymentStatus==='paid'?'#D1FAE5':palette['brand-accent-soft']}}>
            <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:trip.paymentStatus==='paid'?'#047857':'#92400E'}}>{trip.paymentStatus==='paid'?'Paid':'Pending'}</Text>
          </View>
        </View>
        {trip.paymentStatus!=='paid'&&<>
          {lankaQr?.tripId===trip.id ? <View style={{alignItems:'center',gap:6,paddingVertical:6}}>
            <Image source={{uri:'data:image/png;base64,'+lankaQr.qrImageBase64}} style={{width:210,height:210,borderRadius:12,backgroundColor:'white'}} resizeMode="contain"/>
            <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>{fare(lankaQr.amountMinor)}</Text>
            <Text style={[styles.muted,{fontSize:11}]}>Let rider scan with any Sri Lankan bank app · Ref {lankaQr.reference}</Text>
          </View> : <Button secondary icon="qr" label="Show LankaQR for rider" disabled={busy||stale} onPress={()=>void action(async()=>{
            const qr=await request<{reference:string;amountMinor:number;qrImageBase64:string}>('payments/trips/'+trip.id+'/lankaqr',{});
            setLankaQr({tripId:trip.id,reference:qr.reference,amountMinor:qr.amountMinor,qrImageBase64:qr.qrImageBase64});
          })}/>}
          <Button icon="check" label="Confirm LankaQR received" disabled={busy||stale} onPress={()=>void action(async()=>{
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
      {trip.status === 'arrived' && <>
        <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
          <View style={{width:42,height:42,borderRadius:14,backgroundColor:palette['brand-accent-soft'],alignItems:'center',justifyContent:'center'}}><Icon name="lock" size={22}/></View>
          <View style={{flex:1}}><Text style={styles.heading}>{t('askPin')}</Text><Text style={styles.muted}>{t('pinInstructions')}</Text></View>
        </View>
        <View accessibilityLabel={t('pickupCode')} accessibilityRole="text" style={{flexDirection:'row',justifyContent:'center',gap:8}}>
          {Array.from({length:4},(_,index)=><View key={index} style={{width:44,height:48,borderWidth:1.5,borderColor:index===pin.length?palette['brand-primary']:palette.border,borderRadius:11,alignItems:'center',justifyContent:'center'}}>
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
                onPress={()=>{
                  const next = key==='C'?'':key==='⌫'?pin.slice(0,-1):(pin+key).slice(0,4);
                  setPin(next);
                  if (!editing && next.length === 4 && !busy && !stale) {
                    setTimeout(() => {
                      void action(async () => {
                        apply(await request<Trip>('trips/' + trip.id + '/start', { pin: next }));
                        setPin('');
                      });
                    }, 120);
                  }
                }}
                style={({pressed})=>({flex:1,minHeight:49,alignItems:'center',justifyContent:'center',borderRadius:12,
                  backgroundColor:editing?palette['bg-surface-2']:palette['bg-surface-3'],opacity:disabled||pressed?0.5:1})}>
                {editing?<Icon name={key==='C'?'x':'close'} size={18}/>:<Text style={styles.heading}>{key}</Text>}
              </Pressable>;
            })}
          </View>)}
        </View>
        <Button icon="key" label={t('startRide')} disabled={busy || stale || pin.length !== 4} onPress={() => void action(async () => {
          apply(await request<Trip>('trips/' + trip.id + '/start', { pin })); setPin('');
        })} />
      </>}
      {trip.status==='in_progress' && <Pressable accessibilityRole="switch" accessibilityState={{checked:prefs.acceptNextRide}} disabled={busy||stale}
        onPress={()=>void action(async()=>{
          const next=await request<{destinationLabel:string|null;acceptNextRide:boolean}>('drivers/me/preferences',{acceptNextRide:!prefs.acceptNextRide});
          setPrefs(next);
        })}
        style={({pressed})=>({flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,padding:12,borderRadius:14,
          backgroundColor:prefs.acceptNextRide?'#E4F3EB':palette['bg-surface-2'],
          borderWidth:1,borderColor:prefs.acceptNextRide?'#6EE7B7':palette.border,opacity:pressed?0.75:1})}>
        <View style={{flex:1,gap:2}}>
          <Text style={[styles.body,{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>Back-to-back next ride</Text>
          <Text style={[styles.muted,{fontSize:12}]}>{prefs.acceptNextRide?'Ready to queue next offer near dropoff':'Paused until this ride ends'}</Text>
        </View>
        <View style={{paddingHorizontal:10,paddingVertical:5,borderRadius:99,backgroundColor:prefs.acceptNextRide?palette['brand-primary']:palette['bg-surface-3']}}>
          <Text style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:prefs.acceptNextRide?'white':palette.ink}}>{prefs.acceptNextRide?'ON':'OFF'}</Text>
        </View>
      </Pressable>}
      {trip.status==='in_progress' && prefs.acceptNextRide && offers.length > 0 && <View style={{padding:13,borderRadius:15,backgroundColor:palette['brand-accent-soft'],borderWidth:1.5,borderColor:palette['brand-accent'],gap:4}}>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <Text style={[styles.body,{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>Next ride queued ({offers.length})</Text>
          <Text style={[styles.body,{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:'#92400E'}]}>{fare(offers[0].fareMinor)}</Text>
        </View>
        <Text numberOfLines={1} style={[styles.muted,{fontSize:12,color:palette.ink}]}>{offers[0].pickup} → {offers[0].dropoff}</Text>
        <Text style={[styles.muted,{fontSize:11}]}>Finish this ride to accept your queued offer immediately.</Text>
      </View>}
      {trip.status==='in_progress' && (trip.completedStops??0)<(trip.mapDetails?.stops?.length??0) && <Button icon="check" label={'Complete stop '+((trip.completedStops??0)+1)} disabled={busy||stale} onPress={()=>void action(async()=>apply(await request<Trip>('trips/'+trip.id+'/stop-complete',{version:trip.version})))}/>}
      {trip.status === 'in_progress' && (trip.completedStops??0)>=(trip.mapDetails?.stops?.length??0) && <Button icon="receipt" label={t('finishRide')} disabled={busy || stale} onPress={()=>{setError('');setCashTripId(trip.id);}} />}
      {cashTripId===trip.id&&trip.status==='in_progress'&&<Modal transparent animationType="none" onRequestClose={()=>{if(!busy)setCashTripId(undefined);}}>
        <View style={{flex:1,backgroundColor:'rgba(11,63,54,.48)',justifyContent:'flex-end'}}>
          <Reveal pop duration={320}><SafeAreaView accessibilityViewIsModal edges={['bottom']} style={{backgroundColor:palette['bg-surface'],borderTopLeftRadius:28,borderTopRightRadius:28,padding:18,gap:12}}>
            <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8}}>
              <Text accessibilityRole="header" style={[styles.heading,{flex:1}]}>{trip.paymentMethod==='card'?'Confirm Card ride':trip.paymentMethod==='lankaqr'?'Confirm LankaQR ride':trip.paymentMethod==='wallet'?'Confirm Yamu Wallet ride':t('collectCash')}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t('back')} disabled={busy} onPress={()=>setCashTripId(undefined)}
                style={{width:44,height:44,borderRadius:12,alignItems:'center',justifyContent:'center',backgroundColor:palette['bg-surface-3']}}>
                <Icon name="close"/>
              </Pressable>
            </View>
            <Text style={[styles.title,{textAlign:'center'}]}>{fare(trip.fareMinor)}</Text>
            {trip.paymentMethod==='card'&&<Text style={[styles.muted,{textAlign:'center'}]}>{trip.paymentStatus==='paid'?'Settled online by Card — do not collect cash.':'Rider pays online by Card.'}</Text>}
            {trip.paymentMethod==='lankaqr'&&<Text style={[styles.muted,{textAlign:'center'}]}>{trip.paymentStatus==='paid'?'Settled via LankaQR — do not collect cash.':'Confirm rider LankaQR bank slip before finishing.'}</Text>}
            {trip.paymentMethod==='wallet'&&<Text style={[styles.muted,{textAlign:'center'}]}>Paid via Yamu Wallet — do not collect cash.</Text>}
            {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
            <Button icon={trip.paymentMethod==='card'||trip.paymentMethod==='lankaqr'||trip.paymentMethod==='wallet'?'check':'cash'} label={trip.paymentMethod==='card'?'Complete card ride':trip.paymentMethod==='lankaqr'?'Complete LankaQR ride':trip.paymentMethod==='wallet'?'Complete wallet ride':t('cashConfirm')} disabled={busy||stale} onPress={()=>void action(async()=>{
              apply(await request<Trip>('trips/'+trip.id+'/complete',{}));
              setCashTripId(undefined);
            })}/>
          </SafeAreaView></Reveal>
        </View>
      </Modal>}
      {trip.status==='arrived'&&<View style={[styles.card,{backgroundColor:palette['bg-surface-2']}]}><RouteSummary pickup={trip.pickup} dropoff={trip.dropoff}/><Text style={styles.heading}>{fare(trip.fareMinor)} · {trip.paymentMethod==='card'?'Card':trip.paymentMethod==='lankaqr'?'LankaQR':trip.paymentMethod==='wallet'?'Yamu Wallet':t('cash')}</Text></View>}
      <Safety tripId={['assigned','arrived','in_progress'].includes(trip.status)?trip.id:undefined}/>
      {['assigned','arrived','in_progress'].includes(trip.status)&&<>
        <Button secondary icon="phone" label="Call rider (privacy-masked)" disabled={busy||stale} onPress={()=>void action(async()=>{
          const res=await request<{dialNumber:string;note:string}>('trips/'+trip.id+'/call',{});
          Alert.alert('Privacy-masked call',`${res.note}\n\nDial ${res.dialNumber}?`,[
            {text:'Cancel',style:'cancel'},
            {text:'Call',onPress:()=>void Linking.openURL('tel:'+res.dialNumber.replace(/[^+\d]/g,'')).catch(()=>{})},
          ]);
        })}/>
        <TripChat key={'chat:'+trip.id} id={trip.id}/><TripSharing key={'share:'+trip.id} id={trip.id}/>
      </>}
      <LocationSharing tripId={['assigned','arrived','in_progress'].includes(trip.status)?trip.id:undefined}/>
      {['completed','cancelled'].includes(trip.status) && <Button icon="home" label={t('backOffers')} onPress={() => { ride.current = undefined; setTrip(undefined); setOffers([]); }} />}
    </View></> : <>
      {!check ? <YamuLoader label="Checking verification…"/> : check.status!=='approved'&&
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
      <DriverMap overlay={<View pointerEvents="none" style={{position:'absolute',top:12,left:12,right:12,flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',alignItems:'center',gap:6}}>
        {todayEarnings&&<View style={{flexDirection:'row',alignItems:'center',gap:7,maxWidth:'100%',paddingHorizontal:12,paddingVertical:7,borderRadius:99,backgroundColor:'rgba(15,61,62,0.94)',borderWidth:1.5,borderColor:palette['brand-accent'],shadowColor:palette['brand-primary'],shadowOffset:{width:0,height:3},shadowRadius:8,shadowOpacity:0.22,elevation:4}}>
          <Icon name="wallet" size={16} color={palette['brand-accent']}/>
          <Text numberOfLines={1} style={{color:'white',fontFamily:'PlusJakartaSans_700Bold',fontSize:13,flexShrink:1}}>Today · {fare(todayEarnings.today)}</Text>
        </View>}
        {!!prefs.destinationLabel&&<View style={{maxWidth:'100%',flexDirection:'row',alignItems:'center',gap:5,paddingHorizontal:11,paddingVertical:7,borderRadius:99,backgroundColor:'rgba(232,168,56,0.95)',shadowColor:palette['brand-primary'],shadowOffset:{width:0,height:3},shadowRadius:8,shadowOpacity:0.2,elevation:4}}>
          <Icon name="navigation" size={14} color={palette.ink}/>
          <Text numberOfLines={1} style={{color:palette.ink,fontFamily:'PlusJakartaSans_700Bold',fontSize:12,flexShrink:1}}>{prefs.destinationLabel}</Text>
        </View>}
      </View>}/>
      <Reveal duration={260}><View style={[styles.card,{borderTopLeftRadius:28,borderTopRightRadius:28,marginTop:-18}]}>
        <View accessible={false} style={{width:40,height:5,borderRadius:99,backgroundColor:palette['border-strong'],alignSelf:'center'}}/>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <View style={{flexDirection:'row',alignItems:'center',gap:6,paddingHorizontal:10,paddingVertical:5,borderRadius:99,backgroundColor:'#E4F3EB'}}>
            <Icon name="shield" size={14} color="#047857"/>
            <Text style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:'#047857'}}>{t('verifiedPartner')}</Text>
          </View>
          {todayEarnings&&<Text style={[styles.muted,{fontSize:12}]}>{todayEarnings.rides} {todayEarnings.rides===1?'ride':'rides'}</Text>}
        </View>
        {!!platformCfg.announcementBanner&&<View style={{padding:10,borderRadius:12,backgroundColor:'#E0F2FE',borderWidth:1,borderColor:'#7DD3FC'}}><Text style={[styles.body,{fontSize:13,color:'#0C4A6E'}]}>{platformCfg.announcementBanner}</Text></View>}
        {financeInfo?.ridesHidden ? <View style={{padding:14,borderRadius:16,backgroundColor:'#FEF2F2',borderWidth:1.5,borderColor:'#FCA5A5',gap:8}}>
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
            <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:'#991B1B',flex:1}]}>Rides hidden · Commission due</Text>
            <View style={{paddingHorizontal:8,paddingVertical:3,borderRadius:99,backgroundColor:'#FEE2E2'}}>
              <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:'#B91C1C'}}>{fare(financeInfo.balance?.balanceMinor??0)}</Text>
            </View>
          </View>
          <Text style={[styles.muted,{fontSize:12,color:'#7F1D1D'}]}>Your unpaid commission reached the {fare(financeInfo.commissionLimitMinor??0)} limit. Incoming ride requests are hidden until you settle.</Text>
          {financeInfo.commissionCard ? <Button icon="wallet" label={`Pay ${fare(financeInfo.balance?.balanceMinor??0)} (${financeInfo.commissionCard.brand} ••${financeInfo.commissionCard.last4})`} disabled={busy||stale} onPress={()=>void action(async()=>{
            const updated=await request<typeof financeInfo>('finance/settle-card',{});
            if(updated)setFinanceInfo(updated);
          })}/> : <Text style={[styles.muted,{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:'#991B1B'}]}>Add a Commission Card in Profile to pay instantly, or settle with Yamu office.</Text>}
        </View> : (financeInfo?.balance?.balanceMinor??0)>0&&(financeInfo?.commissionLimitMinor??0)>0&&<View style={{padding:11,borderRadius:14,backgroundColor:palette['bg-surface-2'],borderWidth:1,borderColor:palette.border,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <View style={{flex:1}}>
            <Text style={[styles.body,{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>Commission due · {fare(financeInfo?.balance?.balanceMinor??0)}</Text>
            <Text style={[styles.muted,{fontSize:11}]}>Limit {fare(financeInfo?.commissionLimitMinor??0)} before rides pause</Text>
          </View>
          {financeInfo?.commissionCard&&<Pressable accessibilityRole="button" disabled={busy||stale} onPress={()=>void action(async()=>{
            const updated=await request<typeof financeInfo>('finance/settle-card',{});
            if(updated)setFinanceInfo(updated);
          })} style={({pressed})=>({paddingHorizontal:10,paddingVertical:6,borderRadius:99,backgroundColor:palette['brand-primary'],opacity:pressed||busy?0.7:1})}>
            <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:'white'}}>Pay now</Text>
          </Pressable>}
        </View>}
        {(() => {
          const warnDays = platformCfg.docExpiryWarningDays || 30;
          const soon = [
            check?.licenceUntil ? { label: 'Driving licence', days: Math.ceil((Date.parse(check.licenceUntil) - Date.now()) / 864e5) } : null,
            check?.insuranceUntil ? { label: 'Insurance', days: Math.ceil((Date.parse(check.insuranceUntil) - Date.now()) / 864e5) } : null,
          ].filter((d): d is { label: string; days: number } => Boolean(d && Number.isFinite(d.days) && d.days <= warnDays));
          return soon.length > 0 ? <View style={{flexDirection:'row',alignItems:'center',gap:8,padding:11,borderRadius:14,backgroundColor:'#FFF4DB',borderWidth:1,borderColor:'#F3C669'}}>
            <Icon name="fileCheck" size={18} color="#92400E"/>
            <Text style={[styles.body,{flex:1,fontSize:13,color:'#7C4A03'}]}>{soon[0].label} {soon[0].days <= 0 ? 'expired' : `expires in ${soon[0].days}d`} · Renew in Docs to stay online.</Text>
          </View> : null;
        })()}
        {todayEarnings&&(() => {
          const target = Math.max(1, platformCfg.dailyQuestTargetRides || 5);
          const bonus = platformCfg.dailyQuestBonusLkr ?? 0;
          return <View style={{padding:13,borderRadius:16,backgroundColor:palette['bg-surface-2'],borderWidth:1,borderColor:palette.border,gap:8,overflow:'hidden'}}>
            <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8}}>
              <Text numberOfLines={1} style={[styles.body,{flex:1,minWidth:0,fontSize:14,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>Daily Quest</Text>
              <View style={{flexShrink:0,paddingHorizontal:10,paddingVertical:3,borderRadius:99,backgroundColor:todayEarnings.rides>=target?'#D1FAE5':palette['brand-accent-soft']}}>
                <Text style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:todayEarnings.rides>=target?'#047857':'#92400E'}}>{Math.min(todayEarnings.rides,target)} / {target}</Text>
              </View>
            </View>
            <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8}}>
              <Text numberOfLines={1} style={[styles.muted,{flex:1,minWidth:0,fontSize:12}]}>Complete {target} rides today</Text>
              {bonus>0&&<Text numberOfLines={1} style={{flexShrink:0,fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:todayEarnings.rides>=target?'#047857':'#92400E'}}>+LKR {bonus} bonus</Text>}
            </View>
            <AnimatedQuestBar percent={Math.min(100,Math.round((todayEarnings.rides/target)*100))} complete={todayEarnings.rides>=target}/>
          </View>;
        })()}
        <LocationSharing/>
        <Pressable accessibilityRole="button" disabled={busy||stale} onPress={()=>{setDestInput(prefs.destinationLabel??'');setOnMyWayOpen(true);}}
          style={({pressed})=>({flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,padding:12,borderRadius:14,
            backgroundColor:prefs.destinationLabel?'#FFF4DB':palette['bg-surface-2'],
            borderWidth:1,borderColor:prefs.destinationLabel?'#F3C669':palette.border,opacity:pressed?0.75:1})}>
          <View style={{flexDirection:'row',alignItems:'center',gap:10,flex:1}}>
            <Icon name="navigation" size={18} color={palette['brand-primary']}/>
            <View style={{flex:1}}>
              <Text style={[styles.body,{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>{prefs.destinationLabel?'On My Way · '+prefs.destinationLabel:'On My Way filter'}</Text>
              <Text style={[styles.muted,{fontSize:12}]}>{prefs.destinationLabel?'Prioritizing rides heading toward your area':'Set a destination when heading home'}</Text>
            </View>
          </View>
          <Text style={[styles.body,{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>{prefs.destinationLabel?'Edit':'Set'}</Text>
        </Pressable>
        {onMyWayOpen&&<Modal transparent animationType="none" onRequestClose={()=>{if(!busy)setOnMyWayOpen(false);}}>
          <View style={{flex:1,backgroundColor:'rgba(11,63,54,.48)',justifyContent:'flex-end'}}>
            <Reveal duration={260}><SafeAreaView accessibilityViewIsModal edges={['bottom']} style={{backgroundColor:palette['bg-surface'],borderTopLeftRadius:28,borderTopRightRadius:28,padding:18,gap:12}}>
              <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
                <Text accessibilityRole="header" style={styles.heading}>On My Way destination</Text>
                <Pressable accessibilityRole="button" disabled={busy} onPress={()=>setOnMyWayOpen(false)} style={{width:44,height:44,alignItems:'center',justifyContent:'center'}}><Icon name="close"/></Pressable>
              </View>
              <Text style={styles.muted}>Choose a town or enter your area to focus offers heading that way.</Text>
              {zoneNames.length > 0 && <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
                {zoneNames.map(city=><Pressable key={city} accessibilityRole="button" onPress={()=>setDestInput(city)}
                  style={{paddingHorizontal:12,paddingVertical:8,borderRadius:99,backgroundColor:destInput===city?palette['brand-primary']:palette['bg-surface-2'],borderWidth:1,borderColor:palette.border}}>
                  <Text style={{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:destInput===city?'white':palette.ink}}>{city}</Text>
                </Pressable>)}
              </View>}
              <TextInput accessibilityLabel="Destination area" style={styles.input} placeholder="e.g. Dehiwala, Kandy Town" placeholderTextColor={palette['ink-secondary']} value={destInput} onChangeText={setDestInput} maxLength={80}/>
              <View style={{flexDirection:'row',gap:8}}>
                {!!prefs.destinationLabel&&<View style={{flex:1}}><Button secondary label="Clear" disabled={busy} onPress={()=>void action(async()=>{
                  const next=await request<{destinationLabel:string|null;acceptNextRide:boolean}>('drivers/me/preferences',{destinationLabel:null});
                  setPrefs(next);setOnMyWayOpen(false);
                })}/></View>}
                <View style={{flex:2}}><Button icon="check" label="Save destination" disabled={busy||destInput.trim().length<2} onPress={()=>void action(async()=>{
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
      </>}
      <Safety/>


    </>}
  </>;
}

export default function App() {
  const [loaded,error]=useFonts({Fraunces_700Bold,Fraunces_800ExtraBold,PlusJakartaSans_400Regular,PlusJakartaSans_500Medium,PlusJakartaSans_700Bold,JetBrainsMono_700Bold});
  if(!loaded&&!error)return null;
  return <LanguageProvider><Shell role="driver"><Driver /></Shell></LanguageProvider>; }
