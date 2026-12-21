import { useState } from 'react';
import { Image, Text, TextInput, View } from 'react-native';
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync } from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import {Icon,Reveal} from './Design';
import {palette} from './HeritageAssets';
import { Button, styles } from './Shell';
import { request } from './client';

const labels = {
  fullName: 'Full name on licence', plate: 'Registration number', vehicle: 'Vehicle make and model',
  colour: 'Colour', licenceUntil: 'Licence expiry', insuranceUntil: 'Insurance expiry',
};
const documents = { licence: 'Driving licence', registration: 'Vehicle registration', insurance: 'Insurance certificate' };
type Field = keyof typeof labels;
type Kind = keyof typeof documents;
type Photo = { uri: string; base64: string };
export type Check = Partial<Record<Field, string>> & {
  status: 'missing' | 'pending' | 'rejected' | 'approved' | 'expired' | 'suspended';
  revision?: string; reason?: string;categoryCode?:string;
};

export function Verification({ check, submitted }: { check: Check; submitted: (next: Check) => void }) {
  const [step,setStep]=useState(0);
  const steps=['Driver details','Documents','Review application'];
  const [details, setDetails] = useState(() => Object.fromEntries(Object.keys(labels).map(k => [k, check[k as Field] ?? ''])));
  const [photos, setPhotos] = useState<Partial<Record<Kind, Photo>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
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
      setPhotos(prev => ({ ...prev, [kind]: { uri: photo.uri, base64: photo.base64 } }));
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
        ...details, licence: photos.licence.base64, registration: photos.registration.base64, insurance: photos.insurance.base64,
      }));
    } catch (e) { setError(e instanceof Error ? e.message : 'Try submitting again.'); }
    finally { setBusy(false); }
  }
  const editable = ['missing', 'rejected', 'expired'].includes(check.status);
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
    <Text style={styles.heading}>{{
      missing: 'Verify your driver account', rejected: 'Corrections needed', expired: 'Renew your documents',
      suspended: 'Approval suspended', pending: 'Under review', approved: 'Verified',
    }[check.status]}</Text>
    {!!check.categoryCode&&<Text style={styles.muted}>Vehicle category · {check.categoryCode}</Text>}
    {!!check.plate && <Text style={styles.body}>{check.colour} {check.vehicle} · {check.plate}</Text>}
    {!!check.reason && <Text style={styles.body}>Reviewer note · {check.reason}</Text>}
    {check.status === 'pending' && <Text style={styles.muted}>Your documents are with dispatch. Offers will appear here once approved.</Text>}
    {check.status === 'suspended' && <Text style={styles.muted}>Contact dispatch to reopen your review.</Text>}
    {check.status!=='missing'&&<Reveal duration={230}><View style={{gap:8}}>
      {milestones.map(({label,complete},index)=><View key={index} accessible accessibilityLabel={complete?`${label}, complete`:label}
        style={{flexDirection:'row',alignItems:'center',gap:10,padding:10,borderRadius:12,backgroundColor:palette['bg-surface-2']}}>
        <View style={{width:28,height:28,borderRadius:14,alignItems:'center',justifyContent:'center',backgroundColor:complete?palette['brand-accent-soft']:palette['bg-surface-3']}}>
          {complete?<Icon name="check" size={16}/>:<Text style={styles.muted}>{index+1}</Text>}
        </View>
        <Text style={[styles.body,{flex:1}]}>{label}</Text>
      </View>)}
    </View></Reveal>}
    {editable && <>
      <View style={{flexDirection:'row',gap:5}} accessible accessibilityLabel={`Step ${step+1} of ${steps.length}`}>
        {steps.map((title,index)=><View key={title} style={{height:5,flex:1,borderRadius:9,backgroundColor:index<=step?palette['brand-accent']:palette['bg-surface-3']}}/>)}
      </View>
      <Reveal key={step} duration={230}>
      <Text accessibilityRole="header" style={styles.heading}>{steps[step]}</Text>
      {step===0&&<Text style={styles.muted}>Use the details on your licence and vehicle documents.</Text>}
      {step===0&&(Object.keys(labels) as Field[]).map(field => {
        const date = field.endsWith('Until');
        return <View key={field}>
          <Text style={styles.body}>{labels[field]}</Text>
          <TextInput style={styles.input} accessibilityLabel={labels[field]} editable={!busy}
            maxLength={date ? 10 : field === 'plate' ? 18 : 80} autoCapitalize={field === 'plate' ? 'characters' : 'words'}
            placeholder={date ? 'YYYY-MM-DD' : undefined} placeholderTextColor="#61736b" value={details[field]}
            onChangeText={value => setDetails(prev => ({ ...prev, [field]: value }))} />
        </View>;
      })}
      {step===1&&(Object.keys(documents) as Kind[]).map(kind => <View key={kind}>
        {photos[kind] && <Image resizeMode="contain" source={{ uri: photos[kind].uri }} style={{ height: 110 }} />}
        <Text style={styles.body}>{documents[kind]}</Text>
        <Button secondary icon="fileCheck" disabled={busy} label={photos[kind]?'Replace photo':'Choose photo'} onPress={()=>void choose(kind)}/>
        <Button secondary disabled={busy} label="Take photo" onPress={()=>void choose(kind,true)}/>
      </View>)}
      {step===2&&<>
        <Text style={styles.body}>{details.fullName} · {details.vehicle} · {details.plate}</Text>
        {(Object.keys(documents) as Kind[]).map(kind=><View key={kind} style={{flexDirection:'row',alignItems:'center',gap:8}}><Icon name="check" size={18}/><Text style={styles.body}>{documents[kind]}</Text></View>)}
        <Text style={styles.muted}>Dispatch reviews your application before you can take rides.</Text>
      </>}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {step<2?<Button icon="arrow" label="Continue" disabled={busy||(step===0?Object.values(details).some(value=>!value.trim()):Object.keys(photos).length!==3)}
        onPress={()=>{setError('');setStep(step+1);}}/>:
        <Button icon="check" label={busy?'Please wait…':'Submit for review'} disabled={busy} onPress={()=>void send()}/>}
      {step>0&&<Button secondary label="Back" disabled={busy} onPress={()=>{setError('');setStep(step-1);}}/>}
      </Reveal>
    </>}
  </View>;
}
