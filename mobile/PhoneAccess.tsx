import {localized as screenText} from './Language';
import {sendEmailCode} from './emailAccess';
import {useEffect,useRef,useState} from 'react';
import {AppState,Pressable,Text,TextInput,View} from 'react-native';
import {SvgXml} from 'react-native-svg';
import {auth} from './client';
import {BrandEmblem,Icon,Reveal} from './Design';
import {useLanguage,type Message} from './Language';
import {Button,styles,theme} from './Ui';

let ClipboardMod: { getStringAsync?: () => Promise<string>; setStringAsync?: (text: string) => Promise<boolean> } | null = null;
try { ClipboardMod = require('expo-clipboard'); } catch { ClipboardMod = null; }

const BACK_ARROW_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="#0B3F36" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/></svg>';
const NEXT_ARROW_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>';
const HELP_USER_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="#0B3F36" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M7 20c0-2.5 2.2-4 5-4s5 1.5 5 4"/></svg>';
const SMS_CHAT_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="#0E9F6E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8M8 13h5"/></svg>';
const SL_FLAG_SVG = `<svg viewBox="0 0 36 24" xmlns="http://www.w3.org/2000/svg">
  <rect width="36" height="24" rx="3" fill="#FFB82E"/>
  <rect x="2" y="2" width="5" height="20" fill="#00534E"/>
  <rect x="7" y="2" width="5" height="20" fill="#EB7400"/>
  <rect x="14" y="2" width="20" height="20" fill="#8D153A"/>
  <circle cx="24" cy="12" r="4.5" fill="#FFB82E"/>
</svg>`;

function extractOtp(raw: string, len: number): string {
  const spaced = raw.match(/\b(\d{3})[\s-](\d{3})\b/);
  if (spaced) return (spaced[1] + spaced[2]).slice(0, len);
  const exact = raw.match(new RegExp(`\\b(\\d{${len}})\\b`));
  if (exact) return exact[1];
  const digits = raw.replace(/\D/g, '');
  return digits.length === len ? digits : '';
}

