import {localized as screenText} from './Language';
import {useEffect,useState} from 'react';
import {Image,Text,TextInput,View} from 'react-native';
import {launchCameraAsync,launchImageLibraryAsync,requestCameraPermissionsAsync} from 'expo-image-picker';
import {manipulateAsync,SaveFormat} from 'expo-image-manipulator';
import {palette} from './HeritageAssets';
import {EmailChange} from './EmailChange';
import {SavedCards,type SavedCard} from './SavedCards';
import {auth,request} from './client';
import {useLanguage} from './Language';
import {Button,styles} from './Ui';

export function MobileProfile(){
  const {t}=useLanguage();
  const [name,setName]=useState('');
  const [savedName,setSavedName]=useState('');
  const [email,setEmail]=useState('');
  const [phone,setPhone]=useState('');
  const [profilePhoto,setProfilePhoto]=useState<string|null>(null);
  const [vehiclePhoto,setVehiclePhoto]=useState<string|null>(null);
  const [cards,setCards]=useState<SavedCard[]>([]);
  const [photoBusy,setPhotoBusy]=useState<'profile'|'vehicle'|null>(null);
  const [photoMessage,setPhotoMessage]=useState('');
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const [saved,setSaved]=useState(false);
  const [editingName,setEditingName]=useState(false);
  const [editingEmail,setEditingEmail]=useState(false);
  const [attempt,setAttempt]=useState(0);

  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setFailed(false);
    Promise.all([
      request<{name:string}>('account/profile',undefined,controller.signal),
      auth?.auth.getUser(),
      request<{profilePhoto:string|null;vehiclePhoto:string|null}>('drivers/me/photos',undefined,controller.signal).catch(()=>null),
      request<SavedCard[]>('cards',undefined,controller.signal).catch(()=>null),
    ])
      .then(([profile,identity,photos,savedCards])=>{
        if(controller.signal.aborted)return;
        if(identity?.error||!identity?.data.user)throw Error();
        setName(profile.name);setSavedName(profile.name);
        setEmail(identity.data.user.email??'');
        setPhone(identity.data.user.phone??'');
        if(photos){setProfilePhoto(photos.profilePhoto);setVehiclePhoto(photos.vehiclePhoto);}
        if(savedCards)setCards(savedCards);
      })
      .catch(()=>{if(!controller.signal.aborted)setFailed(true);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[attempt]);

  async function uploadPhoto(kind:'profile'|'vehicle',camera=false){
    if(photoBusy||busy)return;
    setPhotoBusy(kind);setPhotoMessage('');
    try{
      if(camera&&!(await requestCameraPermissionsAsync()).granted){
        setPhotoMessage(screenText('uiAllowCameraAccessOrChooseFromGallery'));
        return;
      }
      const pick=camera?launchCameraAsync:launchImageLibraryAsync;
      const result=await pick({mediaTypes:['images'],allowsEditing:true,aspect:kind==='profile'?[1,1]:[16,10],quality:0.9});
      if(result.canceled)return;
      const asset=result.assets[0];
      const maxDim=kind==='profile'?520:960;
      const resize=asset.width>asset.height?{width:Math.min(asset.width,maxDim)}:{height:Math.min(asset.height,maxDim)};
      const processed=await manipulateAsync(asset.uri,[{resize}],{format:SaveFormat.JPEG,compress:0.78,base64:true});
      if(!processed.base64||processed.base64.length>1100000){
        setPhotoMessage(screenText('uiChooseASmallerClearPhoto'));
        return;
      }
      const savedPhotos=await request<{profilePhoto:string|null;vehiclePhoto:string|null}>('drivers/me/photos',
        kind==='profile'?{profilePhoto:processed.base64}:{vehiclePhoto:processed.base64});
      setProfilePhoto(savedPhotos.profilePhoto);
      setVehiclePhoto(savedPhotos.vehiclePhoto);
      setPhotoMessage(kind==='profile'?screenText('uiProfilePhotoUpdated'):'Vehicle photo updated.');
    }catch(e){
      setPhotoMessage(e instanceof Error?e.message:screenText('uiCouldNotUploadPhotoTryAgain'));
    }finally{setPhotoBusy(null);}
  }

  async function save(){
    if(busy||name.trim().length<2)return;
    setBusy(true);setFailed(false);setSaved(false);
    try{
      const profile=await request<{name:string}>('account/profile',{name:name.trim()});
      setName(profile.name);setSavedName(profile.name);setSaved(true);setEditingName(false);
    }catch{setFailed(true);}
    finally{setBusy(false);}
  }

  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.heading}>{t('profileDetails')}</Text>
    {loading?<Text style={styles.muted}>{t('profileLoading')}</Text>:<>
      <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
        {profilePhoto
          ? <Image source={{uri:'data:image/jpeg;base64,'+profilePhoto}} style={{width:58,height:58,borderRadius:29,borderWidth:2,borderColor:palette['brand-accent']}} accessibilityLabel={screenText('uiDriverProfilePhoto')}/>
          : <View style={{width:58,height:58,borderRadius:29,backgroundColor:palette['brand-primary'],alignItems:'center',justifyContent:'center'}}>
              <Text style={{fontFamily:'Fraunces_700Bold',fontSize:19,color:'white'}}>{savedName.trim().split(/\s+/).slice(0,2).map(word=>word[0]??'').join('').toUpperCase()}</Text>
            </View>}
        <View style={{flex:1,minWidth:0}}>
          <Text style={styles.heading}>{savedName}</Text>
          {!!phone&&<Text style={styles.muted}>{phone.startsWith('+')?phone:'+'+phone}</Text>}
          {!!email&&<Text style={styles.muted}>{email}</Text>}
        </View>
      </View>
      <View style={{gap:8,padding:12,borderRadius:16,backgroundColor:palette['bg-surface-2'],borderWidth:1,borderColor:palette.border}}>
        <Text style={[styles.body,{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>{screenText('uiProfileVehiclePhotos')}</Text>
        <Text style={[styles.muted,{fontSize:12}]}>{screenText('uiShownToRidersWhenYouAcceptA')}</Text>
        <View style={{flexDirection:'row',gap:8}}>
          <View style={{flex:1}}><Button secondary icon="user" label={photoBusy==='profile'?'Uploading…':'Profile photo'} disabled={!!photoBusy||busy} onPress={()=>void uploadPhoto('profile',false)}/></View>
          <View style={{flex:1}}><Button secondary icon="car" label={photoBusy==='vehicle'?'Uploading…':'Vehicle photo'} disabled={!!photoBusy||busy} onPress={()=>void uploadPhoto('vehicle',false)}/></View>
        </View>
        <View style={{flexDirection:'row',gap:8}}>
          <View style={{flex:1}}><Button secondary label={screenText('uiTakeSelfie')} disabled={!!photoBusy||busy} onPress={()=>void uploadPhoto('profile',true)}/></View>
          <View style={{flex:1}}><Button secondary label={screenText('uiPhotoVehicle')} disabled={!!photoBusy||busy} onPress={()=>void uploadPhoto('vehicle',true)}/></View>
        </View>
        {vehiclePhoto&&<Image source={{uri:'data:image/jpeg;base64,'+vehiclePhoto}} style={{width:'100%',height:160,borderRadius:14,backgroundColor:palette['bg-surface-3']}} resizeMode="cover" accessibilityLabel={screenText('uiDriverVehiclePhoto')}/>}
        {!!photoMessage&&<Text accessibilityLiveRegion="polite" style={[styles.muted,{fontSize:12,color:palette['brand-primary']}]}>{photoMessage}</Text>}
      </View>
      <View style={{gap:8,padding:12,borderRadius:16,backgroundColor:palette['bg-surface-2'],borderWidth:1,borderColor:palette.border}}>
        <Text style={[styles.body,{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:palette['brand-primary']}]}>{screenText('uiCommissionPayoutCard')}</Text>
        <Text style={[styles.muted,{fontSize:12}]}>{screenText('copyRegisterCard')}</Text>
        <SavedCards cards={cards} onChange={setCards} mode="driver"/>
      </View>
      <Button secondary icon="user" label={t(editingName?'back':'editName')} disabled={busy} onPress={()=>{setName(savedName);setEditingName(v=>!v);}}/>
      {editingName&&<>
      <Text style={styles.body}>{t('registrationName')}</Text>
      <TextInput accessibilityLabel={t('registrationName')} style={styles.input} autoComplete="name" value={name}
        editable={!busy} maxLength={100} onChangeText={value=>{setName(value);setSaved(false);}}/>
      <Button icon="check" label={t('saveProfile')} disabled={busy||!savedName||name.trim()===savedName||name.trim().length<2} onPress={()=>void save()}/>
      </>}
      <Button secondary icon="lock" label={t(editingEmail?'back':'changeEmail')} disabled={busy} onPress={()=>setEditingEmail(v=>!v)}/>
      {editingEmail&&<EmailChange current={email} done={()=>{setEditingEmail(false);setAttempt(v=>v+1);}}/>}
    </>}
    {saved&&<Text accessibilityLiveRegion="polite" style={styles.body}>{t('profileSaved')}</Text>}
    {failed&&<><Text accessibilityRole="alert" style={styles.error}>{t('profileError')}</Text>
      <Button secondary label={t('profileReload')} disabled={busy} onPress={()=>setAttempt(value=>value+1)}/></>}
  </View>;
}
