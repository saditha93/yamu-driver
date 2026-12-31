import {PassengerRating} from './PassengerRating';
import {packageLabel} from './Language';
import {localized as screenText} from './Language';
import {useLanguage} from './Language';
import {Tile,Reveal,HeritageBackdrop,Icon,YamuLoader} from './Design';
import { useEffect, useState } from 'react';
import { Linking, Image, Pressable, Share, Text, TextInput, View } from 'react-native';
import { fare, request, type Trip } from './client';
import { Button, FareReceipt, RouteCard, styles, theme } from './Ui';

type CategoryKey = 'vehicle' | 'driving' | 'punctuality' | 'service';
type Review = {
  stars: number;
  comment: string;
  categories?: string[];
  categoryRatings?: Partial<Record<CategoryKey, number>>;
};
type Issue = { category: string; status: string; reply: string | null };
type Entry = Trip & { endedAt: string; review: Review | null; issue: Issue | null; cancellationReason?: string };
type Page = { items: Entry[]; next: string | null };
const when = (language:string)=>new Intl.DateTimeFormat(language+'-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });

const BADGE_LABELS: Record<string, string> = {
  clean_vehicle: 'Clean Vehicle',
  safe_driving: 'Safe Driving',
  polite_friendly: 'Polite & Friendly',
  on_time: 'On-Time Pickup',
  smooth_route: 'Smooth Route',
  great_ac: 'Great AC / Comfort',
  late_arrival: 'Late Arrival',
  cleanliness_issue: 'Vehicle Cleanliness',
  route_issue: 'Route Issue',
  unsafe_driving: 'Driving Safety',
  fare_issue: 'Fare / Payment',
};

function formatBadgeLabel(code: string): string {
  return BADGE_LABELS[code] ?? code.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

type DriverPriority = {
  priorityScore: number;
  tier: 'Platinum' | 'Gold' | 'Silver' | 'Standard';
  bestTripEligible: boolean;
  avgRating: number | null;
  totalRatings: number;
  categoryAverages: Record<CategoryKey, number | null>;
  topBadges: Array<{ code: string; count: number }>;
  commissionDueMinor: number;
  commissionLimitMinor: number;
  commissionRatio: number;
  verifiedSettlements: number;
  breakdown: {
    ratingPoints: number;
    commissionPoints: number;
    reliabilityPoints: number;
  };
  nextTierHint: string;
};

const TIER_STYLES: Record<DriverPriority['tier'], { bg: string; border: string; text: string; bar: string }> = {
  Platinum: { bg: '#0B3F36', border: '#0E9F6E', text: '#FFFFFF', bar: '#0E9F6E' },
  Gold: { bg: '#FFFBEB', border: '#FFB82E', text: '#92400E', bar: '#FFB82E' },
  Silver: { bg: '#F1F5F9', border: '#94A3B8', text: '#334155', bar: '#64748B' },
  Standard: { bg: '#F3EFE4', border: '#D5CCB6', text: '#546E68', bar: '#145C4F' },
};

const CATEGORY_META: ReadonlyArray<{ key: CategoryKey; label: string }> = [
  { key: 'vehicle', label: 'Vehicle' },
  { key: 'driving', label: 'Driving' },
  { key: 'punctuality', label: 'Punctuality' },
  { key: 'service', label: 'Service' },
];

function PriorityTierCard({ priority }: { priority: DriverPriority }) {
  const tierTheme = TIER_STYLES[priority.tier] ?? TIER_STYLES.Standard;
  const clampedScore = Math.max(0, Math.min(100, Math.round(priority.priorityScore ?? 0)));
  const ratio = Number.isFinite(priority.commissionRatio) ? priority.commissionRatio : 0;
  const dueMinor = Number.isFinite(priority.commissionDueMinor) ? priority.commissionDueMinor : 0;
  const limitMinor = Number.isFinite(priority.commissionLimitMinor) ? priority.commissionLimitMinor : 150000;
  const settlements = Number.isFinite(priority.verifiedSettlements) ? priority.verifiedSettlements : 0;
  const badges = Array.isArray(priority.topBadges) ? priority.topBadges : [];
  const ratingPts = Math.round(priority.breakdown?.ratingPoints ?? 0);
  const commissionPts = Math.round(priority.breakdown?.commissionPoints ?? 0);
  const reliabilityPts = Math.round(priority.breakdown?.reliabilityPoints ?? 0);
  const goodStanding = ratio < 0.4;
  const cautionStanding = !goodStanding && ratio < 0.7;
  const commBg = goodStanding ? theme.emeraldRowBg : cautionStanding ? theme.goldSoft : theme.dangerSoft;
  const commBorder = goodStanding ? theme.emeraldBorder : cautionStanding ? '#FCD34D' : theme.dangerBorder;
  const commInk = goodStanding ? '#065F46' : cautionStanding ? '#92400E' : '#991B1B';

  return (
    <Reveal duration={240}>
      <View style={[styles.card, { gap: 14 }]}>
        {/* Header & Tier Badge */}
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: theme.teal, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="shield" size={20} color={theme.gold} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.heading, { fontSize: 17.5 }]}>{screenText('copyTierAccess')}</Text>
              <Text style={[styles.muted, { fontSize: 12 }]}>
                {priority.bestTripEligible
                  ? 'Priority access to long-distance & high-fare trips'
                  : 'Keep ratings high & commissions clear to unlock'}
              </Text>
            </View>
          </View>
          <View
            style={{
              paddingHorizontal: 11,
              paddingVertical: 5,
              borderRadius: 99,
              backgroundColor: tierTheme.bg,
              borderWidth: 1.4,
              borderColor: tierTheme.border,
            }}>
            <Text style={{ fontSize: 12, fontFamily: 'PlusJakartaSans_700Bold', color: tierTheme.text }}>
              {priority.tier}
            </Text>
          </View>
        </View>

        {/* Priority Score Progress Bar */}
        <View style={{ padding: 13, borderRadius: 14, backgroundColor: theme.bg, borderWidth: 1, borderColor: theme.border, gap: 9 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
              <Text style={{ fontSize: 24, fontFamily: 'JetBrainsMono_700Bold', color: theme.teal }}>
                {clampedScore}
              </Text>
              <Text style={[styles.muted, { fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold' }]}>{'/ 100'}</Text>
            </View>
            {priority.bestTripEligible && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 99, backgroundColor: theme.emeraldSoft, borderWidth: 1, borderColor: theme.emeraldBorder }}>
                <Icon name="star" size={12} color={theme.emerald} />
                <Text style={{ fontSize: 11, fontFamily: 'PlusJakartaSans_700Bold', color: '#065F46' }}>
                  {screenText('copyEligibleRide')}
                </Text>
              </View>
            )}
          </View>
          <View style={{ height: 8, borderRadius: 99, backgroundColor: theme.border, overflow: 'hidden' }}>
            <View style={{ width: `${clampedScore}%`, height: '100%', borderRadius: 99, backgroundColor: tierTheme.bar }} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
            <Text style={[styles.muted, { fontSize: 11.5 }]}>
              {screenText('copyRatings')} {ratingPts}{'/50'}
            </Text>
            <Text style={[styles.muted, { fontSize: 11.5 }]}>
              {screenText('copyCommission')} {commissionPts}{'/35'}
            </Text>
            <Text style={[styles.muted, { fontSize: 11.5 }]}>
              {screenText('copyReliability')} {reliabilityPts}{'/15'}
            </Text>
          </View>
        </View>

        {/* 4 Category Rating Averages (2x2 Grid) */}
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={[styles.body, { fontSize: 13.5, fontFamily: 'PlusJakartaSans_700Bold', color: theme.teal }]}>
              {screenText('copyClassRating')}
            </Text>
            <Text style={[styles.muted, { fontSize: 12 }]}>
              {priority.avgRating != null ? `★ ${priority.avgRating.toFixed(1)} (${priority.totalRatings})` : 'No ratings yet'}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 }}>
            {CATEGORY_META.map(cat => {
              const val = priority.categoryAverages?.[cat.key];
              const pct = val != null ? Math.max(0, Math.min(100, Math.round((val / 5) * 100))) : 0;
              return (
                <View
                  key={cat.key}
                  style={{
                    width: '48.5%',
                    paddingHorizontal: 11,
                    paddingVertical: 9,
                    borderRadius: 12,
                    backgroundColor: theme.bg,
                    borderWidth: 1,
                    borderColor: theme.border,
                    gap: 5,
                  }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <Text style={[styles.muted, { fontSize: 12 }]} numberOfLines={1}>{cat.label}</Text>
                    <Text style={{ fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold', color: theme.teal }}>
                      {val != null ? `★ ${val.toFixed(1)}` : '—'}
                    </Text>
                  </View>
                  <View style={{ height: 5, borderRadius: 99, backgroundColor: theme.border, overflow: 'hidden' }}>
                    <View style={{ width: `${pct}%`, height: '100%', borderRadius: 99, backgroundColor: theme.gold }} />
                  </View>
                </View>
              );
            })}
          </View>
        </View>

        {/* Top Rider Badges */}
        {badges.length > 0 && (
          <View style={{ gap: 7 }}>
            <Text style={[styles.body, { fontSize: 13.5, fontFamily: 'PlusJakartaSans_700Bold', color: theme.teal }]}>
              {screenText('copyBadges')}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
              {badges.slice(0, 6).map(badge => (
                <View
                  key={badge.code}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 99,
                    backgroundColor: theme.emeraldSoft,
                    borderWidth: 1,
                    borderColor: theme.emeraldBorder,
                  }}>
                  <Text style={{ fontSize: 12, fontFamily: 'PlusJakartaSans_700Bold', color: theme.teal }}>
                    {formatBadgeLabel(badge.code)}
                  </Text>
                  <Text style={{ fontSize: 11, fontFamily: 'JetBrainsMono_700Bold', color: theme.emerald }}>
                    {'×'}{badge.count}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Commission Discipline Status */}
        <View style={{ padding: 12, borderRadius: 13, backgroundColor: commBg, borderWidth: 1.2, borderColor: commBorder, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
              <Icon name={goodStanding ? 'check' : 'clock'} size={15} color={commInk} />
              <Text style={{ fontSize: 12.5, fontFamily: 'PlusJakartaSans_700Bold', color: commInk }} numberOfLines={1}>
                {goodStanding
                  ? 'Strong commission discipline'
                  : cautionStanding
                    ? 'Settle dues soon to protect tier'
                    : 'Overdue balance lowers priority'}
              </Text>
            </View>
            <Text style={{ fontSize: 11.5, fontFamily: 'PlusJakartaSans_700Bold', color: commInk }}>
              {settlements} {screenText('copyPaid')}
            </Text>
          </View>
          <Text style={{ fontSize: 11.5, color: commInk }}>
            {screenText('copyOwed')} {fare(Math.max(0, dueMinor))} {'/'} {fare(limitMinor)} {screenText('copyDebtCap')}{Math.round(Math.max(0, ratio) * 100)}{'%)'}
          </Text>
        </View>

        {/* Next Tier Hint */}
        <View style={{ paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: theme.goldSoft, borderWidth: 1, borderColor: '#FDE68A' }}>
          <Text style={{ fontSize: 12.5, lineHeight: 18, fontFamily: 'PlusJakartaSans_500Medium', color: '#78350F' }}>
            {priority.nextTierHint || 'Paying commissions on time and maintaining high category ratings unlock priority access to best and long-distance trips.'}
          </Text>
        </View>
      </View>
    </Reveal>
  );
}

function Report({ id, initial }: { id: string; initial: Issue | null }) {
  const {t}=useLanguage();
  const [issue, setIssue] = useState(initial);
  const [open, setOpen] = useState(false);
  const [category, choose] = useState('');
  const [details, edit] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send() {
    setBusy(true);
    setError('');
    try { setIssue(await request<Issue>('support', { tripId: id, category, details: details.trim() })); }
    catch (e) { setError(e instanceof Error ? e.message : screenText('uiTryAgain')); }
    finally { setBusy(false); }
  }
  if (issue) return <View style={{ gap: 6 }}>
    <Text style={styles.body}>{screenText('copySupportContact')} {issue.category} · {issue.status}</Text>
    {!!issue.reply && <Text selectable style={styles.body}>{screenText('copyDispatchContact')} {issue.reply}</Text>}
  </View>;
  if (!open) return <Button secondary label={t('reportProblem')} onPress={() => setOpen(true)} />;
  return <>
    <Text style={styles.heading}>{t('contactDispatch')}</Text>
    <Text style={styles.muted}>{screenText('uiOneReportPerRideForEmergenciesContact')}</Text>
    {['Fare', 'Lost item', 'Conduct', 'Other'].map(value =>
      <Button key={value} secondary={value !== category} disabled={busy} label={(value === category ? '✓ ' : '') + value}
        onPress={() => choose(value)} />)}
    <TextInput accessibilityLabel={screenText('uiProblemDetails')} multiline maxLength={1000} editable={!busy}
      style={[styles.input, { minHeight: 90 }]} placeholder={t('reportPlaceholder')}
      placeholderTextColor={theme.muted} value={details} onChangeText={edit} />
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <Button disabled={busy || !category || details.trim().length < 5} label={busy ? screenText('uiSending') : screenText('uiSendReport')} onPress={() => void send()} />
    <Button secondary disabled={busy} label={t('cancelReport')} onPress={() => setOpen(false)} />
  </>;
}

function Record({ item }: { item: Entry }) {
  const {t,language}=useLanguage();
  const [expanded, setExpanded] = useState(false);
  return <View style={styles.card}>
    <Text style={styles.muted}>{when(language).format(new Date(item.endedAt))} · {t(item.status==='completed'?'completed':'cancelled')}</Text>
    {item.categoryName&&<Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:theme.teal}]}>{packageLabel(item.categoryName)}</Text>}
    <RouteCard pickup={item.pickup} dropoff={item.dropoff}/>
    {item.status === 'completed' ? <><FareReceipt trip={item} /><PassengerRating key={item.id} trip={item}/></> :
      <Text style={styles.muted}>{item.cancellationReason ?? t('cancelled')}</Text>}
      {!!item.cancellationMinor&&<Text style={styles.body}>{t('feeUnpaid')} · {fare(item.cancellationMinor)}</Text>}
      {!!item.waitingMinor&&<Text style={styles.body}>{t('waitIncluded')} · {fare(item.waitingMinor)}</Text>}
    {item.review && (
      <View style={{ padding: 11, borderRadius: 12, backgroundColor: theme.bg, borderWidth: 1, borderColor: theme.border, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Text style={{ fontSize: 12.5, fontFamily: 'PlusJakartaSans_700Bold', color: theme.teal }}>
            {screenText('copyRiderReview')} {'★'.repeat(Math.max(1, Math.min(5, Math.round(item.review.stars))))} ({item.review.stars}{'/5)'}
          </Text>
        </View>
        {!!item.review.categories?.length && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
            {item.review.categories.map(code => (
              <View key={code} style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99, backgroundColor: theme.emeraldSoft, borderWidth: 1, borderColor: theme.emeraldBorder }}>
                <Text style={{ fontSize: 11, fontFamily: 'PlusJakartaSans_700Bold', color: theme.teal }}>{formatBadgeLabel(code)}</Text>
              </View>
            ))}
          </View>
        )}
        {!!item.review.comment && <Text style={[styles.muted, { fontSize: 12.5 }]}>&ldquo;{item.review.comment}&rdquo;</Text>}
      </View>
    )}
    <Button secondary label={expanded ? screenText('uiCloseDetails') : item.issue ? 'Support · ' + item.issue.status : t('rideSupportLabel')}
      onPress={() => setExpanded(v => !v)} />
    <View style={{ display: expanded ? 'flex' : 'none', gap: 10 }}>
      <Report id={item.id} initial={item.issue} />
    </View>
  </View>;
}

export function RideHistory() {
  const [open, setOpen] = useState(false);
  return <>
    <Tile icon="route" title={open?screenText('uiCloseRideHistory'):screenText('uiRideHistoryReceipts')} subtitle={screenText('uiViewYourTripsAndReceipts')} onPress={()=>setOpen(v=>!v)}/>
    {open && <Reveal><HistoryList /></Reveal>}
  </>;
}

export function HistoryList() {
  const {t}=useLanguage();
  const [items, setItems] = useState<Entry[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [query, setQuery] = useState({ cursors: [''] });
  const cursor=query.cursors[query.cursors.length-1];
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setFailed(false);
    request<Page>('history' + (cursor ? '?before=' + encodeURIComponent(cursor) : ''), undefined, controller.signal)
      .then(page => {
        if (controller.signal.aborted) return;
        setItems(page.items);
        setNext(page.next);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [cursor,query]);
  return <>
    <Text style={styles.heading}>{t('yourRides')}</Text>
    {busy ? <YamuLoader compact label={t('loadingRides')}/> : failed ?
      <Button secondary label={t('retryHistory')} onPress={() => setQuery({...query})}/> :
      items.length ? items.map(item=><Record key={item.id} item={item}/>) : <View style={[styles.card,{alignItems:'center',paddingVertical:22,gap:6}]}>
        <View style={{width:44,height:44,borderRadius:22,backgroundColor:theme.surface2,alignItems:'center',justifyContent:'center'}}>
          <Icon name="route" size={20} color={theme.teal}/>
        </View>
        <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:theme.teal}]}>{t('noHistory')}</Text>
        <Text style={[styles.muted,{fontSize:12,textAlign:'center'}]}>{screenText('uiCompletedAndCancelledTripsWillAppearHere')}</Text>
      </View>}
    {(query.cursors.length>1||next)&&<View style={{gap:8}}>
      {query.cursors.length>1&&<Button secondary label={t('newerRides')} disabled={busy} onPress={()=>{
        setBusy(true);setQuery({cursors:query.cursors.slice(0,-1)});
      }}/>}
      {next&&!failed&&<Button secondary label={t('earlierRides')} disabled={busy} onPress={()=>{
        setBusy(true);setQuery({cursors:[...query.cursors,next]});
      }}/>}
    </View>}
  </>;
}

type Finance={
  balance:{commissionMinor:number;discountMinor:number;paidMinor:number;netMinor:number;settledMinor:number;adjustedMinor:number;balanceMinor:number;onlinePayableMinor?:number};
  entries:{id:string;kind:string;amountMinor:number;reference:string;createdAt:string}[];
  commissionLimitMinor?:number;
  ridesHidden?:boolean;
  commissionCard?:{id:string;brand:string;last4:string}|null;
  lastPayment?:{reference:string;status:string;createdAt:string}|null;
  cardEnabled?:boolean;
  lankaQrEnabled?:boolean;
};
type LankaQrSettle={reference:string;amountMinor:number;qrPngBase64:string};
type Daily={day:string;total:number;rides:number};
type Monthly={days:(Daily&{commission:number;net:number})[];monthTotal:number;monthNet:number;monthRides:number;statementCsv:string};
const dayLabel=new Intl.DateTimeFormat('en-LK',{weekday:'short',timeZone:'UTC'});
type Totals = { today: number; week: number; total: number; rides: number; average: number | null; ratings: number };
export function Earnings({standalone=false}:{standalone?:boolean}={}) {
  const {t}=useLanguage();
  const [data, setData] = useState<Totals>();
  const [finance,setFinance]=useState<Finance>();
  const [priority,setPriority]=useState<DriverPriority>();
  const [daily,setDaily]=useState<Daily[]>();
  const [monthly,setMonthly]=useState<Monthly>();
  const [range,setRange]=useState<'7d'|'30d'>('7d');
  const [open, setOpen] = useState(true);
  const [failed, setFailed] = useState(false);
  const [settleBusy, setSettleBusy] = useState(false);
  const [settleMsg, setSettleMsg] = useState('');
  const [settleErr, setSettleErr] = useState('');
  const [lankaQr, setLankaQr] = useState<LankaQrSettle>();

  const [pending,setPending]=useState('');
  useEffect(()=>{
    if(!pending)return;
    const controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function check(){
      try{
        const updated=await request<Finance>('finance',undefined,controller.signal);
        if(controller.signal.aborted)return;
        setFinance(updated);
        const last=updated.lastPayment;
        if(last?.reference===pending&&(last.status==='failed'||last.status==='reversed'||(last.status==='pending'&&Date.now()-Date.parse(last.createdAt)>900000))){
          setPending('');setSettleMsg('');setLankaQr(undefined);
          setSettleErr(screenText('uiPaymentNotConfirmedCheckYourBankBefore'));
          return;
        }
        if(updated.entries.some(e=>e.kind==='settlement'&&e.reference===pending)){
          setPending('');setLankaQr(undefined);setSettleMsg(screenText('uiPaymentReceivedBalanceUpdated'));
          request<DriverPriority>('drivers/me/priority',undefined,controller.signal)
            .then(p=>{if(!controller.signal.aborted)setPriority(p);})
            .catch(()=>{});
          return;
        }
      }catch{/* Retry transient network errors while this screen is visible. */}
      if(!controller.signal.aborted)timer=setTimeout(check,5000);
    }
    timer=setTimeout(check,3000);
    return ()=>{controller.abort();clearTimeout(timer);};
  },[pending]);
  async function settleCard() {
    setSettleBusy(true); setSettleErr(''); setSettleMsg('');
    try {
      const order=await request<{checkoutUrl:string;reference:string}>('finance/settle-card',{});
      setLankaQr(undefined);
      await Linking.openURL(order.checkoutUrl);
      setPending(order.reference);
      setSettleMsg('Waiting for payment confirmation.');
    } catch (e) {
      setSettleErr(e instanceof Error ? e.message : screenText('uiCouldNotSettleCommissionByCard'));
    } finally { setSettleBusy(false); }
  }

  async function openLankaQrSettle() {
    setSettleBusy(true); setSettleErr(''); setSettleMsg('');
    try {
      const order=await request<LankaQrSettle>('finance/settle-lankaqr',{});
      setLankaQr(order);setPending(order.reference);setSettleMsg('Waiting for bank confirmation.');
    } catch (e) {
      setSettleErr(e instanceof Error ? e.message : screenText('uiLankaqrCommissionPaymentUnavailable'));
    } finally { setSettleBusy(false); }
  }
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setData(undefined);
    setFailed(false);
    request<Finance>('finance',undefined,controller.signal).then(result=>{if(!controller.signal.aborted)setFinance(result);}).catch(()=>{if(!controller.signal.aborted)setFinance(undefined);});
    request<DriverPriority>('drivers/me/priority',undefined,controller.signal).then(result=>{if(!controller.signal.aborted)setPriority(result);}).catch(()=>{if(!controller.signal.aborted)setPriority(undefined);});
    setDaily(undefined);
    request<Daily[]>('earnings/weekly',undefined,controller.signal).then(result=>{if(!controller.signal.aborted)setDaily(result);}).catch(()=>{});
    request<Monthly>('earnings/monthly',undefined,controller.signal).then(result=>{if(!controller.signal.aborted)setMonthly(result);}).catch(()=>{});
    request<Totals>('earnings', undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [open]);
  return <>
    {!standalone&&<Tile icon="wallet" title={open?screenText('uiEarningsOverview'):'Earnings & ratings'} subtitle={screenText('uiCashFaresAndDriverPerformance')} onPress={()=>setOpen(v=>!v)}/>}
    {open && (data ? <>
      <Reveal><View style={{padding:18,borderRadius:20,overflow:'hidden',backgroundColor:theme.teal,gap:12}}>
        <HeritageBackdrop/>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
            <Icon name="cash" color={theme.gold}/>
            <Text style={[styles.body,{color:'#D9EFE9',fontSize:13}]}>{screenText('todayGrossFares')}</Text>
          </View>
          <View style={{paddingHorizontal:10,paddingVertical:4,borderRadius:99,backgroundColor:'rgba(255,255,255,0.14)'}}>
            <Text style={{color:theme.gold,fontSize:12,fontFamily:'PlusJakartaSans_700Bold'}}>
              {data.average == null ? '★ New driver' : `★ ${data.average.toFixed(1)} (${data.ratings})`}
            </Text>
          </View>
        </View>
        <Text style={[styles.title,{color:'#FFFFFF',fontSize:31}]}>{fare(data.today)}</Text>
        <View style={{flexDirection:'row',gap:8}}>
          <View style={{flex:1,backgroundColor:'rgba(255,255,255,0.12)',borderRadius:12,padding:11,gap:2}}>
            <Text style={{color:'#CFE8E2',fontSize:11}}>{screenText('uiSinceMonday')}</Text>
            <Text style={{color:'#FFFFFF',fontSize:15,fontFamily:'PlusJakartaSans_700Bold'}}>{fare(data.week)}</Text>
          </View>
          <View style={{flex:1,backgroundColor:'rgba(255,255,255,0.12)',borderRadius:12,padding:11,gap:2}}>
            <Text style={{color:'#CFE8E2',fontSize:11}}>{screenText('copyLifetime')} {data.rides} {screenText('copyRidesCount')}</Text>
            <Text style={{color:'#FFFFFF',fontSize:15,fontFamily:'PlusJakartaSans_700Bold'}}>{fare(data.total)}</Text>
          </View>
        </View>
      </View></Reveal>
      {priority && <PriorityTierCard priority={priority} />}
      {(daily||monthly)&&<View style={styles.card}>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <Text style={styles.heading}>{range==='7d'?'7-day earnings':'30-day earnings'}</Text>
          <View style={{flexDirection:'row',backgroundColor:theme.surface2,borderRadius:99,padding:3,borderWidth:1,borderColor:theme.border}}>
            {(['7d','30d'] as const).map(r=><Pressable key={r} accessibilityRole="button" onPress={()=>setRange(r)}
              style={{paddingHorizontal:11,paddingVertical:4,borderRadius:99,backgroundColor:range===r?theme.teal:'transparent'}}>
              <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:range===r?'#FFFFFF':theme.muted}}>{r.toUpperCase()}</Text>
            </Pressable>)}
          </View>
        </View>
        {range==='7d'&&daily ? <View style={{flexDirection:'row',gap:5,alignItems:'flex-end',height:125}}>
          {daily.map((day,index)=><View key={day.day} accessible accessibilityLabel={dayLabel.format(new Date(day.day))+' · '+fare(day.total)} style={{flex:1,alignItems:'center',gap:6}}>
            <View style={{width:'70%',height:Math.max(3,Math.round(91*day.total/Math.max(1,...daily.map(d=>d.total)))),borderRadius:5,backgroundColor:index===daily.length-1?theme.gold:theme.teal}}/>
            <Text style={[styles.muted,{fontSize:11}]}>{dayLabel.format(new Date(day.day))}</Text>
          </View>)}
          {Array.from({length:Math.max(0,7-daily.length)},(_,index)=><View key={'future-'+index} style={{flex:1,alignItems:'center',gap:6}}><View style={{width:'70%',height:3,borderRadius:5,backgroundColor:theme.border}}/><Text style={[styles.muted,{fontSize:11}]}>{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][daily.length+index]}</Text></View>)}
        </View> : monthly ? <View style={{gap:8}}>
          <Text style={styles.muted}>{screenText('copyMonthStats')} {monthly.monthRides} {screenText('copyRidesGross')} {fare(monthly.monthTotal)} {screenText('copyNetTotal')} {fare(monthly.monthNet)}</Text>
          <View style={{flexDirection:'row',gap:2,alignItems:'flex-end',height:110}}>
            {monthly.days.map((day,idx)=>{
              const maxM=Math.max(1,...monthly.days.map(d=>d.total));
              return <View key={day.day} style={{flex:1,height:Math.max(3,Math.round(95*day.total/maxM)),borderRadius:3,backgroundColor:idx===monthly.days.length-1?theme.gold:day.total>0?theme.teal:theme.border}}/>;
            })}
          </View>
          <View style={{flexDirection:'row',justifyContent:'space-between'}}>
            <Text style={[styles.muted,{fontSize:10}]}>{monthly.days[0]?.day.slice(5)}</Text>
            <Text style={[styles.muted,{fontSize:10}]}>{screenText('uiToday')}</Text>
          </View>
        </View> : null}
        {monthly&&<Button secondary icon="receipt" label={screenText('uiDownloadShare30DayStatement')} onPress={()=>void Share.share({
          title:'Yamu Driver 30-Day Earnings Statement',
          message:`Yamu Driver Statement (Last 30 Days)\nRides: ${monthly.monthRides}\nGross: ${fare(monthly.monthTotal)}\nNet: ${fare(monthly.monthNet)}\n\n${monthly.statementCsv}`,
        })}/>}
      </View>}
      <View style={[styles.card,{gap:14}]}>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <Text style={styles.heading}>{t('commissionBalance')}</Text>
          <View style={{paddingHorizontal:10,paddingVertical:4,borderRadius:99,backgroundColor:theme.surface2,borderWidth:1,borderColor:theme.border}}>
            <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:theme.teal}}>SLST (LKR)</Text>
          </View>
        </View>
        {finance ? (() => {
          const limit = finance.commissionLimitMinor ?? 150000;
          const due = Math.max(0, finance.balance.balanceMinor);
          const pct = limit > 0 ? Math.min(100, Math.round((due / limit) * 100)) : 0;
          const locked = !!finance.ridesHidden || (limit > 0 && due >= limit);
          const nearLimit = !locked && limit > 0 && pct >= 75;
          const boxBg = locked ? theme.dangerSoft : due > 0 ? theme.goldSoft : theme.emeraldRowBg;
          const boxBorder = locked ? theme.danger : due > 0 ? theme.gold : theme.emerald;
          const boxInk = locked ? '#991B1B' : due > 0 ? '#92400E' : '#065F46';
          return <>
          <View style={{
            padding:14,borderRadius:14,borderWidth:1.4,
            borderColor:boxBorder,
            backgroundColor:boxBg,
            gap:10,
          }}>
            <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10}}>
              <View style={{flex:1,gap:2}}>
                <Text style={{fontSize:12.5,fontFamily:'PlusJakartaSans_700Bold',color:boxInk}}>
                  {locked?'Rides hidden · Commission limit reached':nearLimit?screenText('uiApproachingCommissionLimit'):finance.balance.balanceMinor<0?t('platformOwes'):due>0?screenText('uiOutstandingCommission'):'All clear · No dues'}
                </Text>
                <Text style={{fontSize:11.5,color:theme.muted}}>
                  {locked?'Pay now to unlock nearby rides immediately':due>0&&limit>0?`Limit ${fare(limit)} (${pct}% used)`:'Eligible for all nearby rides'}
                </Text>
              </View>
              <Text style={[styles.heading,{fontSize:20,color:boxInk}]}>
                {fare(Math.abs(finance.balance.balanceMinor))}
              </Text>
            </View>
            {limit>0&&due>0&&<View style={{height:7,borderRadius:99,backgroundColor:'rgba(11,63,54,0.12)',overflow:'hidden'}}>
              <View style={{width:`${pct}%`,height:'100%',borderRadius:99,backgroundColor:locked?theme.danger:nearLimit?'#D97706':theme.teal}}/>
            </View>}
            {due>0&&<View style={{flexDirection:'row',gap:8,flexWrap:'wrap'}}>
              {finance.cardEnabled&&<Button disabled={settleBusy} label={screenText('uiPayByCard')} onPress={()=>void settleCard()}/>}
              {finance.lankaQrEnabled&&<Button secondary disabled={settleBusy} label={screenText('uiPayViaLankaqr')} onPress={()=>void openLankaQrSettle()}/>}
              {!finance.cardEnabled&&!finance.lankaQrEnabled&&<Text style={styles.muted}>{screenText('uiContactDispatchToArrangeSettlement')}</Text>}
            </View>}
            {!!settleMsg&&<Text style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:'#065F46'}}>{settleMsg}</Text>}
            {!!settleErr&&<Text style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:'#991B1B'}}>{settleErr}</Text>}
          </View>

          {lankaQr&&<View style={{padding:14,borderRadius:14,backgroundColor:theme.bg,borderWidth:1,borderColor:theme.border,alignItems:'center',gap:8}}>
            <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:theme.teal}]}>{screenText('copyQrScan')} {fare(lankaQr.amountMinor)}</Text>
            <Image source={{uri:`data:image/png;base64,${lankaQr.qrPngBase64}`}} style={{width:190,height:190,borderRadius:12,backgroundColor:'#FFFFFF'}}/>
            <Text selectable style={[styles.muted,{fontSize:11}]}>{screenText('copyReference')} {lankaQr.reference}</Text>
            <Button secondary label={screenText('uiCloseQr')} onPress={()=>setLankaQr(undefined)}/>
          </View>}

          <View style={{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',rowGap:9}}>
            {([
              [screenText('uiNetEarnings'),finance.balance.netMinor,theme.emerald],
              ['Commission',finance.balance.commissionMinor,'#B45309'],
              [screenText('uiOnlinePayable'),finance.balance.onlinePayableMinor??0,'#0284C7'],
              [t('platformCredit'),finance.balance.discountMinor,theme.teal],
              ['Settled',finance.balance.settledMinor,'#065F46'],
              [screenText('uiAdjustments'),finance.balance.adjustedMinor,theme.muted],
            ] as const).map(([label,val,color])=><View key={label} style={{width:'48.5%',backgroundColor:theme.bg,borderRadius:12,paddingHorizontal:12,paddingVertical:10,borderWidth:1,borderColor:theme.border,gap:3}}>
              <Text numberOfLines={1} style={[styles.muted,{fontSize:11}]}>{label}</Text>
              <Text style={{fontSize:15,fontFamily:'PlusJakartaSans_700Bold',color}}>{fare(val)}</Text>
            </View>)}
          </View>

          <Statement/>
          <View style={{gap:8,paddingTop:4,borderTopWidth:1,borderTopColor:theme.border}}>
            <Text style={[styles.body,{fontSize:14,fontFamily:'PlusJakartaSans_700Bold',color:theme.teal}]}>{t('settlementHistory')}</Text>
            {finance.entries.length ? finance.entries.map(e=><View key={e.id} style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,paddingVertical:9,paddingHorizontal:12,borderRadius:12,backgroundColor:theme.bg,borderWidth:1,borderColor:theme.border}}>
              <View style={{flex:1,minWidth:0,gap:2}}>
                <Text style={[styles.body,{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:theme.ink}]}>{e.kind==='settlement'?'Settlement':e.kind==='payout'?'Platform payout':'Adjustment'}</Text>
                <Text numberOfLines={1} style={[styles.muted,{fontSize:11}]}>{e.reference} · {new Date(e.createdAt).toLocaleDateString()}</Text>
              </View>
              <Text style={{fontSize:14,fontFamily:'PlusJakartaSans_700Bold',color:theme.teal}}>{fare(e.amountMinor)}</Text>
            </View>) : <Text style={[styles.muted,{fontSize:12}]}>{screenText('uiNoSettlementsOrAdjustmentsRecordedYet')}</Text>}
          </View>
        </>; })() : <Text style={styles.muted}>{screenText('uiCommissionDetailsUnavailableReopenEarningsToRefresh')}</Text>}
        <Text style={[styles.muted,{fontSize:11}]}>{screenText('grossFareNote')}</Text>
      </View>
      </> : <View style={styles.card}>{failed ? <Text style={styles.muted}>{screenText('uiReopenEarningsToRetry')}</Text> : <YamuLoader compact label={screenText('uiLoadingEarnings')}/>}</View>)}
  </>;
}

