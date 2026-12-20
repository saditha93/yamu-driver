import {useFonts} from 'expo-font';
import {Fraunces_700Bold,Fraunces_800ExtraBold} from '@expo-google-fonts/fraunces';
import {PlusJakartaSans_400Regular,PlusJakartaSans_500Medium,PlusJakartaSans_700Bold} from '@expo-google-fonts/plus-jakarta-sans';
import {JetBrainsMono_700Bold} from '@expo-google-fonts/jetbrains-mono';
import {LanguageProvider,useLanguage} from './Language';
import {PickupWait} from './PickupWait';
import {HeritageHero,Icon,Reveal,RouteSummary,Tile,StatusIllustration} from './Design';
import {Safety} from './Safety';
import {TripChat} from './TripChat';
import {TripSharing} from './TripSharing';
import {TrafficEta} from './TrafficEta';
import {DriverMap} from './DriverMap';
import {setupOfferChannel} from './RideAlerts';
import { Verification, type Check } from './Verification';
import { LocationSharing } from './LocationSharing';
import { useEffect, useCallback, useRef, useState } from 'react';
import { Alert, Linking, Text, TextInput, View } from 'react-native';
import { fare, request, type Trip } from './client';
import { Button, CashReceipt, Shell, styles, useForegroundRefresh } from './Shell';

function pickupTime(iso: string) {
  return new Date(iso).toLocaleString('en-GB', {
    timeZone: 'Asia/Colombo', weekday:'short', day:'numeric', month:'short',
    hour:'2-digit', minute:'2-digit', hour12:false,
  }) + ' · Sri Lanka';
}

type Offer = { originalFareMinor?:number;discountMinor?:number; categoryName?:string; pickupAt?: string; expiresAt: string; serverTime?: string; id: string; pickup: string; dropoff: string; fareMinor: number; mapDetails?:Trip['mapDetails'] };

