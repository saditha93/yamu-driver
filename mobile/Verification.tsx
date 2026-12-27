import {localized as screenText} from './Language';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync } from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import {Icon,Reveal,type IconName} from './Design';
import {palette} from './HeritageAssets';
import {SavedCards,type SavedCard} from './SavedCards';
import { Button, styles } from './Ui';
import { auth, request } from './client';

const labels = {
  fullName: 'uiFullNameOnLicence', plate: 'uiRegistrationNumber', vehicle: 'uiVehicleMakeAndModel',
  colour: 'uiColour', licenceUntil: 'uiLicenceExpiry', insuranceUntil: 'uiInsuranceExpiry',
} as const;
const documents = { licence: 'uiDrivingLicence', registration: 'uiVehicleRegistration', insurance: 'uiInsuranceCertificate' } as const;
type Field = keyof typeof labels;
type Kind = keyof typeof documents;
type Photo = { uri: string; base64: string; extractedText?: string };
type Category = { code: string; name: string; seats: number };
const categoryIcons: Record<string,IconName> = { tuk:'tuk', van:'van', xl:'van' };
const steps = ['uiVehicleClass','uiScanDocuments','kycPhotos','uiDriverDetails','uiReviewApplication'] as const;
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
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);
  const [vehiclePhoto, setVehiclePhoto] = useState<string | null>(null);
  const [cards, setCards] = useState<SavedCard[]>([]);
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
    const controller=new AbortController();
    Promise.all([
      request<{profilePhoto:string|null;vehiclePhoto:string|null}>('drivers/me/photos',undefined,controller.signal).catch(()=>null),
      request<SavedCard[]>('cards',undefined,controller.signal).catch(()=>null),
    ]).then(([ph,cs])=>{
      if(controller.signal.aborted)return;
      if(ph){setProfilePhoto(ph.profilePhoto);setVehiclePhoto(ph.vehiclePhoto);}
      if(cs)setCards(cs);
    });
    return()=>controller.abort();
  },[check.status]);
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
        setError(screenText('uiAllowCameraAccessOrChooseAPhoto'));
        return;
      }
      const pick=camera?launchCameraAsync:launchImageLibraryAsync;
      const result=await pick({mediaTypes:['images'],quality:1});
      if (result.canceled) return;
      const { uri, width, height } = result.assets[0];
      const resize = width > height ? { width: Math.min(width, 1400) } : { height: Math.min(height, 1400) };
      const photo = await manipulateAsync(uri, [{ resize }], { format: SaveFormat.JPEG, compress: 0.72, base64: true });
      if (!photo.base64 || photo.base64.length > 900000 || Math.min(photo.width, photo.height) < 240) {
        setError(screenText('uiChooseAClearTightlyCroppedPhotoWith'));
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
          setError(screenText('uiCouldNotReadTextFromThisPhoto'));
        }
      }
      setPhotos(prev => ({ ...prev, [kind]: { uri: photo.uri, base64: photo.base64, extractedText } }));
    } catch { setError(screenText('uiCouldNotReadThatImageChooseAnother')); }
    finally { setBusy(false); }
  }
  async function uploadIdentityPhoto(kind: 'profile' | 'vehicle', camera = false) {
    setBusy(true);
    setError('');
    try {
      if (camera && !(await requestCameraPermissionsAsync()).granted) {
        setError(screenText('uiAllowCameraAccessOrChooseAPhoto'));
        return;
      }
      const pick = camera ? launchCameraAsync : launchImageLibraryAsync;
      const result = await pick({ mediaTypes: ['images'], allowsEditing: true, aspect: kind === 'profile' ? [1, 1] : [16, 10], quality: 0.9 });
      if (result.canceled) return;
      const { uri, width, height } = result.assets[0];
      const maxDim = kind === 'profile' ? 520 : 960;
      const resize = width > height ? { width: Math.min(width, maxDim) } : { height: Math.min(height, maxDim) };
      const photo = await manipulateAsync(uri, [{ resize }], { format: SaveFormat.JPEG, compress: 0.78, base64: true });
      if (!photo.base64 || photo.base64.length > 1100000) {
        setError(screenText('uiChooseAClearSmallerPhoto'));
        return;
      }
      const saved = await request<{ profilePhoto: string | null; vehiclePhoto: string | null }>(
        'drivers/me/photos',
        kind === 'profile' ? { profilePhoto: photo.base64 } : { vehiclePhoto: photo.base64 },
      );
      setProfilePhoto(saved.profilePhoto);
      setVehiclePhoto(saved.vehiclePhoto);
    } catch (e) {
      setError(e instanceof Error ? e.message : screenText('uiCouldNotUploadPhotoTryAgain'));
    } finally { setBusy(false); }
  }
  async function send() {
    if (!photos.licence || !photos.registration || !photos.insurance || Object.values(details).some(value => !value.trim())) {
      setError(screenText('uiCompleteAllSixFieldsAndChooseAll'));
      return;
    }
    if (!profilePhoto || !vehiclePhoto || cards.length === 0) {
      setError(screenText('uiDriverPortraitPhotoVehiclePhotoAndA'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      submitted(await request<Check>('drivers/me/verification', {
        ...details, categoryCode:category, licence: photos.licence.base64, registration: photos.registration.base64, insurance: photos.insurance.base64,
      }));
    } catch (e) { setError(e instanceof Error ? e.message : screenText('uiTrySubmittingAgain')); }
    finally { setBusy(false); }
  }
  const selectedCategory=categories.find(item=>item.code===category);
  const approved=check.status==='approved';
  const reviewLabel={
    missing:screenText('uiDispatchReview'), pending:screenText('uiDocumentsUnderReview'), approved:screenText('uiDispatchApproved'),
    rejected:screenText('uiUpdateAndResubmitYourDocuments'), expired:screenText('uiRenewYourDocuments'), suspended:screenText('uiContactDispatch'),
  }[check.status];
  const milestones=[
    {label:screenText('uiApplicationSubmitted'),complete:check.status!=='missing'},
    {label:reviewLabel,complete:approved},
    {label:screenText('uiReadyToGoOnline'),complete:approved},
  ];
  return <View style={styles.card}>
    <View style={{flexDirection:'row',alignItems:'center',gap:12,padding:12,borderRadius:16,backgroundColor:approved?'#E4F3EB':palette['bg-surface-2']}}>
      <View style={{width:44,height:44,borderRadius:14,alignItems:'center',justifyContent:'center',backgroundColor:approved?palette['brand-primary']:palette['brand-accent-soft']}}><Icon name={approved?'shield':'fileCheck'} color={approved?'white':palette['brand-primary']} size={25}/></View>
      <View style={{flex:1,gap:3}}>
    <Text style={styles.heading}>{{
      missing: screenText('uiVerifyYourDriverAccount'), rejected: screenText('uiCorrectionsNeeded'), expired: screenText('uiRenewYourDocuments'),
      suspended: screenText('uiApprovalSuspended'), pending: screenText('uiUnderReview'), approved: screenText('uiVerified'),
    }[check.status]}</Text>
    {!editable&&!!selectedCategory&&<Text style={styles.muted}>{selectedCategory.name}</Text>}
    {!!check.plate && <Text style={styles.body}>{check.colour} {check.vehicle} · {check.plate}</Text>}
      </View>
    </View>
    {!!check.reason && <Text style={styles.body}>Reviewer note · {check.reason}</Text>}
    {check.status === 'pending' && <Text style={styles.muted}>{screenText('uiYourDocumentsAreWithDispatchOffersWill')}</Text>}
    {check.status === 'suspended' && <Text style={styles.muted}>{screenText('uiContactDispatchToReopenYourReview')}</Text>}
    {showDocuments&&!editable&&<View style={{gap:8}}>
      <Text accessibilityRole="header" style={styles.heading}>{screenText('uiDocuments')}</Text>
      {(Object.keys(documents) as Kind[]).map(kind=><View key={kind} style={{flexDirection:'row',alignItems:'center',gap:10,padding:12,borderWidth:1,borderColor:palette.border,borderRadius:14}}>
        <View style={{width:40,height:40,borderRadius:12,backgroundColor:palette['bg-surface-2'],alignItems:'center',justifyContent:'center'}}><Icon name="fileCheck" size={22}/></View>
        <View style={{flex:1}}>
          <Text style={styles.body}>{screenText(documents[kind])}</Text>
          <Text style={styles.muted}>{kind==='licence'?check.licenceUntil:kind==='insurance'?check.insuranceUntil:check.plate}</Text>
        </View>
        <View style={{flexDirection:'row',alignItems:'center',gap:4,padding:6,borderRadius:10,backgroundColor:palette['bg-surface-2']}}>
          <Icon name="check" size={14}/><Text style={[styles.muted,{fontSize:11}]}>{approved?screenText('uiApproved'):screenText('uiSubmitted')}</Text>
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
      <Text style={styles.heading}>{screenText('uiPartnerSafetyAcademy')}</Text>
      <Text style={styles.body}>{screenText('uiAskForTheRiderSFourDigit')}</Text>
      {academyDone?<Text accessibilityLiveRegion="polite" style={styles.body}>{screenText('uiModuleCompleted')}</Text>:
        <Button secondary icon="shield" label={screenText('uiIUnderstand')} disabled={!academyKey} onPress={()=>void completeAcademy()}/>}
      {academyError&&<Text accessibilityRole="alert" style={styles.error}>{screenText('uiCouldNotSaveProgressOnThisDevice')}</Text>}
    </View>}
    {editable && <>
      <View style={{flexDirection:'row',gap:5}} accessible accessibilityLabel={`Step ${step+1} of ${steps.length}`}>
        {steps.map((title,index)=><View key={title} style={{height:5,flex:1,borderRadius:9,backgroundColor:index<=step?palette['brand-accent']:palette['bg-surface-3']}}/>)}
      </View>
      <Reveal key={step} duration={230}>
      <Text accessibilityRole="header" style={styles.heading}>{screenText(steps[step])}</Text>
      {step===3&&<Text style={styles.muted}>{screenText('uiCheckTheseDetailsAgainstTheOriginalDocuments')}</Text>}
      {step===3&&(Object.keys(labels) as Field[]).map(field => {
        const date = field.endsWith('Until');
        return <View key={field}>
          <Text style={styles.body}>{screenText(labels[field])}</Text>
          <TextInput style={styles.input} accessibilityLabel={screenText(labels[field])} editable={!busy}
            maxLength={date ? 10 : field === 'plate' ? 18 : 80} autoCapitalize={field === 'plate' ? 'characters' : 'words'}
            placeholder={date ? 'YYYY-MM-DD' : undefined} placeholderTextColor="#61736b" value={details[field]}
            onChangeText={value => setDetails(prev => ({ ...prev, [field]: value }))} />
        </View>;
      })}
      {step===2&&<View style={{gap:12}}>
        <Text style={styles.muted}>{screenText('uiDriverPhotoVehiclePhotoPlateVisibleAnd')}</Text>
        <View style={{padding:14,borderRadius:20,backgroundColor:palette['bg-surface-2'],borderWidth:1,borderColor:profilePhoto?'#6EE7B7':'#FCA5A5',gap:10}}>
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
            <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>{screenText('ui1DriverPortraitPhoto')}</Text>
            <View style={{paddingHorizontal:9,paddingVertical:3,borderRadius:99,backgroundColor:profilePhoto?'#D1FAE5':'#FEE2E2'}}>
              <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:profilePhoto?'#065F46':'#991B1B'}}>{profilePhoto?screenText('uiAdded'):screenText('uiRequired')}</Text>
            </View>
          </View>
          {profilePhoto&&<Image source={{uri:'data:image/jpeg;base64,'+profilePhoto}} style={{width:86,height:86,borderRadius:43,alignSelf:'center',borderWidth:2.5,borderColor:palette['brand-accent']}}/>}
          <View style={{flexDirection:'row',gap:8}}>
            <View style={{flex:1}}><Button secondary disabled={busy} label={profilePhoto?screenText('uiReplace'):screenText('uiGallery')} onPress={()=>void uploadIdentityPhoto('profile',false)}/></View>
            <View style={{flex:1}}><Button secondary disabled={busy} label={screenText('uiCamera')} onPress={()=>void uploadIdentityPhoto('profile',true)}/></View>
          </View>
        </View>
        <View style={{padding:14,borderRadius:20,backgroundColor:palette['bg-surface-2'],borderWidth:1,borderColor:vehiclePhoto?'#6EE7B7':'#FCA5A5',gap:10}}>
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
            <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>{screenText('ui2VehiclePhotoPlateVisible')}</Text>
            <View style={{paddingHorizontal:9,paddingVertical:3,borderRadius:99,backgroundColor:vehiclePhoto?'#D1FAE5':'#FEE2E2'}}>
              <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:vehiclePhoto?'#065F46':'#991B1B'}}>{vehiclePhoto?screenText('uiAdded'):screenText('uiRequired')}</Text>
            </View>
          </View>
          {vehiclePhoto&&<Image source={{uri:'data:image/jpeg;base64,'+vehiclePhoto}} style={{width:'100%',height:140,borderRadius:16}} resizeMode="cover"/>}
          <View style={{flexDirection:'row',gap:8}}>
            <View style={{flex:1}}><Button secondary disabled={busy} label={vehiclePhoto?screenText('uiReplace'):screenText('uiGallery')} onPress={()=>void uploadIdentityPhoto('vehicle',false)}/></View>
            <View style={{flex:1}}><Button secondary disabled={busy} label={screenText('uiCamera')} onPress={()=>void uploadIdentityPhoto('vehicle',true)}/></View>
          </View>
        </View>
        <View style={{padding:14,borderRadius:20,backgroundColor:palette['bg-surface-2'],borderWidth:1,borderColor:cards.length?'#6EE7B7':'#FCA5A5',gap:10}}>
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
            <Text style={[styles.body,{fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>{screenText('ui3CommissionPayoutCard')}</Text>
            <View style={{paddingHorizontal:9,paddingVertical:3,borderRadius:99,backgroundColor:cards.length?'#D1FAE5':'#FEE2E2'}}>
              <Text style={{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',color:cards.length?'#065F46':'#991B1B'}}>{cards.length?screenText('uiSaved'):screenText('uiRequired')}</Text>
            </View>
          </View>
          <SavedCards cards={cards} onChange={setCards} mode="driver"/>
        </View>
      </View>}
      {step===0&&<>
        {categoryError?<Button secondary label={screenText('uiRetryVehicleClasses')} onPress={()=>setCategoryAttempt(value=>value+1)}/>:categories.length===0?
          <Text style={styles.muted}>{screenText('uiCheckingAvailableVehicleClasses')}</Text>:
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>
            {categories.map(item=><Pressable key={item.code} accessibilityRole="radio" accessibilityState={{checked:category===item.code}}
              onPress={()=>setCategory(item.code)} style={{minWidth:132,padding:13,gap:7,borderRadius:18,borderWidth:1.5,
              borderColor:category===item.code?palette['brand-accent']:palette.border,backgroundColor:category===item.code?'#FFFBEB':palette['bg-surface-2']}}>
              <Icon name={categoryIcons[item.code]??'car'} size={22}/>
              <Text style={styles.body}>{item.name}</Text>
              <Text style={styles.muted}>{item.seats} seats</Text>
            </Pressable>)}
          </ScrollView>}
      </>}
      {step===1&&(Object.keys(documents) as Kind[]).map(kind => <View key={kind}>
        {photos[kind] && <Image resizeMode="contain" source={{ uri: photos[kind].uri }} style={{ height: 110, borderRadius: 12 }} />}
        <Text style={styles.body}>{screenText(documents[kind])}</Text>
        {photos[kind]?.extractedText!==undefined&&<Text style={styles.muted}>{photos[kind]?.extractedText?screenText('uiTextCapturedCheckTheSuggestedDetailsOn'):screenText('uiNoTextFoundYouCanEnterThe')}</Text>}
        <Button secondary icon="fileCheck" disabled={busy} label={photos[kind]?screenText('uiReplacePhoto'):screenText('uiChoosePhoto')} onPress={()=>void choose(kind)}/>
        <Button secondary disabled={busy} label={screenText('uiTakePhoto')} onPress={()=>void choose(kind,true)}/>
      </View>)}
      {step===4&&<>
        <Text style={styles.body}>{details.fullName} · {details.vehicle} · {details.plate}</Text>
        {!!selectedCategory&&<Text style={styles.muted}>{selectedCategory.name}</Text>}
        {(Object.keys(documents) as Kind[]).map(kind=><View key={kind} style={{flexDirection:'row',alignItems:'center',gap:8}}><Icon name="check" size={18}/><Text style={styles.body}>{screenText(documents[kind])}</Text></View>)}
        <View style={{flexDirection:'row',alignItems:'center',gap:8}}><Icon name="check" size={18}/><Text style={styles.body}>{screenText('uiDriverPortraitPhoto')}</Text></View>
        <View style={{flexDirection:'row',alignItems:'center',gap:8}}><Icon name="check" size={18}/><Text style={styles.body}>{screenText('uiVehiclePhoto')}</Text></View>
        <View style={{flexDirection:'row',alignItems:'center',gap:8}}><Icon name="check" size={18}/><Text style={styles.body}>{screenText('kycCard')} ({cards[0]?.brand??'Card'} ••{cards[0]?.last4??'----'})</Text></View>
        <Text style={styles.muted}>{screenText('uiDispatchReviewsYourApplicationBeforeYouCan')}</Text>
      </>}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {step<4?<Button icon="arrow" label={screenText('uiContinue')} disabled={busy||(step===0?!selectedCategory:step===1?Object.keys(photos).length!==3:step===2?(!profilePhoto||!vehiclePhoto||cards.length===0):Object.values(details).some(value=>!value.trim()))}
        onPress={()=>{setError('');setStep(step+1);}}/>:
        <Button icon="check" label={busy?screenText('uiPleaseWait'):screenText('uiSubmitForReview')} disabled={busy} onPress={()=>void send()}/>}
      {step>0&&<Button secondary label={screenText('uiBack')} disabled={busy} onPress={()=>{setError('');setStep(step-1);}}/>}
      </Reveal>
    </>}
  </View>;
}
