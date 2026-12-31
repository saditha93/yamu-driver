import {useState} from 'react';
import {Text,TextInput,View} from 'react-native';
import {request} from './client';
import {useLanguage} from './Language';
import {Button,styles,theme} from './Ui';

export type ReleaseCase={
  id:string;releases:number;outcomes:number;until:string|null;
  appealed:boolean;decision:'uphold'|'excuse'|null;response:string|null;
};

export function resumeTime(iso:string,language:string){
  return new Intl.DateTimeFormat(language+'-LK',{
    timeZone:'Asia/Colombo',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'
  }).format(new Date(iso));
}

export function ReleaseReview({review}:{review:ReleaseCase}){
  const {t,language}=useLanguage();
  const [message,setMessage]=useState('');
  const [editing,setEditing]=useState(false);
  const [sending,setSending]=useState(false);
  const [sent,setSent]=useState(false);
  const [failed,setFailed]=useState(false);
  const restored=review.decision==='excuse';
  const paused=!!review.until&&Date.parse(review.until)>Date.now()&&!restored;
  async function submit(){
    if(sending||message.trim().length<3)return;
    setSending(true);setFailed(false);
    try{
      await request('drivers/me/release-appeals',{id:review.id,message:message.trim()});
      setSent(true);setMessage('');
    }catch{setFailed(true);}
    finally{setSending(false);}
  }
  return <View style={[styles.card,{backgroundColor:restored?theme.emeraldSoft:theme.goldSoft,gap:10}]}>
    <Text accessibilityLiveRegion="polite" style={styles.heading}>{restored?t('releaseExcused'):paused?
      t('releasePaused',{time:resumeTime(review.until!,language)}):t(review.until?'releaseEnded':'releaseWarning')}</Text>
    {!restored&&<Text style={styles.body}>{t('releaseRate',{count:review.releases,total:review.outcomes})}</Text>}
    {!review.until&&!restored&&<Text style={styles.muted}>{t('releaseRisk')}</Text>}
    {review.decision==='uphold'&&<Text style={styles.body}>{t('releaseUpheld')}</Text>}
    {!!review.response&&<Text style={styles.body}>{review.response}</Text>}
    {!review.decision&&(sent||review.appealed?<Text style={styles.body}>{t('releasePending')}</Text>:editing?<>
      <TextInput style={[styles.input,{minHeight:88}]} multiline maxLength={400} value={message}
        onChangeText={setMessage} editable={!sending} accessibilityLabel={t('releaseExplain')} placeholder={t('releaseExplain')}/>
      {failed&&<Text accessibilityRole="alert" style={styles.error}>{t('releaseError')}</Text>}
      <Button label={t('releaseSend')} disabled={sending||message.trim().length<3} onPress={()=>void submit()}/>
      <Button secondary label={t('back')} disabled={sending} onPress={()=>setEditing(false)}/>
    </>:<Button secondary label={t('releaseReview')} onPress={()=>setEditing(true)}/>)}
  </View>;
}
