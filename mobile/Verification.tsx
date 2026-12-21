import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync } from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import {Icon,Reveal,type IconName} from './Design';
import {palette} from './HeritageAssets';
import { Button, styles } from './Shell';
import { auth, request } from './client';

const labels = {
  fullName: 'Full name on licence', plate: 'Registration number', vehicle: 'Vehicle make and model',
  colour: 'Colour', licenceUntil: 'Licence expiry', insuranceUntil: 'Insurance expiry',
};
const documents = { licence: 'Driving licence', registration: 'Vehicle registration', insurance: 'Insurance certificate' };
type Field = keyof typeof labels;
type Kind = keyof typeof documents;
type Photo = { uri: string; base64: string; extractedText?: string };
type Category = { code: string; name: string; seats: number };
const categoryIcons: Record<string,IconName> = { tuk:'tuk', van:'van', xl:'van' };
const steps = ['Vehicle class','Scan documents','Driver details','Review application'];
export type Check = Partial<Record<Field, string>> & {
  status: 'missing' | 'pending' | 'rejected' | 'approved' | 'expired' | 'suspended';
  revision?: string; reason?: string;categoryCode?:string;
};

export function Verification({ check, submitted, showDocuments=false }: { check: Check; submitted: (next: Check) => void; showDocuments?:boolean }) {
  const [step,setStep]=useState(0);
  const [category,setCategory]=useState(check.categoryCode??'');
  const [categories,setCategories]=useState<Category[]>([]);
  const [categoryError,setCategoryError]=useState(false);
  const [categoryAttempt,setCategoryAttempt]=useState(0);
  const [details, setDetails] = useState(() => Object.fromEntries(Object.keys(labels).map(k => [k, check[k as Field] ?? ''])));
  const [photos, setPhotos] = useState<Partial<Record<Kind, Photo>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [academyKey,setAcademyKey]=useState('');
  const [academyDone,setAcademyDone]=useState(false);
  const [academyError,setAcademyError]=useState(false);
  useEffect(()=>{
    if(check.status!=='pending'||!auth)return;
    let active=true;
    auth.auth.getSession().then(async ({data})=>{
      const id=data.session?.user.id;
      if(!id)return;
      const key='yamu.safety-academy.v1.'+id;
      const completed=await SecureStore.getItemAsync(key);
      if(active){setAcademyKey(key);setAcademyDone(completed==='done');}
    }).catch(()=>{if(active)setAcademyError(true);});
    return()=>{active=false;};
  },[check.status]);

  async function completeAcademy(){
    setAcademyError(false);
    try{
      await SecureStore.setItemAsync(academyKey,'done');
      setAcademyDone(true);
    }catch{setAcademyError(true);}
  }
  const editable = ['missing', 'rejected', 'expired'].includes(check.status);
  useEffect(()=>{
    if(!editable&&!check.categoryCode)return;
    const controller=new AbortController();
    setCategoryError(false);
    request<Category[]>('categories',undefined,controller.signal)
      .then(setCategories)
      .catch(()=>{if(!controller.signal.aborted)setCategoryError(true);});
    return()=>controller.abort();
  },[editable,check.categoryCode,categoryAttempt]);

  async function choose(kind: Kind, camera=false) {
    setBusy(true);
    setError('');
    try {
      if(camera&&!(await requestCameraPermissionsAsync()).granted){
        setError('Allow camera access or choose a photo from your library.');
        return;
      }
      const pick=camera?launchCameraAsync:launchImageLibraryAsync;
      const result=await pick({mediaTypes:['images'],quality:1});
      if (result.canceled) return;
      const { uri, width, height } = result.assets[0];
      const resize = width > height ? { width: Math.min(width, 1400) } : { height: Math.min(height, 1400) };
      const photo = await manipulateAsync(uri, [{ resize }], { format: SaveFormat.JPEG, compress: 0.72, base64: true });
      if (!photo.base64 || photo.base64.length > 900000 || Math.min(photo.width, photo.height) < 240) {
        setError('Choose a clear, tightly cropped photo with both sides at least 240 pixels.');
        return;
      }
      let extractedText: string | undefined;
      if (kind !== 'insurance') {
        try {
          const { recognizeText } = await import('expo-ocr-kit');
          extractedText = (await recognizeText(photo.uri)).text.trim().slice(0, 1200);
          const suggestedName = kind==='licence' ? extractedText.match(/^\s*(?:full name|name)\s*[:.]\s*([^\r\n]+)$/im)?.[1]?.trim() : undefined;
          const suggestedPlate = kind==='registration' ? extractedText.match(/^\s*(?:registration (?:number|no\.?)|plate number)\s*:\s*([A-Z0-9 -]{4,18})$/im)?.[1]?.trim() : undefined;
          setDetails(current=>({
            ...current,
            fullName:current.fullName || suggestedName?.slice(0,80) || '',
            plate:current.plate || suggestedPlate || '',
          }));
        } catch {
          setError('Could not read text from this photo. You can enter the details manually.');
        }
      }
      setPhotos(prev => ({ ...prev, [kind]: { uri: photo.uri, base64: photo.base64, extractedText } }));
    } catch { setError('Could not read that image. Choose another photo.'); }
    finally { setBusy(false); }
  }
  async function send() {
    if (!photos.licence || !photos.registration || !photos.insurance || Object.values(details).some(value => !value.trim())) {
      setError('Complete all six fields and choose all three photos.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      submitted(await request<Check>('drivers/me/verification', {
        ...details, categoryCode:category, licence: photos.licence.base64, registration: photos.registration.base64, insurance: photos.insurance.base64,
      }));
    } catch (e) { setError(e instanceof Error ? e.message : 'Try submitting again.'); }
    finally { setBusy(false); }
  }
  const selectedCategory=categories.find(item=>item.code===category);
  const approved=check.status==='approved';
  const reviewLabel={
    missing:'Dispatch review', pending:'Documents under review', approved:'Dispatch approved',
    rejected:'Update and resubmit your documents', expired:'Renew your documents', suspended:'Contact dispatch',
  }[check.status];
  const milestones=[
    {label:'Application submitted',complete:check.status!=='missing'},
    {label:reviewLabel,complete:approved},
    {label:'Ready to go online',complete:approved},
  ];
  return <View style={styles.card}>
    <View style={{flexDirection:'row',alignItems:'center',gap:12,padding:12,borderRadius:16,backgroundColor:approved?'#E4F3EB':palette['bg-surface-2']}}>
      <View style={{width:44,height:44,borderRadius:14,alignItems:'center',justifyContent:'center',backgroundColor:approved?palette['brand-primary']:palette['brand-accent-soft']}}><Icon name={approved?'shield':'fileCheck'} color={approved?'white':palette['brand-primary']} size={25}/></View>
      <View style={{flex:1,gap:3}}>
    <Text style={styles.heading}>{{
      missing: 'Verify your driver account', rejected: 'Corrections needed', expired: 'Renew your documents',
      suspended: 'Approval suspended', pending: 'Under review', approved: 'Verified',
    }[check.status]}</Text>
    {!editable&&!!selectedCategory&&<Text style={styles.muted}>{selectedCategory.name}</Text>}
    {!!check.plate && <Text style={styles.body}>{check.colour} {check.vehicle} · {check.plate}</Text>}
      </View>
    </View>
    {!!check.reason && <Text style={styles.body}>Reviewer note · {check.reason}</Text>}
    {check.status === 'pending' && <Text style={styles.muted}>Your documents are with dispatch. Offers will appear here once approved.</Text>}
    {check.status === 'suspended' && <Text style={styles.muted}>Contact dispatch to reopen your review.</Text>}
    {showDocuments&&!editable&&<View style={{gap:8}}>
      <Text accessibilityRole="header" style={styles.heading}>Documents</Text>
      {(Object.keys(documents) as Kind[]).map(kind=><View key={kind} style={{flexDirection:'row',alignItems:'center',gap:10,padding:12,borderWidth:1,borderColor:palette.border,borderRadius:14}}>
        <View style={{width:40,height:40,borderRadius:12,backgroundColor:palette['bg-surface-2'],alignItems:'center',justifyContent:'center'}}><Icon name="fileCheck" size={22}/></View>
        <View style={{flex:1}}>
          <Text style={styles.body}>{documents[kind]}</Text>
          <Text style={styles.muted}>{kind==='licence'?check.licenceUntil:kind==='insurance'?check.insuranceUntil:check.plate}</Text>
        </View>
        <View style={{flexDirection:'row',alignItems:'center',gap:4,padding:6,borderRadius:10,backgroundColor:palette['bg-surface-2']}}>
          <Icon name="check" size={14}/><Text style={[styles.muted,{fontSize:11}]}>{approved?'Approved':'Submitted'}</Text>
        </View>
      </View>)}
    </View>}
    {check.status!=='missing'&&<Reveal duration={230}><View style={{gap:8}}>
      {milestones.map(({label,complete},index)=><View key={index} accessible accessibilityLabel={complete?`${label}, complete`:label}
        style={{flexDirection:'row',alignItems:'center',gap:10,padding:10,borderRadius:12,backgroundColor:palette['bg-surface-2']}}>
        <View style={{width:28,height:28,borderRadius:14,alignItems:'center',justifyContent:'center',backgroundColor:complete?palette['brand-accent-soft']:palette['bg-surface-3']}}>
          {complete?<Icon name="check" size={16}/>:<Text style={styles.muted}>{index+1}</Text>}
        </View>
        <Text style={[styles.body,{flex:1}]}>{label}</Text>
      </View>)}
    </View></Reveal>}
    {check.status==='pending'&&<View style={[styles.card,{backgroundColor:palette['bg-surface-2']}]}>
      <Text style={styles.heading}>Partner Safety Academy</Text>
      <Text style={styles.body}>Ask for the rider’s four-digit pickup PIN before you start the trip.</Text>
      {academyDone?<Text accessibilityLiveRegion="polite" style={styles.body}>Module completed</Text>:
        <Button secondary icon="shield" label="I understand" disabled={!academyKey} onPress={()=>void completeAcademy()}/>}
      {academyError&&<Text accessibilityRole="alert" style={styles.error}>Could not save progress on this device. Try again.</Text>}
    </View>}
    {editable && <>
      <View style={{flexDirection:'row',gap:5}} accessible accessibilityLabel={`Step ${step+1} of ${steps.length}`}>
        {steps.map((title,index)=><View key={title} style={{height:5,flex:1,borderRadius:9,backgroundColor:index<=step?palette['brand-accent']:palette['bg-surface-3']}}/>)}
      </View>
      <Reveal key={step} duration={230}>
      <Text accessibilityRole="header" style={styles.heading}>{steps[step]}</Text>
      {step===2&&<Text style={styles.muted}>Check these details against the original documents before continuing.</Text>}
      {step===2&&(Object.keys(labels) as Field[]).map(field => {
        const date = field.endsWith('Until');
        return <View key={field}>
          <Text style={styles.body}>{labels[field]}</Text>
          <TextInput style={styles.input} accessibilityLabel={labels[field]} editable={!busy}
            maxLength={date ? 10 : field === 'plate' ? 18 : 80} autoCapitalize={field === 'plate' ? 'characters' : 'words'}
            placeholder={date ? 'YYYY-MM-DD' : undefined} placeholderTextColor="#61736b" value={details[field]}
            onChangeText={value => setDetails(prev => ({ ...prev, [field]: value }))} />
        </View>;
      })}
      {step===0&&<>
        {categoryError?<Button secondary label="Retry vehicle classes" onPress={()=>setCategoryAttempt(value=>value+1)}/>:categories.length===0?
          <Text style={styles.muted}>Checking available vehicle classes…</Text>:
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>
            {categories.map(item=><Pressable key={item.code} accessibilityRole="radio" accessibilityState={{checked:category===item.code}}
              onPress={()=>setCategory(item.code)} style={{minWidth:132,padding:12,gap:7,borderRadius:12,borderWidth:1,
              borderColor:category===item.code?palette['brand-accent']:palette.border,backgroundColor:palette['bg-surface-2']}}>
              <Icon name={categoryIcons[item.code]??'car'} size={22}/>
              <Text style={styles.body}>{item.name}</Text>
              <Text style={styles.muted}>{item.seats} seats</Text>
            </Pressable>)}
          </ScrollView>}
      </>}
      {step===1&&(Object.keys(documents) as Kind[]).map(kind => <View key={kind}>
        {photos[kind] && <Image resizeMode="contain" source={{ uri: photos[kind].uri }} style={{ height: 110 }} />}
        <Text style={styles.body}>{documents[kind]}</Text>
        {photos[kind]?.extractedText!==undefined&&<Text style={styles.muted}>{photos[kind]?.extractedText?'Text captured. Check the suggested details on the next screen.':'No text found. You can enter the details manually.'}</Text>}
        <Button secondary icon="fileCheck" disabled={busy} label={photos[kind]?'Replace photo':'Choose photo'} onPress={()=>void choose(kind)}/>
        <Button secondary disabled={busy} label="Take photo" onPress={()=>void choose(kind,true)}/>
      </View>)}
      {step===3&&<>
        <Text style={styles.body}>{details.fullName} · {details.vehicle} · {details.plate}</Text>
        {!!selectedCategory&&<Text style={styles.muted}>{selectedCategory.name}</Text>}
        {(Object.keys(documents) as Kind[]).map(kind=><View key={kind} style={{flexDirection:'row',alignItems:'center',gap:8}}><Icon name="check" size={18}/><Text style={styles.body}>{documents[kind]}</Text></View>)}
        <Text style={styles.muted}>Dispatch reviews your application before you can take rides.</Text>
      </>}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {step<3?<Button icon="arrow" label="Continue" disabled={busy||(step===0?!selectedCategory:step===1?Object.keys(photos).length!==3:Object.values(details).some(value=>!value.trim()))}
        onPress={()=>{setError('');setStep(step+1);}}/>:
        <Button icon="check" label={busy?'Please wait…':'Submit for review'} disabled={busy} onPress={()=>void send()}/>}
      {step>0&&<Button secondary label="Back" disabled={busy} onPress={()=>{setError('');setStep(step-1);}}/>}
      </Reveal>
    </>}
  </View>;
}