const entryLabels={
  cash:'cash',settlement:'statementSettlement',adjustment:'uiAdjustments',payout:'statementCredit',
  offset:'statementOffset',transfer:'statementTransfer',ride:'statementRide',refund:'statementRefund',
} as const;
type MonthlyStatement={
  name:string;period:string;openingCash:number;openingOnline:number;closingCash:number;closingOnline:number;
  entries:{at:string;kind:keyof typeof entryLabels;reference:string;cash:number;online:number}[];
};
const sriLankaDate=(at:number)=>new Date(at+19800000).toISOString();

function Statement(){
  const {t}=useLanguage();
  const current=sriLankaDate(Date.now()).slice(0,7);
  const [period,setPeriod]=useState('');
  const [retry,setRetry]=useState(0);
  const [data,setData]=useState<MonthlyStatement>();
  const [failed,setFailed]=useState(false);
  const [page,setPage]=useState(0);
  useEffect(()=>{
    if(!period)return;
    const controller=new AbortController();
    setFailed(false);setData(undefined);setPage(0);
    request<MonthlyStatement>('finance/statement',{period},controller.signal)
      .then(result=>{if(!controller.signal.aborted)setData(result);})
      .catch(()=>{if(!controller.signal.aborted)setFailed(true);});
    return ()=>controller.abort();
  },[period,retry]);
  if(!period)return <Button secondary label={t('statementTitle')} onPress={()=>setPeriod(current)}/>;
  const move=(by:number)=>{
    const date=new Date(period+'-01T00:00:00Z');
    date.setUTCMonth(date.getUTCMonth()+by);
    setPeriod(date.toISOString().slice(0,7));
  };
  const balance=(cash:number,online:number)=>[t('statementDue')+'  '+fare(cash),t('uiOnlinePayable')+'  '+fare(online)].join('\n');
  const lines=data?.period===period?data.entries.map(e=>[
    sriLankaDate(Date.parse(e.at)).slice(0,10),t(entryLabels[e.kind]),fare(e.cash||e.online),e.reference
  ].filter(Boolean).join(' · ')):[];
  const opening=data?balance(data.openingCash,data.openingOnline):'';
  const closing=data?balance(data.closingCash,data.closingOnline):'';
  return <View style={{gap:12,padding:12,borderRadius:16,backgroundColor:theme.bg}}>
    <Text style={styles.body}>{t('statementTitle')}</Text>
    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
      <View style={{width:58}}><Button secondary label="‹" disabled={period==='2000-01'} onPress={()=>move(-1)}/></View>
      <Text style={styles.body}>{period}</Text>
      <View style={{width:58}}><Button secondary label="›" disabled={period>=current} onPress={()=>move(1)}/></View>
    </View>
    {failed?<Button label={t('uiTryAgain')} onPress={()=>setRetry(retry+1)}/>:
      data?.period!==period?<YamuLoader compact/>:<>
        <Text style={styles.muted}>{t('statementOpen')}</Text><Text style={styles.body}>{opening}</Text>
        {!lines.length&&<Text style={styles.muted}>{t('statementEmpty')}</Text>}
        {lines.slice(page*10,page*10+10).map((line,i)=><Text key={i} style={styles.muted}>{line}</Text>)}
        {page>0&&<Button secondary label={t('back')} onPress={()=>setPage(page-1)}/>}
        {lines.length>(page+1)*10&&<Button secondary label={t('next')} onPress={()=>setPage(page+1)}/>}
        <Text style={styles.muted}>{t('statementClose')}</Text><Text style={styles.body}>{closing}</Text>
        <Button label={t('statementShare')} onPress={()=>void Share.share({message:[
          data.name,t('statementTitle')+' · '+period,t('statementOpen'),opening,...lines,t('statementClose'),closing
        ].join('\n')}).catch(()=>setFailed(true))}/>
      </>}
    <Button secondary label={t('back')} onPress={()=>setPeriod('')}/>
  </View>;
}
