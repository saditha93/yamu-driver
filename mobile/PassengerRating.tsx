import {useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import {request,type Trip} from './client';
import {Icon} from './Design';
import {useLanguage} from './Language';
import {Button,styles} from './Ui';

export function PassengerRating({trip}:{trip:Trip}){
 const {t}=useLanguage();
 const [stars,setStars]=useState(0);
 const [submitted,setSubmitted]=useState<number>();
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState(false);
 if(!trip.canRatePassenger||trip.status!=='completed')return null;
 const saved=trip.passengerStars??submitted;
 async function save(){
   if(!stars||busy)return;
   setBusy(true);setError(false);
   try{
     const result=await request<{stars:number}>('passenger-reviews',{tripId:trip.id,stars});
     setSubmitted(result.stars);
   }catch{setError(true);}finally{setBusy(false);}
 }
 return <View style={{padding:12,borderRadius:16,backgroundColor:'#EDF4EF',gap:10}}>
   <Text style={styles.heading}>{saved?t('ratingSaved'):t('ratePassenger')}</Text>
   {saved?<Text style={styles.body}>{saved} / 5</Text>:<>
     <View style={{flexDirection:'row',justifyContent:'space-between'}}>
       {[1,2,3,4,5].map(n=><Pressable key={n} disabled={busy} accessibilityRole="radio" accessibilityState={{checked:n===stars}}
         accessibilityLabel={t('ratePassenger')+' '+n+' / 5'} onPress={()=>setStars(n)}
         style={{minHeight:46,flex:1,alignItems:'center',justifyContent:'center'}}>
         <Icon name="star" size={30} color={n<=stars?'#996000':'#80918B'}/>
       </Pressable>)}
     </View>
     <Button disabled={!stars||busy} label={t('sendStars')} onPress={()=>void save()}/>
     {error&&<Text accessibilityRole="alert" style={styles.error}>{t('prefsIssue')}</Text>}
   </>}
 </View>;
}