function formatCountdown(secs: number): string {
  const mm = String(Math.floor(secs / 60)).padStart(2, '0');
  const ss = String(secs % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function PhoneAccess({
  register,
  busy,
  error,
  verify,
  changeNumber=false,
  recover=false,
  emailRegistration=false,
  role='driver',
  onUsePassword,
  onUsePasskey,
  onSwitchToRegister,
  onSwitchToSignIn,
  onBack,
  onOpenHelp,
  onOpenLanguage,
}:{
  register:boolean;
  busy:boolean;
  error:string;
  verify?:(phone:string,code:string,name?:string)=>Promise<void>;
  changeNumber?:boolean;
  recover?:boolean;
  emailRegistration?:boolean;
  role?:'rider'|'driver';
  onUsePassword?:()=>void;
  onUsePasskey?:()=>void;
  onSwitchToRegister?:()=>void;
  onSwitchToSignIn?:()=>void;
  onBack?:()=>void;
  onOpenHelp?:()=>void;
  onOpenLanguage?:()=>void;
}){
  const {t,language}=useLanguage();
  const [smsAvailable,setSmsAvailable]=useState(false);
  const [useSms,setUseSms]=useState(false);
  const [smsError,setSmsError]=useState('');
  const [email,setEmail]=useState('');
  const [number,setNumber]=useState('');
  const [phone,setPhone]=useState('');
  const [name,setName]=useState('');
  const [code,setCode]=useState('');
  const [showProfile,setShowProfile]=useState(false);
  const [channel,setChannel]=useState<'sms'|'whatsapp'>('sms');
  const [updated,setUpdated]=useState(false);
  const [changeError,setChangeError]=useState(false);
  const [sendErrorKey,setSendErrorKey]=useState<Message>();
  const [sending,setSending]=useState(false);
  const [until,setUntil]=useState(0);
  const [seconds,setSeconds]=useState(0);
  const [clipNotice,setClipNotice]=useState('');
  const lastAutoPasted=useRef('');
  const pending=useRef(false);
  const codeInputRef=useRef<TextInput>(null);
  const local=number.replace(/^0/,'');
  const emailFlow=(recover||emailRegistration)&&!useSms;
  const valid=(!emailFlow?/^7[0-9]{8}$/.test(local):/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))&&(!emailRegistration||name.trim().length>=2);
  const disabled=busy||sending;
  const codeLength=6;
  const apiBase=(process.env.EXPO_PUBLIC_API_URL??'').replace(/\/$/,'');
  useEffect(()=>{
    if(changeNumber||!apiBase)return;
    let live=true;
    fetch(`${apiBase}/v1/auth/sms/config`).then(r=>r.ok?r.json():null).then((d:{enabled?:boolean}|null)=>{
      if(live&&d?.enabled)setSmsAvailable(true);
    }).catch(()=>{});
    return()=>{live=false;};
  },[changeNumber,apiBase]);
  useEffect(()=>{
    if(!until)return;
    function update(){setSeconds(Math.max(0,Math.ceil((until-Date.now())/1000)));}
    update();
    const timer=setInterval(update,1000);
    return()=>clearInterval(timer);
  },[until]);

  useEffect(()=>{
    if(!phone||showProfile||updated)return;
    const timer=setTimeout(()=>codeInputRef.current?.focus(),160);
    return()=>clearTimeout(timer);
  },[phone,showProfile,updated]);

  function handleCodeChange(raw:string){
    const extracted=extractOtp(raw,codeLength);
    const digits=extracted||raw.replace(/\D/g,'').slice(0,codeLength);
    setCode(digits);
    if(clipNotice)setClipNotice('');
  }

  async function pasteFromClipboard(manual:boolean){
    if(!ClipboardMod?.getStringAsync)return;
    try{
      const text=await ClipboardMod.getStringAsync();
      const otp=extractOtp(text||'',codeLength);
      if(otp&&otp.length===codeLength){
        if(!manual&&otp===lastAutoPasted.current)return;
        lastAutoPasted.current=otp;
        setCode(otp);
        setClipNotice(manual?screenText('uiCodePasted'):screenText('uiCodeAutoPastedFromClipboard'));
      }else if(manual){
        setClipNotice('No 6-digit code found in clipboard');
      }
    }catch{
      if(manual)setClipNotice(screenText('uiClipboardUnavailable'));
    }
  }

  useEffect(()=>{
    if(!phone||showProfile||updated)return;
    const sub=AppState.addEventListener('change',state=>{
      if(state==='active')void pasteFromClipboard(false);
    });
    return()=>sub.remove();
  },[phone,showProfile,updated]);

  async function send(){
    if(!auth||pending.current||busy||seconds>0||!valid)return;
    pending.current=true;setSending(true);setSendErrorKey(undefined);setSmsError('');
    try{
      const destination=emailFlow?email.trim().toLowerCase():'+94'+local;
      if(useSms&&apiBase){
        const res=await fetch(`${apiBase}/v1/auth/sms/send`,{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({phone:destination,role,...(name.trim().length>=2?{name:name.trim()}:{})}),
        });
        const body=await res.json().catch(()=>({})) as {message?:string};
        if(!res.ok){setSmsError(language==='en'&&body.message||screenText('uiCouldNotSendSmsCode'));return;}
        setPhone(destination);setCode('');setShowProfile(false);setSeconds(60);setUntil(Date.now()+60000);
        return;
      }
      const {error}=emailFlow?await sendEmailCode(auth.auth,destination,emailRegistration):changeNumber?await auth.auth.updateUser({phone:destination}):await auth.auth.signInWithOtp({phone:destination,options:{channel,shouldCreateUser:register}});
      if(error){
        const errCode=typeof (error as {code?:string}).code==='string'?(error as {code?:string}).code:'';
        const errStatus=(error as {status?:number}).status;
        if(emailFlow&&!emailRegistration&&(errCode==='otp_disabled'||/signups not allowed/i.test(error.message||''))){
          setSendErrorKey('emailAccountNotFound');
        }else if(emailFlow&&(errStatus===429||errCode==='over_email_send_rate_limit')){
          setSendErrorKey('emailRateLimited');
        }else{
          setSendErrorKey(emailFlow?'emailDeliveryError':'phoneDeliveryError');
        }
        return;
      }
      setPhone(destination);setCode('');setShowProfile(false);setSeconds(60);setUntil(Date.now()+60000);
    }catch{setSendErrorKey(emailFlow?'emailDeliveryError':'phoneDeliveryError');}
    finally{pending.current=false;setSending(false);}
  }

  async function confirm(){
    if(useSms&&apiBase&&auth){
      if(pending.current)return;
      pending.current=true;setSending(true);setSmsError('');
      try{
        const res=await fetch(`${apiBase}/v1/auth/sms/verify`,{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({phone,code,role,...(name.trim().length>=2?{name:name.trim()}:{})}),
        });
        const body=await res.json().catch(()=>({})) as {tokenHash?:string;message?:string};
        if(!res.ok||!body.tokenHash){setSmsError(language==='en'&&body.message||screenText('uiIncorrectSmsCode'));return;}
        const {error:otpErr}=await auth.auth.verifyOtp({token_hash:body.tokenHash,type:'magiclink'});
        if(otpErr)setSmsError(language==='en'&&otpErr.message||screenText('uiCouldNotSignInWithSmsCode'));
      }catch{setSmsError(screenText('uiCouldNotVerifySmsCodeTryAgain'));}
      finally{pending.current=false;setSending(false);}
      return;
    }
    if(!changeNumber){await verify?.(phone,code,register?name.trim():undefined);return;}
    if(!auth||pending.current)return;
    pending.current=true;setSending(true);setChangeError(false);
    try{
      const {error}=await auth.auth.verifyOtp({phone,token:code,type:'phone_change'});
      if(error)throw error;
      setUpdated(true);
    }catch{setChangeError(true);}
    finally{pending.current=false;setSending(false);}
  }

  const nextDisabled = disabled || seconds > 0 || !valid;

  return <Reveal duration={220}><View style={changeNumber ? [styles.card, { gap: 14 }] : { gap: 16 }}>
    {/* Top Nav Bar: Back + Official Yamu BrandEmblem + Help (or Verify Number + Globe on OTP) */}
    {!changeNumber && (
      phone && !showProfile && !updated ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('back')}
            disabled={disabled}
            onPress={() => { setPhone(''); setCode(''); setSendErrorKey(undefined); }}
            style={({ pressed }) => ({ width: 42, height: 42, borderRadius: 21, backgroundColor: theme.surface2, borderWidth: 1, borderColor: theme.border, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.72 : 1 })}>
            <SvgXml xml={BACK_ARROW_SVG} width={19} height={19} />
          </Pressable>
          <Text accessibilityRole="header" style={{ fontSize: 19, fontFamily: 'Fraunces_700Bold', color: theme.teal }}>
            {emailFlow ? 'Verify Email' : 'Verify Number'}
          </Text>
          {onOpenLanguage ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={screenText('uiSelectLanguage')}
              onPress={onOpenLanguage}
              style={({ pressed }) => ({ width: 42, height: 42, borderRadius: 21, backgroundColor: theme.surface2, borderWidth: 1, borderColor: theme.border, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.72 : 1 })}>
              <Icon name="globe" size={20} color={theme.teal} />
            </Pressable>
          ) : <View style={{ width: 42 }} />}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4, gap: 10 }}>
          {onBack ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('back')}
              disabled={disabled}
              onPress={onBack}
              style={({ pressed }) => ({ width: 42, height: 42, borderRadius: 21, backgroundColor: theme.surface2, borderWidth: 1, borderColor: theme.border, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.72 : 1 })}>
              <SvgXml xml={BACK_ARROW_SVG} width={19} height={19} />
            </Pressable>
          ) : <View style={{ width: 42 }} />}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <BrandEmblem size={30} />
            <Text style={{ color: theme.teal, fontFamily: 'Fraunces_800ExtraBold', fontSize: 17 }}>
              {role === 'driver' ? 'Yamu Driver' : 'Yamu'}
            </Text>
          </View>
          {onOpenHelp ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('howItWorks')}
              onPress={onOpenHelp}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 7,
                paddingHorizontal: 14,
                minHeight: 40,
                borderRadius: 999,
                backgroundColor: theme.surface,
                borderWidth: 1.2,
                borderColor: theme.teal,
                opacity: pressed ? 0.75 : 1,
              })}>
              <SvgXml xml={HELP_USER_SVG} width={17} height={17} />
              <Text style={{ color: theme.teal, fontFamily: 'PlusJakartaSans_700Bold', fontSize: 13 }}>{'Help'}</Text>
            </Pressable>
          ) : <View style={{ width: 42 }} />}
        </View>
      )
    )}

    {!!smsError&&<Text accessibilityRole="alert" style={styles.error}>{smsError}</Text>}
    {register&&!emailRegistration&&<View accessibilityLabel={t(showProfile?'registrationProfile':'registrationMobile')} style={{flexDirection:'row',gap:6}}>
      {[false,true].map(profile=><View key={String(profile)} style={{flex:1,height:5,borderRadius:5,
        backgroundColor:profile&&!showProfile?theme.border:theme.gold}}/>)}
    </View>}

    {showProfile ? <>
      <Text style={styles.heading}>{t('registrationProfile')}</Text>
      <TextInput style={styles.input} accessibilityLabel={t('registrationName')} placeholder={t('registrationName')}
        placeholderTextColor={theme.muted} value={name} onChangeText={setName} autoComplete="name" maxLength={100} editable={!disabled}/>
      <Button icon="check" label={t('completeRegistration')} disabled={disabled||name.trim().length<2} onPress={()=>void confirm()}/>
      <Button secondary label={t('back')} disabled={disabled} onPress={()=>setShowProfile(false)}/>
    </> : updated ? (
      <Text accessibilityLiveRegion="polite" style={styles.body}>{t('mobileUpdated')}</Text>
    ) : phone ? <>
      {/* Soft Emerald-Teal OTP Info Card */}
      <View style={{ backgroundColor: theme.emeraldSoft, borderRadius: 14, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: theme.emeraldBorder }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ color: theme.ink, fontSize: 13.5, lineHeight: 20, fontFamily: 'PlusJakartaSans_400Regular' }}>
            {emailFlow ? 'We have sent a 6 digit code via Email to' : 'We have sent a 6 digit code via SMS to'}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <Text style={{ color: theme.teal, fontSize: 14, fontFamily: 'PlusJakartaSans_700Bold' }}>{phone}</Text>
            <Pressable
              accessibilityRole="button"
              disabled={disabled}
              onPress={() => { setPhone(''); setCode(''); setSendErrorKey(undefined); }}
              hitSlop={8}>
              <Text style={{ color: theme.teal, fontSize: 13.5, fontFamily: 'PlusJakartaSans_700Bold', textDecorationLine: 'underline' }}>
                {emailFlow ? 'Change email' : 'Change number'}
              </Text>
            </Pressable>
          </View>
        </View>
        <SvgXml xml={SMS_CHAT_SVG} width={22} height={22} />
      </View>

      {/* 6 Crisp White Bordered OTP Boxes */}
      <View style={{position:'relative',height:56}}>
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{flexDirection:'row',gap:8,height:56}}>
          {Array.from({length:codeLength},(_,i)=>{
            const active=i===Math.min(code.length,codeLength-1);
            const filled=i<code.length;
            return <View key={i} style={{flex:1,height:56,alignItems:'center',justifyContent:'center',borderRadius:12,borderWidth:active?2:1.3,borderColor:active?theme.teal:filled?theme.gold:theme.borderStrong,backgroundColor:theme.surface}}>
              <Text style={{fontSize:22,fontFamily:'JetBrainsMono_700Bold',color:filled?theme.teal:theme.borderStrong}}>{code[i]??''}</Text>
            </View>;
          })}
        </View>
        <TextInput ref={codeInputRef} value={code} onChangeText={handleCodeChange} maxLength={32}
          keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" importantForAutofill="yes"
          autoCorrect={false} spellCheck={false} caretHidden selectionColor="transparent" contextMenuHidden={false}
          accessibilityLabel={t(emailFlow?'recoveryCode':'phoneCode')} editable={!disabled}
          style={{position:'absolute',top:0,left:0,right:0,bottom:0,opacity:0.015,fontSize:1}}/>
      </View>

      {/* Resend Pill + Paste Pill */}
      <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:10}}>
        <Pressable
          accessibilityRole="button"
          disabled={disabled||seconds>0}
          onPress={()=>void send()}
          style={({pressed})=>({
            paddingHorizontal:16,
            paddingVertical:10,
            borderRadius:999,
            backgroundColor:theme.surface2,
            borderWidth:1,
            borderColor:theme.border,
            opacity:(disabled||seconds>0)?0.7:pressed?0.78:1,
          })}>
          <Text style={{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:seconds>0?theme.muted:theme.teal}}>
            {seconds ? `${t('phoneResend')} ${formatCountdown(seconds)}` : t('phoneResend')}
          </Text>
        </Pressable>

        <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
          <Pressable accessibilityRole="button" disabled={disabled} onPress={()=>void pasteFromClipboard(true)}
            style={({pressed})=>({paddingHorizontal:12,paddingVertical:8,borderRadius:99,backgroundColor:theme.emeraldSoft,borderWidth:1,borderColor:theme.emeraldBorder,opacity:pressed||disabled?0.65:1})}>
            <Text style={{fontSize:12.5,fontFamily:'PlusJakartaSans_700Bold',color:theme.emerald}}>{screenText('uiPasteCode')}</Text>
          </Pressable>
          {code.length>0&&<Pressable accessibilityRole="button" disabled={disabled} onPress={()=>{setCode('');setClipNotice('');codeInputRef.current?.focus();}} hitSlop={8}>
            <Text style={[styles.authLink,{fontSize:13}]}>{t('clearCode')}</Text>
          </Pressable>}
        </View>
      </View>
      {!!clipNotice&&<Text style={[styles.muted,{fontSize:12}]}>{clipNotice}</Text>}

      {/* Primary Yamu Gold Verify Button */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(emailRegistration?'completeRegistration':register?'continue':'phoneVerify')}
        disabled={disabled||code.length!==codeLength}
        onPress={()=>{if(register&&!emailRegistration)setShowProfile(true);else void confirm();}}
        style={({pressed})=>({
          width:'100%',
          minHeight:54,
          borderRadius:14,
          paddingHorizontal:20,
          backgroundColor:(disabled||code.length!==codeLength)?theme.goldDisabledBg:theme.gold,
          flexDirection:'row',
          alignItems:'center',
          justifyContent:'space-between',
          opacity:pressed?0.9:1,
        })}>
        <View style={{width:20}}/>
        <Text style={{flex:1,textAlign:'center',fontSize:15.5,fontFamily:'PlusJakartaSans_700Bold',color:(disabled||code.length!==codeLength)?theme.goldDisabledInk:theme.teal}}>
          {t(emailRegistration?'completeRegistration':register?'continue':'phoneVerify')}
        </Text>
        <SvgXml xml={NEXT_ARROW_SVG.replaceAll('currentColor',(disabled||code.length!==codeLength)?theme.goldDisabledInk:theme.teal)} width={20} height={20}/>
      </Pressable>
    </> : <>
      {/* Entry Screen */}
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={{ fontSize: 25, fontFamily: 'Fraunces_800ExtraBold', color: theme.teal, letterSpacing: -0.5 }}>
          {emailRegistration ? t('completeRegistration') : changeNumber ? t('changeMobile') : 'Log in or sign up'}
        </Text>
        <Text style={{ fontSize: 14, lineHeight: 21, color: theme.muted, fontFamily: 'PlusJakartaSans_400Regular' }}>
          {emailFlow
            ? t(emailRegistration ? 'emailRegistrationHint' : 'emailCodeHint')
            : 'Please enter your mobile number to proceed. We will send you a verification code.'}
        </Text>
      </View>

      {/* Warm Ivory SMS | Email Toggle when SMS Auth enabled */}
      {smsAvailable&&!changeNumber&&<View style={{flexDirection:'row',gap:6,padding:4,borderRadius:12,backgroundColor:theme.surface2,borderWidth:1,borderColor:theme.border}}>
        {([['sms','+94 Mobile'],['email','Email']] as const).map(([m,lbl])=>{
          const sel=(m==='sms')===useSms;
          return <Pressable key={m} accessibilityRole="tab" accessibilityState={{selected:sel}} onPress={()=>{setUseSms(m==='sms');setSmsError('');setSendErrorKey(undefined);}}
            style={{flex:1,minHeight:38,borderRadius:9,alignItems:'center',justifyContent:'center',backgroundColor:sel?theme.surface:'transparent',borderWidth:sel?1:0,borderColor:theme.border}}>
            <Text style={{fontSize:13,fontFamily:'PlusJakartaSans_700Bold',color:sel?theme.teal:theme.muted}}>{lbl}</Text>
          </Pressable>;
        })}
      </View>}

      {emailFlow ? <>
        {emailRegistration&&<TextInput style={[styles.input,{borderColor:name.trim().length>=2?theme.teal:theme.borderStrong}]} accessibilityLabel={t('registrationName')} placeholder={t('registrationName')} placeholderTextColor={theme.muted} autoComplete="name" value={name} onChangeText={setName} maxLength={100} editable={!disabled}/>}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 52, height: 54, borderRadius: 12, backgroundColor: theme.surface, borderWidth: 1.2, borderColor: theme.borderStrong, alignItems: 'center', justifyContent: 'center' }}>
            <SvgXml xml={SL_FLAG_SVG} width={28} height={19} />
          </View>
          <TextInput
            style={[styles.input, { flex: 1, minHeight: 54, borderRadius: 12, borderColor: email.trim() ? theme.teal : theme.borderStrong }]}
            accessibilityLabel={t('email')}
            placeholder="Email address"
            placeholderTextColor={theme.muted}
            autoComplete="email"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            value={email}
            onChangeText={v => { setEmail(v); if (sendErrorKey) setSendErrorKey(undefined); }}
            editable={!disabled}
          />
        </View>
      </> : <>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 54, height: 54, borderRadius: 12, backgroundColor: theme.surface, borderWidth: 1.2, borderColor: theme.borderStrong, alignItems: 'center', justifyContent: 'center' }}>
            <SvgXml xml={SL_FLAG_SVG} width={30} height={20} />
          </View>
          <View style={{ flex: 1, minHeight: 54, borderRadius: 12, backgroundColor: theme.surface, borderWidth: 1.5, borderColor: number.length > 0 ? theme.teal : theme.borderStrong, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 6 }}>
            <Text style={{ color: theme.teal, fontSize: 15, fontFamily: 'PlusJakartaSans_700Bold' }}>{'+94'}</Text>
            <TextInput
              style={{ flex: 1, color: theme.ink, fontSize: 15.5, fontFamily: 'PlusJakartaSans_500Medium', paddingVertical: 8 }}
              accessibilityLabel={t('phoneNumber')}
              placeholder="Mobile number"
              placeholderTextColor={theme.muted}
              keyboardType="phone-pad"
              autoComplete="tel-national"
              value={number}
              onChangeText={value => setNumber(value.replace(/\D/g, '').slice(0, 10))}
              editable={!disabled}
            />
          </View>
        </View>
        {!changeNumber && !useSms && <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
          {(['sms','whatsapp'] as const).map(option=><Pressable key={option} accessibilityRole="radio" accessibilityState={{checked:channel===option}} disabled={disabled} onPress={()=>setChannel(option)}
            style={{paddingHorizontal:14,paddingVertical:9,borderRadius:10,backgroundColor:channel===option?theme.goldSoft:theme.surface,borderWidth:1.2,borderColor:channel===option?theme.teal:theme.border}}>
            <Text style={{color:channel===option?theme.teal:theme.ink,fontFamily:'PlusJakartaSans_700Bold',fontSize:13}}>{option==='sms'?'SMS':'WhatsApp'}</Text>
          </Pressable>)}
        </View>}
      </>}

      {/* Full-width Yamu Gold Next -> Button */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={seconds ? `${t('phoneSend')} (${seconds}s)` : t('next')}
        accessibilityState={{ disabled: nextDisabled }}
        disabled={nextDisabled}
        onPress={() => void send()}
        style={({ pressed }) => ({
          width: '100%',
          minHeight: 54,
          borderRadius: 14,
          paddingHorizontal: 20,
          backgroundColor: nextDisabled ? theme.goldDisabledBg : theme.gold,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          opacity: pressed && !nextDisabled ? 0.9 : 1,
        })}>
        <View style={{ width: 20 }} />
        <Text style={{ flex: 1, textAlign: 'center', fontSize: 15.5, fontFamily: 'PlusJakartaSans_700Bold', color: nextDisabled ? theme.goldDisabledInk : theme.teal }}>
          {seconds ? `${t('phoneSend')} (${seconds}s)` : t('next')}
        </Text>
        <SvgXml xml={NEXT_ARROW_SVG.replaceAll('currentColor', nextDisabled ? theme.goldDisabledInk : theme.teal)} width={20} height={20} />
      </Pressable>

      {/* Terms & Conditions line */}
      {!changeNumber && (
        <Text style={{ fontSize: 12.5, lineHeight: 18, color: theme.muted, fontFamily: 'PlusJakartaSans_400Regular' }}>
          {'By proceeding, you are agreeing to our '}
          <Text style={{ textDecorationLine: 'underline', color: theme.teal, fontFamily: 'PlusJakartaSans_500Medium' }}>
            {'Terms and Conditions.'}
          </Text>
        </Text>
      )}

      {/* Subtle Auth Mode Switchers */}
      {!changeNumber && (
        <View style={{ gap: 10, paddingTop: 10 }}>
          {sendErrorKey==='emailAccountNotFound'&&onSwitchToRegister&&<Button secondary label={t('completeRegistration')} disabled={disabled} onPress={onSwitchToRegister}/>}
          {!emailRegistration && onSwitchToRegister && sendErrorKey !== 'emailAccountNotFound' && (
            <Pressable accessibilityRole="button" disabled={disabled} onPress={onSwitchToRegister} style={{ paddingVertical: 8, alignItems: 'center' }}>
              <Text style={styles.authLink}>{t('completeRegistration')}</Text>
            </Pressable>
          )}
          {emailRegistration && onSwitchToSignIn && (
            <Pressable accessibilityRole="button" disabled={disabled} onPress={onSwitchToSignIn} style={{ paddingVertical: 8, alignItems: 'center' }}>
              <Text style={styles.authLink}>{t('signIn')}</Text>
            </Pressable>
          )}
          {recover&&(onUsePassword||onUsePasskey)&&<View style={{flexDirection:'row',alignItems:'center',gap:10,marginVertical:2}}>
            <View style={{flex:1,height:1,backgroundColor:theme.border}}/>
            <Text style={[styles.muted,{fontSize:11,fontFamily:'PlusJakartaSans_700Bold',textTransform:'uppercase',letterSpacing:0.8}]}>{screenText('uiOr')}</Text>
            <View style={{flex:1,height:1,backgroundColor:theme.border}}/>
          </View>}
          {recover&&onUsePassword&&<Button secondary icon="lock" disabled={disabled} label={t('usePasswordInstead')} onPress={onUsePassword}/>}
          {recover&&onUsePasskey&&<Button secondary icon="shield" disabled={disabled} label={t('usePasskey')} onPress={onUsePasskey}/>}
        </View>
      )}
    </>}

    {(changeError||sendErrorKey||!!error)&&<View style={{paddingHorizontal:12,paddingVertical:10,borderRadius:12,backgroundColor:theme.dangerSoft,borderWidth:1,borderColor:theme.dangerBorder}}>
      <Text style={[styles.error,{fontSize:13}]} accessibilityRole="alert">{changeError?t('phoneCodeError'):sendErrorKey?t(sendErrorKey):error}</Text>
    </View>}
  </View></Reveal>;
}
