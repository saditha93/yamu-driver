import {localized as screenText} from './Language';
import {useLanguage} from './Language';
import {useEffect,useState} from 'react';
import {Text,View} from 'react-native';
import {palette} from './HeritageAssets';
import {Icon} from './Design';
import {fare,type Trip} from './client';
import {Button,styles} from './Ui';

export function PickupWait({trip,disabled,onNoShow}:{trip:Trip;disabled:boolean;onNoShow?:()=>void}){
  const {t}=useLanguage();
 const [seconds,setSeconds]=useState(0);
 const [details,setDetails]=useState(false);
 useEffect(()=>{
  if(!trip.arrivedAt)return;
  const elapsed=Date.parse(trip.serverTime??new Date().toISOString())-Date.parse(trip.arrivedAt);
  const start=performance.now();
  const tick=()=>setSeconds(Math.max(0,Math.floor((elapsed+performance.now()-start)/1000)));
  tick();const timer=setInterval(tick,1000);return()=>clearInterval(timer);
 },[trip.arrivedAt,trip.serverTime]);
 const policy=trip.pickupPolicy;
 if(!policy||!trip.arrivedAt||trip.status!=='arrived')return null;
 const freeSecs=policy.free_minutes*60;
 const inGrace=seconds<freeSecs;
 const graceLeft=Math.max(0,freeSecs-seconds);
 const minutes=Math.max(0,Math.min(policy.no_show_minutes,Math.floor(seconds/60))-policy.free_minutes);
 const liveFeeMinor=minutes*policy.wait_minor;
 return <View style={{gap:8,padding:13,backgroundColor:inGrace?'#edf4ef':'#FFF4DB',borderWidth:1.5,borderColor:inGrace?'#A7F3D0':'#F59E0B',borderRadius:15}}>
  <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
   <View style={{flexDirection:'row',alignItems:'center',gap:6,flex:1}}><Icon name="clock" size={19} color={inGrace?'#047857':'#B45309'}/><Text style={[styles.heading,{color:inGrace?palette['brand-primary']:'#92400E'}]}>{t('waiting')}</Text></View>
   <Text style={[styles.pin,{fontSize:22,letterSpacing:0,color:inGrace?palette['brand-primary']:'#92400E'}]}>{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</Text>
  </View>
  <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
   <View style={{paddingHorizontal:10,paddingVertical:4,borderRadius:99,backgroundColor:inGrace?'#D1FAE5':'#FEE2E2'}}>
    <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:inGrace?'#047857':'#B91C1C'}}>
     {inGrace?`Free grace ${Math.floor(graceLeft/60)}:${String(graceLeft%60).padStart(2,'0')} left`:`Live wait fee · ${fare(liveFeeMinor)}`}
    </Text>
   </View>
   <Text style={[styles.muted,{fontSize:11}]}>+{fare(policy.wait_minor)}{screenText('copyPerMin')}</Text>
  </View>
  <View accessible accessibilityLabel={t('waiting')} style={{height:6,borderRadius:8,backgroundColor:'rgba(15,61,62,0.12)',overflow:'hidden'}}><View style={{height:6,backgroundColor:inGrace?'#10B981':'#E11D48',width:`${Math.min(100,seconds/Math.max(1,policy.no_show_minutes*60)*100)}%`}}/></View>
  <Button secondary icon="receipt" label={t(details?'hideWaitPolicy':'showWaitPolicy')} onPress={()=>setDetails(v=>!v)}/>
  {details&&<>
    <Text style={styles.body}>{t('minuteRate',{free:policy.free_minutes,rate:fare(policy.wait_minor)})}</Text>
    <Text style={styles.muted}>{t('waitingCap',{limit:policy.no_show_minutes,fee:fare(policy.cancel_minor)})}</Text>
  </>}
  {onNoShow&&<Button secondary label={t('noShow')} disabled={disabled||seconds<policy.no_show_minutes*60} onPress={onNoShow}/>}
 </View>;
}
