import {useLanguage} from './Language';
import {palette} from './HeritageAssets';
import {RouteSummary,Tile,Reveal,HeritageBackdrop,Icon,YamuLoader} from './Design';
import { useEffect, useState } from 'react';
import { Image, Pressable, Share, Text, TextInput, View } from 'react-native';
import { fare, request, type Trip } from './client';
import { Button, CashReceipt, styles } from './Ui';

type Review = { stars: number; comment: string };
type Issue = { category: string; status: string; reply: string | null };
type Entry = Trip & { endedAt: string; review: Review | null; issue: Issue | null; cancellationReason?: string };
type Page = { items: Entry[]; next: string | null };
const when = new Intl.DateTimeFormat('en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });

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
    catch (e) { setError(e instanceof Error ? e.message : 'Try again.'); }
    finally { setBusy(false); }
  }
  if (issue) return <View style={{ gap: 6 }}>
    <Text style={styles.body}>Support · {issue.category} · {issue.status}</Text>
    {!!issue.reply && <Text selectable style={styles.body}>Dispatch · {issue.reply}</Text>}
  </View>;
  if (!open) return <Button secondary label={t('reportProblem')} onPress={() => setOpen(true)} />;
  return <>
    <Text style={styles.heading}>{t('contactDispatch')}</Text>
    <Text style={styles.muted}>One report per ride. For emergencies, contact local emergency services directly.</Text>
    {['Fare', 'Lost item', 'Conduct', 'Other'].map(value =>
      <Button key={value} secondary={value !== category} disabled={busy} label={(value === category ? '✓ ' : '') + value}
        onPress={() => choose(value)} />)}
    <TextInput accessibilityLabel="Problem details" multiline maxLength={1000} editable={!busy}
      style={[styles.input, { minHeight: 90 }]} placeholder={t('reportPlaceholder')}
      placeholderTextColor="#536761" value={details} onChangeText={edit} />
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <Button disabled={busy || !category || details.trim().length < 5} label={busy ? 'Sending…' : 'Send report'} onPress={() => void send()} />
    <Button secondary disabled={busy} label={t('cancelReport')} onPress={() => setOpen(false)} />
  </>;
}

