import {useLanguage} from './Language';
import {palette} from './HeritageAssets';
import {RouteSummary,Tile,Reveal,HeritageBackdrop,Icon} from './Design';
import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { fare, request, type Trip } from './client';
import { Button, CashReceipt, styles } from './Shell';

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
    {busy ? <Text accessibilityLiveRegion="polite" style={styles.muted}>{t('loadingRides')}</Text> : failed ?
      <Button secondary label={t('retryHistory')} onPress={() => setQuery({...query})}/> :
      items.length ? items.map(item=><Record key={item.id} item={item}/>) : <Text style={styles.muted}>{t('noHistory')}</Text>}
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

type Finance={balance:{commissionMinor:number;discountMinor:number;paidMinor:number;netMinor:number;settledMinor:number;adjustedMinor:number;balanceMinor:number};entries:{id:string;kind:string;amountMinor:number;reference:string;createdAt:string}[]};
type Daily={day:string;total:number;rides:number};
const dayLabel=new Intl.DateTimeFormat('en-LK',{weekday:'short',timeZone:'UTC'});
type Totals = { today: number; week: number; total: number; rides: number; average: number | null; ratings: number };
export function Earnings({standalone=false}:{standalone?:boolean}={}) {
  const {t}=useLanguage();
  const [data, setData] = useState<Totals>();
  const [finance,setFinance]=useState<Finance>();
  const [daily,setDaily]=useState<Daily[]>();
  const [open, setOpen] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setData(undefined);
    setFailed(false);
    request<Finance>('finance',undefined,controller.signal).then(result=>{if(!controller.signal.aborted)setFinance(result);}).catch(()=>{if(!controller.signal.aborted)setFinance(undefined);});
    setDaily(undefined);
    request<Daily[]>('earnings/weekly',undefined,controller.signal).then(result=>{if(!controller.signal.aborted)setDaily(result);}).catch(()=>{});
    request<Totals>('earnings', undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [open]);
  return <>
    {!standalone&&<Tile icon="wallet" title={open?'Earnings overview':'Earnings & ratings'} subtitle="Cash fares and driver performance" onPress={()=>setOpen(v=>!v)}/>}
    {open && (data ? <>
      <Reveal><View style={{padding:18,borderRadius:22,overflow:'hidden',backgroundColor:palette['brand-primary'],gap:7}}>
        <HeritageBackdrop/>
        <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
          <Icon name="cash" color={palette['brand-accent']}/>
          <Text style={[styles.body,{color:'white',flex:1}]}>Today · Cash collected</Text>
        </View>
        <Text style={[styles.title,{color:'white'}]}>{fare(data.today)}</Text>
        <Text style={[styles.body,{color:'white'}]}>Since Monday · {fare(data.week)}</Text>
        <Text style={[styles.muted,{color:'#F1F8F4'}]}>All time · {fare(data.total)} · {data.rides} rides</Text>
      </View></Reveal>
      {daily&&<View style={styles.card}>
        <Text style={styles.heading}>Weekly earnings (LKR)</Text>
        <View style={{flexDirection:'row',gap:5,alignItems:'flex-end',height:125}}>
          {daily.map((day,index)=><View key={day.day} accessible accessibilityLabel={dayLabel.format(new Date(day.day))+' · '+fare(day.total)} style={{flex:1,alignItems:'center',gap:6}}>
            <View style={{width:'70%',height:Math.max(3,Math.round(91*day.total/Math.max(1,...daily.map(d=>d.total)))),borderRadius:5,backgroundColor:index===daily.length-1?palette['brand-accent']:palette['brand-primary']}}/>
            <Text style={[styles.muted,{fontSize:11}]}>{dayLabel.format(new Date(day.day))}</Text>
          </View>)}
          {Array.from({length:Math.max(0,7-daily.length)},(_,index)=><View key={'future-'+index} style={{flex:1,alignItems:'center',gap:6}}><View style={{width:'70%',height:3,borderRadius:5,backgroundColor:palette.border}}/><Text style={[styles.muted,{fontSize:11}]}>{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][daily.length+index]}</Text></View>)}
        </View>
      </View>}
      <View style={styles.card}>
        <Text style={styles.heading}>{data.average == null ? 'No ratings yet' : '★ ' + data.average.toFixed(2) + '/5 · ' + data.ratings + ' ratings'}</Text>
        {finance ? <>
          <Text style={styles.heading}>{t('commissionBalance')}</Text>
          <Text style={styles.body}>{t('platformCredit')} · {fare(finance.balance.discountMinor)}</Text>
          <Text style={styles.body}>Platform paid · {fare(finance.balance.paidMinor)}</Text>
          <Text style={styles.body}>Commission · {fare(finance.balance.commissionMinor)}</Text>
          <Text style={styles.body}>Net earnings · {fare(finance.balance.netMinor)}</Text>
          <Text style={styles.body}>Settled · {fare(finance.balance.settledMinor)}</Text>
          <Text style={styles.body}>Adjustments · {fare(finance.balance.adjustedMinor)}</Text>
          <Text style={styles.heading}>{finance.balance.balanceMinor<0?t('platformOwes'):'Outstanding'} · {fare(Math.abs(finance.balance.balanceMinor))}</Text>
          <Text style={styles.heading}>{t('settlementHistory')}</Text>
          {finance.entries.map(e=><View key={e.id}><Text style={styles.body}>{e.kind==='settlement'?'Settlement':e.kind==='payout'?'Platform payout':'Adjustment'} · {fare(e.amountMinor)}</Text><Text style={styles.muted}>{e.reference} · {new Date(e.createdAt).toLocaleDateString()}</Text><Text selectable style={styles.muted}>Receipt {e.id.slice(0,12).toUpperCase()}</Text></View>)}
        </> : <Text style={styles.muted}>Commission details unavailable. Reopen earnings to refresh.</Text>}
        <Text style={styles.muted}>Gross cash fares use Sri Lanka time.</Text>
      </View>
      </> : <View style={styles.card}><Text style={styles.muted}>{failed ? 'Reopen earnings to retry.' : 'Loading earnings…'}</Text></View>)}
  </>;
}