function OfferCard({ offer, disabled, respond }: {
  offer: Offer; disabled: boolean; respond: (decision: 'accept' | 'decline') => void;
}) {
  const {t}=useLanguage();
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const remaining = Date.parse(offer.expiresAt) - (offer.serverTime ? Date.parse(offer.serverTime) : Date.now());
    const end = performance.now() + remaining;
    const tick = () => setSeconds(Math.max(0, Math.ceil((end - performance.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [offer.expiresAt, offer.serverTime]);
  return <View style={styles.card}>
    <StatusIllustration kind="car" title={t('newOffer')} subtitle={seconds?seconds+" seconds to accept":"Offer expired"} animate={seconds>0&&!disabled}/>
    {offer.pickupAt && <Text style={styles.body}>Scheduled · {pickupTime(offer.pickupAt)}</Text>}
    <RouteSummary pickup={offer.pickup} dropoff={offer.dropoff}/>
    {!!offer.discountMinor&&<Text style={styles.body}>{t('originalFare')} {fare(offer.originalFareMinor??offer.fareMinor)} · {t('discount')} {fare(offer.discountMinor)}</Text>}
    {!!offer.categoryName&&<Text style={styles.heading}>{offer.categoryName}</Text>}
    <View style={{padding:14,backgroundColor:"#e3f0ea",borderRadius:16}}><Text style={styles.muted}>Cash fare</Text><Text style={[styles.title,{fontSize:32}]}>{fare(offer.fareMinor)}</Text>{!!offer.mapDetails?.stops?.length&&<Text style={styles.body}>{offer.mapDetails.stops.length} intermediate stops</Text>}</View>
    <Button icon="check" label={t('accept')} disabled={disabled || !seconds} onPress={() => respond('accept')} />
    <Button icon="close" secondary label={t('decline')} disabled={disabled || !seconds} onPress={() => respond('decline')} />
  </View>;
}

function Driver() {
  const {t}=useLanguage();
  const [trip, setTrip] = useState<Trip>();
  const ride = useRef<Trip | undefined>(undefined);
  const generation = useRef(0);
  const [check, setCheck] = useState<Check>();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [stale, setStale] = useState(false);
  const [pin, setPin] = useState('');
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
          const latest = await request<Trip>('trips/' + observed.id, undefined, signal);
          if (!signal.aborted && ride.current === observed && !pending.current) apply(latest);
        }
      } else {
        const version = generation.current;
        const [active, incoming, verification] = await Promise.all([
          request<{ trip: Trip | null }>('trips/active', undefined, signal),
          request<Offer[]>('drivers/me/offers', undefined, signal).catch(() => null),
          request<Check>('drivers/me/verification', undefined, signal).catch(() => null),
        ]);
        if (!signal.aborted && !ride.current && !pending.current) {
          if (active.trip) apply(active.trip);
          setOffers(incoming ?? []);
          if (verification && version === generation.current) setCheck(verification);
          if (!active.trip && (!verification || !incoming)) throw new Error();
        }
      }
      if (!signal.aborted) { setLoaded(true); setStale(false); }
    } catch { if (!signal.aborted) setStale(true); }
  }, []);
  useForegroundRefresh(refresh);
  useEffect(()=>{void setupOfferChannel().catch(()=>{});},[]);

  async function action(work: () => Promise<void>) {
    if (pending.current) return;
    setError(''); pending.current = true; setBusy(true);
    try { await work(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not update this ride.'); }
    finally { pending.current = false; setBusy(false); }
  }
  return <>
    {!trip && check?.status==='approved'
      ? <HeritageHero icon="car" title={t('drive')}/>
      : <Reveal key={trip?.status??'verification'}><Text accessibilityRole="header" style={styles.title}>{trip?t(trip.status):t('verification')}</Text></Reveal>}

    {stale && <Text accessibilityRole="alert" style={styles.error}>{t('stale')}</Text>}
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {trip ? <View style={styles.card}>
      {trip.pickupAt && <Text style={styles.body}>Scheduled · {pickupTime(trip.pickupAt)}</Text>}
      {(trip.status==='assigned'||trip.status==='in_progress') && <TrafficEta key={trip.id+trip.status+trip.version} id={trip.id} phase={trip.status}/>}
      <RouteSummary pickup={trip.pickup} dropoff={trip.dropoff}/>
      {!!trip.categoryName&&<Text style={styles.heading}>{trip.categoryName}</Text>}
      <PickupWait trip={trip} disabled={busy||stale} onNoShow={()=>Alert.alert(t('noShow'),t('confirmNoShow'),[{text:t('keepWaiting'),style:'cancel'},{text:t('confirmNoShow'),onPress:()=>void action(async()=>apply(await request<Trip>('trips/'+trip.id+'/no-show',{})))}])}/>
      {!!trip.discountMinor&&<Text style={styles.body}>{t('originalFare')} {fare(trip.originalFareMinor??trip.fareMinor)} · {t('discount')} {fare(trip.discountMinor)}</Text>}
      {!!trip.waitingMinor&&<Text style={styles.body}>{t('waitIncluded')} · {fare(trip.waitingMinor)}</Text>}
      {!!trip.cancellationMinor&&<Text style={styles.body}>{t('cancellationFee')} · {fare(trip.cancellationMinor)} · {t('uncollected')}</Text>}

      {trip.guestName && <Text style={styles.body}>{t('guest')} · {trip.guestName}</Text>}
      {trip.mapDetails?.stops?.map((p,i)=><Text key={i} style={styles.muted}>Stop {i+1} · Map pin{i<(trip.completedStops??0)?' · Completed':''}</Text>)}

      {trip.status === 'completed' ? <CashReceipt trip={trip} /> :
        <Text style={styles.body}>{fare(trip.fareMinor)} · {t('cash')}</Text>}

      {['assigned','in_progress'].includes(trip.status) && <Button icon="navigation" secondary label={trip.status==='assigned'?t('navigatePickup'):t('navigateStop')} onPress={() => {
        const stop = trip.status === 'assigned' ? 'pickup' : 'dropoff';
        const point = trip.status==='in_progress' ? trip.mapDetails?.stops?.[trip.completedStops??0]??trip.mapDetails?.dropoff : trip.mapDetails?.[stop];
        const destination = point ? point.latitude + ',' + point.longitude : trip[stop] + ', Sri Lanka';
        void Linking.openURL('https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(destination) + '&travelmode=driving')
          .catch(() => setError(t('mapsError')));
      }} />}
      {trip.status === 'assigned' && <Button icon="pin" label={t('arrival')} disabled={busy || stale} onPress={() => void action(async () => apply(await request<Trip>('trips/' + trip.id + '/arrive', {})))} />}
      {trip.status === 'arrived' && <>
        <StatusIllustration kind="key" title={t('askPin')} subtitle={t('pinInstructions')}/>
        <TextInput accessibilityLabel={t('pickupCode')} keyboardType="number-pad" maxLength={4} value={pin} onChangeText={value => setPin(value.replace(/[^0-9]/g, ''))} style={[styles.input,{fontSize:26,letterSpacing:5,textAlign:"center"}]} />
        <Button icon="key" label={t('startRide')} disabled={busy || stale || pin.length !== 4} onPress={() => void action(async () => {
          apply(await request<Trip>('trips/' + trip.id + '/start', { pin })); setPin('');
        })} />
      </>}
      {trip.status==='in_progress' && (trip.completedStops??0)<(trip.mapDetails?.stops?.length??0) && <Button icon="check" label={'Complete stop '+((trip.completedStops??0)+1)} disabled={busy||stale} onPress={()=>void action(async()=>apply(await request<Trip>('trips/'+trip.id+'/stop-complete',{version:trip.version})))}/>}
      {trip.status === 'in_progress' && (trip.completedStops??0)>=(trip.mapDetails?.stops?.length??0) && <Button icon="receipt" label={t('finishRide')} disabled={busy || stale} onPress={()=>Alert.alert(t('finishRide'), t('cashReceived')+' · '+fare(trip.fareMinor),[{text:t('back'),style:'cancel'},{text:t('cashConfirm'),onPress:()=>void action(async()=>apply(await request<Trip>('trips/'+trip.id+'/complete',{})))}])} />}
      {!['completed','cancelled'].includes(trip.status)&&<DriverMap trip={trip}/>}
      <Safety tripId={['assigned','arrived','in_progress'].includes(trip.status)?trip.id:undefined}/>
      {['assigned','arrived','in_progress'].includes(trip.status)&&<><TripChat key={'chat:'+trip.id} id={trip.id}/><TripSharing key={'share:'+trip.id} id={trip.id}/></>}
      <LocationSharing tripId={['assigned','arrived','in_progress'].includes(trip.status)?trip.id:undefined}/>
      {['completed','cancelled'].includes(trip.status) && <Button icon="home" label={t('backOffers')} onPress={() => { ride.current = undefined; setTrip(undefined); setOffers([]); }} />}
    </View> : <>
      {!check ? <Text style={styles.muted}>Checking verification…</Text> : check.status!=='approved'&&
        <Verification key={check.revision ?? 'new'} check={check} submitted={next => { generation.current++; setCheck(next); }} />}
      {check?.status === 'approved' && <>
      {!offers.length&&<><LocationSharing/><DriverMap/></>}
      <Text style={styles.heading}>{offers.length?t('incomingRides'):t('rideRequests')}</Text>{!offers.length&&<Text style={styles.muted}>{loaded?t('newRides'):t('checkingRides')}</Text>}
      {offers.map(offer => <OfferCard key={offer.id} offer={offer} disabled={busy || stale}
        respond={decision => void action(async () => {
          const path = 'offers/' + offer.id + '/' + decision;
          if (decision === 'accept') apply(await request<Trip>(path, {}));
          else {
            await request(path, {});
            setOffers(current => current.filter(item => item.id !== offer.id));
          }
        })} />)}
      {!!offers.length&&<LocationSharing/>}
      </>}
      <Safety/>
      {check?.status==='approved'&&<Verification key={check.revision??'new'} check={check} submitted={next=>{generation.current++;setCheck(next);}}/>}


    </>}
  </>;
}

export default function App() {
  const [loaded,error]=useFonts({Fraunces_700Bold,Fraunces_800ExtraBold,PlusJakartaSans_400Regular,PlusJakartaSans_500Medium,PlusJakartaSans_700Bold,JetBrainsMono_700Bold});
  if(!loaded&&!error)return null;
  return <LanguageProvider><Shell role="driver"><Driver /></Shell></LanguageProvider>; }