function Record({ item }: { item: Entry }) {
  const [expanded, setExpanded] = useState(false);
  return <View style={styles.card}>
    <Text style={styles.muted}>{when.format(new Date(item.endedAt))} · {item.status}</Text>
    <RouteSummary pickup={item.pickup} dropoff={item.dropoff}/>
    {item.status === 'completed' ? <CashReceipt trip={item} /> :
      <Text style={styles.muted}>{item.cancellationReason ?? 'Cancelled'} · #{item.id.slice(0, 12).toUpperCase()}</Text>}
      {!!item.cancellationMinor&&<Text style={styles.body}>Uncollected cancellation fee · {fare(item.cancellationMinor)}</Text>}
      {!!item.waitingMinor&&<Text style={styles.body}>Waiting charge included · {fare(item.waitingMinor)}</Text>}
    <Button secondary label={expanded ? 'Close details' : item.issue ? 'Support · ' + item.issue.status : 'Ride support'}
      onPress={() => setExpanded(v => !v)} />
    <View style={{ display: expanded ? "flex" : "none", gap: 10 }}>

      <Report id={item.id} initial={item.issue} />
    </View>
  </View>;
}

export function RideHistory() {
  const [open, setOpen] = useState(false);
  return <>
    <Tile icon="route" title={open?'Close ride history':'Ride history & receipts'} subtitle="View your trips and receipts" onPress={()=>setOpen(v=>!v)}/>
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
        <View style={{width:44,height:44,borderRadius:22,backgroundColor:palette['bg-surface-2'],alignItems:'center',justifyContent:'center'}}>
          <Icon name="route" size={20} color={palette['brand-primary']}/>
        </View>
        <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>{t('noHistory')}</Text>
        <Text style={[styles.muted,{fontSize:12,textAlign:'center'}]}>Completed and cancelled trips will appear here with receipts.</Text>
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
  const [daily,setDaily]=useState<Daily[]>();
  const [monthly,setMonthly]=useState<Monthly>();
  const [range,setRange]=useState<'7d'|'30d'>('7d');
  const [open, setOpen] = useState(true);
  const [failed, setFailed] = useState(false);
  const [settleBusy, setSettleBusy] = useState(false);
  const [settleMsg, setSettleMsg] = useState('');
  const [settleErr, setSettleErr] = useState('');
  const [lankaQr, setLankaQr] = useState<LankaQrSettle>();

  async function settleCard() {
    setSettleBusy(true); setSettleErr(''); setSettleMsg('');
    try {
      const updated = await request<Finance>('finance/settle-card', {});
      setFinance(updated);
      setLankaQr(undefined);
      setSettleMsg('Commission settled! Rides are unlocked.');
    } catch (e) {
      setSettleErr(e instanceof Error ? e.message : 'Could not settle commission by card.');
    } finally { setSettleBusy(false); }
  }

  async function openLankaQrSettle() {
    setSettleBusy(true); setSettleErr(''); setSettleMsg('');
    try {
      setLankaQr(await request<LankaQrSettle>('finance/settle-lankaqr', {}));
    } catch (e) {
      setSettleErr(e instanceof Error ? e.message : 'LankaQR commission payment unavailable.');
    } finally { setSettleBusy(false); }
  }
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setData(undefined);
    setFailed(false);
    request<Finance>('finance',undefined,controller.signal).then(result=>{if(!controller.signal.aborted)setFinance(result);}).catch(()=>{if(!controller.signal.aborted)setFinance(undefined);});
    setDaily(undefined);
    request<Daily[]>('earnings/weekly',undefined,controller.signal).then(result=>{if(!controller.signal.aborted)setDaily(result);}).catch(()=>{});
    request<Monthly>('earnings/monthly',undefined,controller.signal).then(result=>{if(!controller.signal.aborted)setMonthly(result);}).catch(()=>{});
    request<Totals>('earnings', undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [open]);
  return <>
    {!standalone&&<Tile icon="wallet" title={open?'Earnings overview':'Earnings & ratings'} subtitle="Cash fares and driver performance" onPress={()=>setOpen(v=>!v)}/>}
    {open && (data ? <>
      <Reveal><View style={{padding:18,borderRadius:22,overflow:'hidden',backgroundColor:palette['brand-primary'],gap:12}}>
        <HeritageBackdrop/>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
            <Icon name="cash" color={palette['brand-accent']}/>
            <Text style={[styles.body,{color:'#D9EFE9',fontSize:13}]}>Today · Cash collected</Text>
          </View>
          <View style={{paddingHorizontal:10,paddingVertical:4,borderRadius:99,backgroundColor:'rgba(255,255,255,0.14)'}}>
            <Text style={{color:palette['brand-accent'],fontSize:12,fontFamily:'PlusJakartaSans_700Bold'}}>
              {data.average == null ? '★ New driver' : `★ ${data.average.toFixed(1)} (${data.ratings})`}
            </Text>
          </View>
        </View>
        <Text style={[styles.title,{color:'white',fontSize:30}]}>{fare(data.today)}</Text>
        <View style={{flexDirection:'row',gap:8}}>
          <View style={{flex:1,backgroundColor:'rgba(255,255,255,0.12)',borderRadius:14,padding:10,gap:2}}>
            <Text style={{color:'#CFE8E2',fontSize:11}}>Since Monday</Text>
            <Text style={{color:'white',fontSize:15,fontFamily:'PlusJakartaSans_700Bold'}}>{fare(data.week)}</Text>
          </View>
          <View style={{flex:1,backgroundColor:'rgba(255,255,255,0.12)',borderRadius:14,padding:10,gap:2}}>
            <Text style={{color:'#CFE8E2',fontSize:11}}>All time · {data.rides} rides</Text>
            <Text style={{color:'white',fontSize:15,fontFamily:'PlusJakartaSans_700Bold'}}>{fare(data.total)}</Text>
          </View>
        </View>
      </View></Reveal>
      {(daily||monthly)&&<View style={styles.card}>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <Text style={styles.heading}>{range==='7d'?'7-day earnings':'30-day earnings'}</Text>
          <View style={{flexDirection:'row',backgroundColor:palette['bg-surface-2'],borderRadius:99,padding:3,borderWidth:1,borderColor:palette.border}}>
            {(['7d','30d'] as const).map(r=><Pressable key={r} accessibilityRole="button" onPress={()=>setRange(r)}
              style={{paddingHorizontal:10,paddingVertical:4,borderRadius:99,backgroundColor:range===r?palette['brand-primary']:'transparent'}}>
              <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:range===r?'white':palette['ink-secondary']}}>{r.toUpperCase()}</Text>
            </Pressable>)}
          </View>
        </View>
        {range==='7d'&&daily ? <View style={{flexDirection:'row',gap:5,alignItems:'flex-end',height:125}}>
          {daily.map((day,index)=><View key={day.day} accessible accessibilityLabel={dayLabel.format(new Date(day.day))+' · '+fare(day.total)} style={{flex:1,alignItems:'center',gap:6}}>
            <View style={{width:'70%',height:Math.max(3,Math.round(91*day.total/Math.max(1,...daily.map(d=>d.total)))),borderRadius:5,backgroundColor:index===daily.length-1?palette['brand-accent']:palette['brand-primary']}}/>
            <Text style={[styles.muted,{fontSize:11}]}>{dayLabel.format(new Date(day.day))}</Text>
          </View>)}
          {Array.from({length:Math.max(0,7-daily.length)},(_,index)=><View key={'future-'+index} style={{flex:1,alignItems:'center',gap:6}}><View style={{width:'70%',height:3,borderRadius:5,backgroundColor:palette.border}}/><Text style={[styles.muted,{fontSize:11}]}>{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][daily.length+index]}</Text></View>)}
        </View> : monthly ? <View style={{gap:8}}>
          <Text style={styles.muted}>30 days: {monthly.monthRides} rides · Gross {fare(monthly.monthTotal)} · Net {fare(monthly.monthNet)}</Text>
          <View style={{flexDirection:'row',gap:2,alignItems:'flex-end',height:110}}>
            {monthly.days.map((day,idx)=>{
              const maxM=Math.max(1,...monthly.days.map(d=>d.total));
              return <View key={day.day} style={{flex:1,height:Math.max(3,Math.round(95*day.total/maxM)),borderRadius:3,backgroundColor:idx===monthly.days.length-1?palette['brand-accent']:day.total>0?palette['brand-primary']:palette.border}}/>;
            })}
          </View>
          <View style={{flexDirection:'row',justifyContent:'space-between'}}>
            <Text style={[styles.muted,{fontSize:10}]}>{monthly.days[0]?.day.slice(5)}</Text>
            <Text style={[styles.muted,{fontSize:10}]}>Today</Text>
          </View>
        </View> : null}
        {monthly&&<Button secondary icon="receipt" label="Download / Share 30-day statement" onPress={()=>void Share.share({
          title:'Yamu Driver 30-Day Earnings Statement',
          message:`Yamu Driver Statement (Last 30 Days)\nRides: ${monthly.monthRides}\nGross: ${fare(monthly.monthTotal)}\nNet: ${fare(monthly.monthNet)}\n\n${monthly.statementCsv}`,
        })}/>}
      </View>}
      <View style={[styles.card,{gap:14}]}>
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
          <Text style={styles.heading}>{t('commissionBalance')}</Text>
          <View style={{paddingHorizontal:10,paddingVertical:4,borderRadius:99,backgroundColor:palette['bg-surface-2']}}>
            <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}}>SLST (LKR)</Text>
          </View>
        </View>
        {finance ? (() => {
          const limit = finance.commissionLimitMinor ?? 150000;
          const due = Math.max(0, finance.balance.balanceMinor);
          const pct = limit > 0 ? Math.min(100, Math.round((due / limit) * 100)) : 0;
          const locked = !!finance.ridesHidden || (limit > 0 && due >= limit);
          const nearLimit = !locked && limit > 0 && pct >= 75;
          return <>
          <View style={{
            padding:14,borderRadius:16,borderWidth:1.5,
            borderColor:locked?'#DC2626':due>0?'#F59E0B':'#10B981',
            backgroundColor:locked?'#FEE2E2':due>0?'#FEF3C7':'#E4F3EB',
            gap:10,
          }}>
            <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10}}>
              <View style={{flex:1,gap:2}}>
                <Text style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:locked?'#991B1B':due>0?'#92400E':'#065F46'}}>
                  {locked?'Rides hidden · Commission limit reached':nearLimit?'Approaching commission limit':finance.balance.balanceMinor<0?t('platformOwes'):due>0?'Outstanding commission':'All clear · No dues'}
                </Text>
                <Text style={{fontSize:11,color:locked?'#7F1D1D':due>0?'#78350F':'#047857'}}>
                  {locked?'Pay now to unlock nearby rides immediately':due>0&&limit>0?`Limit ${fare(limit)} (${pct}% used)`:'Eligible for all nearby rides'}
                </Text>
              </View>
              <Text style={[styles.heading,{fontSize:20,color:locked?'#991B1B':due>0?'#92400E':'#065F46'}]}>
                {fare(Math.abs(finance.balance.balanceMinor))}
              </Text>
            </View>
            {limit>0&&due>0&&<View style={{height:7,borderRadius:99,backgroundColor:'rgba(0,0,0,0.09)',overflow:'hidden'}}>
              <View style={{width:`${pct}%`,height:'100%',borderRadius:99,backgroundColor:locked?'#DC2626':nearLimit?'#D97706':'#0F766E'}}/>
            </View>}
            {due>0&&<View style={{flexDirection:'row',gap:8,flexWrap:'wrap'}}>
              <View style={{flex:1,minWidth:130}}>
                <Button disabled={settleBusy} label={settleBusy?'Processing…':finance.commissionCard?`Pay with ${finance.commissionCard.brand} ••${finance.commissionCard.last4}`:'Pay with Card'} onPress={()=>void settleCard()}/>
              </View>
              <View style={{flex:1,minWidth:120}}>
                <Button secondary disabled={settleBusy} label="Pay via LankaQR" onPress={()=>void openLankaQrSettle()}/>
              </View>
            </View>}
            {!!settleMsg&&<Text style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:'#065F46'}}>{settleMsg}</Text>}
            {!!settleErr&&<Text style={{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',color:'#991B1B'}}>{settleErr}</Text>}
          </View>

          {lankaQr&&<View style={{padding:14,borderRadius:16,backgroundColor:palette['bg-surface-2'],borderWidth:1,borderColor:palette.border,alignItems:'center',gap:8}}>
            <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>Scan LankaQR · {fare(lankaQr.amountMinor)}</Text>
            <Image source={{uri:`data:image/png;base64,${lankaQr.qrPngBase64}`}} style={{width:190,height:190,borderRadius:12,backgroundColor:'#fff'}}/>
            <Text selectable style={[styles.muted,{fontSize:11}]}>Ref: {lankaQr.reference}</Text>
            <Button secondary label="Close QR" onPress={()=>setLankaQr(undefined)}/>
          </View>}

          <View style={{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',rowGap:9}}>
            {([
              ['Net earnings',finance.balance.netMinor,'#0F766E'],
              ['Commission',finance.balance.commissionMinor,'#B45309'],
              ['Online payable',finance.balance.onlinePayableMinor??0,'#0284C7'],
              [t('platformCredit'),finance.balance.discountMinor,'#0F3D3E'],
              ['Settled',finance.balance.settledMinor,'#065F46'],
              ['Adjustments',finance.balance.adjustedMinor,'#526666'],
            ] as const).map(([label,val,color])=><View key={label} style={{width:'48.5%',backgroundColor:palette['bg-surface-2'],borderRadius:14,paddingHorizontal:12,paddingVertical:10,borderWidth:1,borderColor:palette.border,gap:3}}>
              <Text numberOfLines={1} style={[styles.muted,{fontSize:11}]}>{label}</Text>
              <Text style={{fontSize:15,fontFamily:'PlusJakartaSans_700Bold',color}}>{fare(val)}</Text>
            </View>)}
          </View>

          <View style={{gap:8,paddingTop:4,borderTopWidth:1,borderTopColor:palette.border}}>
            <Text style={[styles.body,{fontSize:14,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>{t('settlementHistory')}</Text>
            {finance.entries.length ? finance.entries.map(e=><View key={e.id} style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,paddingVertical:8,paddingHorizontal:11,borderRadius:12,backgroundColor:palette['bg-surface-2'],borderWidth:1,borderColor:palette.border}}>
              <View style={{flex:1,minWidth:0,gap:2}}>
                <Text style={[styles.body,{fontSize:13,fontFamily:'PlusJakartaSans_700Bold'}]}>{e.kind==='settlement'?'Settlement':e.kind==='payout'?'Platform payout':'Adjustment'}</Text>
                <Text numberOfLines={1} style={[styles.muted,{fontSize:11}]}>{e.reference} · {new Date(e.createdAt).toLocaleDateString()}</Text>
                <Text selectable style={[styles.muted,{fontSize:10}]}>#{e.id.slice(0,12).toUpperCase()}</Text>
              </View>
              <Text style={{fontSize:14,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}}>{fare(e.amountMinor)}</Text>
            </View>) : <Text style={[styles.muted,{fontSize:12}]}>No settlements or adjustments recorded yet.</Text>}
          </View>
        </>; })() : <Text style={styles.muted}>Commission details unavailable. Reopen earnings to refresh.</Text>}
        <Text style={[styles.muted,{fontSize:11}]}>Gross cash fares use Sri Lanka Standard Time (SLST).</Text>
      </View>
      </> : <View style={styles.card}>{failed ? <Text style={styles.muted}>Reopen earnings to retry.</Text> : <YamuLoader compact label="Loading earnings…"/>}</View>)}
  </>;
}
