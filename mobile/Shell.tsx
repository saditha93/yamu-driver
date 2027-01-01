import {localized as screenText} from './Language';
import {enrollPasskey,supportsPasskeys} from './passkeys';
import {PhoneAccess} from './PhoneAccess';
import {MobileProfile} from './MobileProfile';
import {PrivacyRequests} from './PrivacyRequests';
import { Verification,type Check } from './Verification';
import {languages,useLanguage,type Message} from './Language';
import {HistoryList,Earnings} from './History';
import {BrandEmblem,Icon,OnboardingArt,Reveal,YamuLoader,type IconName} from './Design';
import { useRideAlerts } from './RideAlerts';
import { useSession } from './useSession';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, BackHandler, Modal, StatusBar, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import Svg, { Circle, Path, SvgXml } from 'react-native-svg';
import { auth, request } from './client';
import {Button,styles,theme} from './Ui';

const BACK_ARROW_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="#0B3F36" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/></svg>';
const WELCOME_LANG_KEY = 'yamu.driver-welcome-lang.v1';

function DocumentsTab(){
  const {t}=useLanguage();
  const [check,setCheck]=useState<Check>();
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const ctrl=new AbortController();
    request<Check>('drivers/me/verification',undefined,ctrl.signal)
      .then(value=>{if(!ctrl.signal.aborted)setCheck(value);})
      .catch(()=>{if(!ctrl.signal.aborted)setFailed(true);});
    return()=>ctrl.abort();
  },[]);
  if(failed)return <Text role="alert" style={styles.error}>{t('stale')}</Text>;
  return check?<Verification key={check.revision??'new'} check={check} submitted={setCheck} showDocuments/>:<YamuLoader compact label={t('verification')}/>;
}

const tour: ReadonlyArray<{icon:IconName;title:Message}> = [
  {icon:'wallet',title:'tourEarnings'},
  {icon:'fileCheck',title:'tourDocs'},
];

export function Shell({ role, children }: { role: 'rider' | 'driver'; children: (revealOffer?: () => void) => ReactNode }) {
  const {t,language,select}=useLanguage();
  const [languageBusy,setLanguageBusy]=useState(false);
  const [languageError,setLanguageError]=useState(false);
  const [langModal,setLangModal]=useState(false);
  const [showWelcome,setShowWelcome]=useState(true);
  const [welcomeChecked,setWelcomeChecked]=useState(false);

  useEffect(()=>{
    let alive=true;
    SecureStore.getItemAsync(WELCOME_LANG_KEY)
      .then(val=>{
        if(!alive)return;
        if(val==='done')setShowWelcome(false);
        setWelcomeChecked(true);
      })
      .catch(()=>{ if(alive) setWelcomeChecked(true); });
    return()=>{alive=false;};
  },[]);

  async function pickWelcomeLanguage(code: keyof typeof languages) {
    setLanguageBusy(true);
    setLanguageError(false);
    try {
      await select(code);
      await SecureStore.setItemAsync(WELCOME_LANG_KEY, 'done').catch(() => {});
      setShowWelcome(false);
    } catch {
      setLanguageError(true);
    } finally {
      setLanguageBusy(false);
    }
  }

  const languagePicker=<View style={{backgroundColor:theme.surface,borderRadius:16,padding:14,borderWidth:1,borderColor:theme.border,gap:8,width:'100%',maxWidth:480,alignSelf:'center'}}>
    <Text style={[styles.muted,{fontSize:12,fontFamily:'PlusJakartaSans_700Bold',textTransform:'uppercase',letterSpacing:0.5}]}>{t('language')}</Text>
    <View style={{flexDirection:'row',gap:6}}>{(Object.keys(languages) as (keyof typeof languages)[]).map(code=>
      <Pressable key={code} accessibilityRole="radio" accessibilityState={{checked:language===code,disabled:languageBusy}}
        disabled={languageBusy} onPress={async()=>{setLanguageBusy(true);setLanguageError(false);try{await select(code);}catch{setLanguageError(true);}finally{setLanguageBusy(false);}}}
        style={({pressed})=>({flex:1,minHeight:42,alignItems:'center',justifyContent:'center',paddingHorizontal:8,paddingVertical:9,borderRadius:10,borderWidth:1.2,borderColor:language===code?theme.teal:theme.border,backgroundColor:language===code?theme.gold:theme.surface2,opacity:pressed?0.75:1})}>
        <Text numberOfLines={1} style={{fontSize:13,fontFamily:language===code?'PlusJakartaSans_700Bold':'PlusJakartaSans_500Medium',color:theme.teal}}>{languages[code]}</Text>
      </Pressable>)}</View>
    {languageError&&<Text accessibilityRole="alert" style={styles.error}>{t('saveError')}</Text>}
  </View>;

  const { access, retryCheck, error, busy, signIn, signInWithPasskey, verifyEmailRegistration, verifyRecovery, signOut, restore, biometric, label, enabled, notice, hidden, usePassword } = useSession(role);
  const alertControl=useRideAlerts(role,access==='ready');
  const [authMode,setAuthMode]=useState<'code'|'email'|'passkey'|'register'>('code');
  const [tourStep,setTourStep]=useState<number>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passkeyBusy,setPasskeyBusy]=useState(false);
  const [passkeyMessage,setPasskeyMessage]=useState<Message>();
  const [changeMobile,setChangeMobile]=useState(false);
  const phoneVerificationEnabled=process.env.EXPO_PUBLIC_PHONE_AUTH==='1';
  const [account, setAccount] = useState(false);
  const [section,setSection]=useState<'earnings'|'docs'>();
  const scroll=useRef<ScrollView>(null);
  const revealOffer = useCallback(() => scroll.current?.scrollTo({ y: 0, animated: false }), []);
  useEffect(()=>{
    if(!section&&!account)return;
    const back=BackHandler.addEventListener('hardwareBackPress',()=>{
      setSection(undefined);
      setAccount(false);
      return true;
    });
    return()=>back.remove();
  },[section,account]);
  useEffect(()=>{if(access!=='ready')setSection(undefined);},[access]);
  useEffect(()=>{if(access!=='ready')setAccount(false);},[access]);
  useEffect(()=>{if(!account)setChangeMobile(false);},[account]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') setShowPassword(false);
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [authMode, tourStep, showWelcome]);
  useEffect(() => {
    if (access !== 'login') {
      setAuthMode('code');
      setEmail('');
      setPassword('');
      setShowPassword(false);
    }
  }, [access]);
  async function addPasskey(){
    if(passkeyBusy)return;
    setPasskeyBusy(true);setPasskeyMessage(undefined);
    try{setPasskeyMessage(await enrollPasskey()?'passkeyAdded':'passkeyError');}
    catch{setPasskeyMessage('passkeyError');}
    finally{setPasskeyBusy(false);}
  }
  async function submit() {
    setShowPassword(false);
    await signIn(email, password);
    setPassword('');
  }

  const isWelcomeVisible = access === 'login' && !!auth && welcomeChecked && showWelcome && tourStep === undefined;

  return <SafeAreaProvider><SafeAreaView edges={access === 'ready' ? ['top', 'left', 'right'] : ['top', 'bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: isWelcomeVisible ? theme.teal : access === 'ready' ? theme.surface : theme.bg }}><KeyboardAvoidingView style={styles.canvas} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <StatusBar barStyle={isWelcomeVisible ? 'light-content' : 'dark-content'} backgroundColor={isWelcomeVisible ? theme.teal : access === 'ready' ? theme.surface : theme.bg}/>

    {/* Crisp White Authenticated Top Header with official BrandEmblem (matches Rider App) */}
    {access === 'ready' && (
      <View style={styles.header}>
        <BrandEmblem size={32}/>
        <Text numberOfLines={1} style={styles.brand}>{role === 'driver' ? 'Yamu Driver' : 'Yamu'}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('account')} onPress={()=>setAccount(true)}
          style={({pressed})=>({width:38,height:38,backgroundColor:account?theme.goldSoft:theme.surface2,borderWidth:1,borderColor:account?theme.teal:theme.border,borderRadius:19,alignItems:'center',justifyContent:'center',opacity:pressed?0.75:1})}>
          <Icon name="user" size={18} color={theme.teal}/>
        </Pressable>
      </View>
    )}

    {/* First-Launch Deep Ceylon Teal Welcome Splash + Crisp White "Select your language" Sheet (matches Rider App 1:1) */}
    {isWelcomeVisible ? (
      <View style={{ flex: 1, backgroundColor: theme.teal, justifyContent: 'space-between' }}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 14 }}>
          <View style={{ width: 116, height: 116, borderRadius: 58, backgroundColor: theme.tealMid, borderWidth: 1.5, borderColor: 'rgba(255,214,112,0.28)', alignItems: 'center', justifyContent: 'center' }}>
            <BrandEmblem size={72}/>
          </View>
          <Text accessibilityRole="header" style={{ fontSize: 30, lineHeight: 38, fontFamily: 'Fraunces_800ExtraBold', color: '#FFFFFF', textAlign: 'center', letterSpacing: -0.5 }}>
            {'Welcome to Yamu Driver'}
          </Text>
          <Text style={{ fontSize: 14, color: theme.goldLight, fontFamily: 'PlusJakartaSans_500Medium', textAlign: 'center' }}>
            {screenText('uiDriveEarnAcrossSriLanka')}
          </Text>
        </View>

        <View style={{ backgroundColor: theme.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 22, paddingHorizontal: 22, paddingBottom: 24, width: '100%', maxWidth: 520, alignSelf: 'center', shadowColor: theme.teal, shadowOffset: { width: 0, height: -6 }, shadowOpacity: 0.22, shadowRadius: 18, elevation: 14 }}>
          <Text style={{ fontSize: 20, fontFamily: 'Fraunces_700Bold', color: theme.teal, textAlign: 'center', marginBottom: 14 }}>
            {screenText('copySelectLanguage')}
          </Text>
          {(Object.keys(languages) as (keyof typeof languages)[]).map(code => {
            const active = language === code;
            return (
              <Pressable
                key={code}
                accessibilityRole="button"
                accessibilityState={{ selected: active, disabled: languageBusy }}
                disabled={languageBusy}
                onPress={() => void pickWelcomeLanguage(code)}
                style={({ pressed }) => ({
                  minHeight: 56,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderTopWidth: 1,
                  borderTopColor: theme.border,
                  backgroundColor: pressed ? theme.bg : active ? theme.goldSoft : theme.surface,
                  opacity: languageBusy ? 0.65 : 1,
                })}>
                <Text style={{ fontSize: 17, fontFamily: active ? 'PlusJakartaSans_700Bold' : 'PlusJakartaSans_500Medium', color: active ? theme.teal : theme.ink, textAlign: 'center' }}>
                  {languages[code]}
                </Text>
                {active && (
                  <View style={{ position: 'absolute', right: 8, width: 24, height: 24, borderRadius: 12, backgroundColor: theme.gold, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="check" size={13} color={theme.teal}/>
                  </View>
                )}
              </Pressable>
            );
          })}
          {languageError && <Text accessibilityRole="alert" style={[styles.error, { textAlign: 'center', marginTop: 8 }]}>{t('saveError')}</Text>}
        </View>
      </View>
    ) : (
    <ScrollView ref={scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
      {!auth ? <Text style={styles.body}>{screenText('uiSetUpTheApiAndSignIn')}</Text> : access === 'checking' || access === 'clearing' ?
        <YamuLoader label={access === 'checking' ? screenText('uiCheckingYourSession') : screenText('uiSigningOut')}/>
      : access === 'login' && tourStep!==undefined ? <>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('back')} onPress={()=>setTourStep(undefined)}
            style={({pressed})=>({width:42,height:42,borderRadius:21,backgroundColor:theme.surface2,borderWidth:1,borderColor:theme.border,alignItems:'center',justifyContent:'center',opacity:pressed?0.72:1})}>
            <SvgXml xml={BACK_ARROW_SVG} width={19} height={19}/>
          </Pressable>
          <Text style={{ fontSize: 18, fontFamily: 'Fraunces_700Bold', color: theme.teal }}>{t('howItWorks')}</Text>
          <View style={{ width: 42 }}/>
        </View>
        <View style={{ borderRadius: 22, backgroundColor: theme.teal, padding: 20, gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ padding: 10, borderRadius: 12, backgroundColor: theme.gold }}><Icon name={tour[tourStep].icon} size={22} color={theme.teal}/></View>
            <Text accessibilityRole="header" style={{ flex: 1, fontSize: 22, fontFamily: 'Fraunces_800ExtraBold', color: '#FFFFFF' }}>{t(role==='rider'?'riderWelcome':'driverWelcome')}</Text>
          </View>
          <OnboardingArt step={tourStep}/>
          <View style={{flexDirection:'row',justifyContent:'center',gap:7}}>
            {tour.map(({title},index)=><Pressable key={title} accessibilityRole="button" accessibilityLabel={t(title)} accessibilityState={{selected:index===tourStep}} onPress={()=>setTourStep(index)} hitSlop={10} style={{width:index===tourStep?26:8,height:8,borderRadius:99,backgroundColor:index===tourStep?theme.gold:'rgba(255,255,255,0.32)'}}/>)}
          </View>
        </View>
        <Reveal duration={200}><Text accessibilityRole="header" style={[styles.heading,{fontSize:20}]}>{t(tour[tourStep].title)}</Text></Reveal>
        <Button label={t(tourStep===tour.length-1?'signIn':'next')} onPress={()=>setTourStep(tourStep===tour.length-1?undefined:tourStep+1)}/>
        {tourStep>0&&<Button secondary label={t('back')} onPress={()=>setTourStep(tourStep-1)}/>}
        {tourStep<tour.length-1&&<Button secondary label={t('signIn')} onPress={()=>setTourStep(undefined)}/>}
      </> : access === 'locked' ? <View style={styles.card}>
        <View style={{flexDirection:'row',alignItems:'center',gap:10}}><BrandEmblem size={32}/><Text accessibilityRole="header" style={styles.title}>{screenText('uiWelcomeBack')}</Text></View>
        <Text style={styles.body}>{label ? screenText('uiUnlockToContinueYourRide') : screenText('uiBiometricsUnavailableSignInWithYourPassword')}</Text>
        {!!notice && <Text accessibilityRole="alert" style={styles.error}>{notice}</Text>}
        {label && <Button disabled={busy} label={'Unlock with ' + label} onPress={() => void biometric('unlock')} />}
        <Button secondary disabled={busy} label={screenText('uiUsePasswordInstead')} onPress={usePassword} />
      </View> : access === 'offer' ? <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>{screenText('copyUnlockStart')} {label} {screenText('copyUnlockEnd')}</Text>
        <Text style={styles.body}>{screenText('copyUnlockInfo')}</Text>
        {!!notice && <Text accessibilityRole="alert" style={styles.error}>{notice}</Text>}
        <Button disabled={busy} label={'Enable ' + label} onPress={() => void biometric('enable')} />
        <Button secondary disabled={busy} label={screenText('uiNotNow')} onPress={() => void biometric('skip')} />
      </View> : access === 'clearFailed' ? <View style={styles.card}>
        <Text accessibilityRole="alert" style={styles.error}>{screenText('uiCouldNotConfirmSignOutTryAgain')}</Text>
        <Button label={screenText('uiRetrySignOut')} onPress={() => void signOut()} />
      </View> : access === 'retry' ? <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>{screenText('uiReconnecting')}</Text>
        <Text style={styles.body}>{screenText(retryCheck==='device'?'sessionDeviceRetry':retryCheck==='account'?'sessionAccountRetry':'uiWeLlCheckYourSessionAgainAutomatically')}</Text>
        <Button label={screenText('uiRetryNow')} onPress={() => void restore()} />
        <Button secondary label={t('signOut')} onPress={() => void signOut()} />
      </View> : access === 'ready' ? <>
        <View style={{display:!section&&!account?'flex':'none',gap:14}}>{children(!section && !account ? revealOffer : undefined)}</View>
        {account&&<Reveal key="profile" duration={220}><Text style={styles.title}>{t('profile')}</Text><MobileProfile/><PrivacyRequests/>{languagePicker}<View style={styles.card}>{alertControl}
        {!!notice && <Text accessibilityRole="alert" style={styles.error}>{notice}</Text>}
        {label && <Button secondary disabled={busy} label={enabled ? 'Turn off biometric unlock' : 'Enable ' + label}
          onPress={() => void biometric(enabled ? 'disable' : 'enable')} />}
        {supportsPasskeys()&&<Button secondary icon="shield" disabled={busy||passkeyBusy} label={t('addPasskey')} onPress={()=>void addPasskey()}/>}
        {passkeyMessage&&<Text accessibilityLiveRegion="polite" style={styles.body}>{t(passkeyMessage)}</Text>}
        {phoneVerificationEnabled&&<Button secondary icon="phone" disabled={busy||passkeyBusy} label={t(changeMobile?'back':'changeMobile')} onPress={()=>setChangeMobile(value=>!value)}/>}
        {phoneVerificationEnabled&&changeMobile&&<PhoneAccess changeNumber register={false} busy={busy} error=""/>}
        <Button secondary disabled={busy} label={t('signOut')} onPress={() => {setAccount(false);setPasskeyMessage(undefined);void signOut();}} /></View></Reveal>}
        {section&&<Reveal key={section} duration={220}>
          {section!=='docs'&&<Text accessibilityRole="header" style={styles.title}>{t(section)}</Text>}
          {section==='docs'?<DocumentsTab/>:<><Earnings standalone/><HistoryList/></>}
        </Reveal>}
      </> : authMode==='passkey' ? <>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('back')} onPress={()=>setAuthMode('code')}
            style={({pressed})=>({width:42,height:42,borderRadius:21,backgroundColor:theme.surface2,borderWidth:1,borderColor:theme.border,alignItems:'center',justifyContent:'center',opacity:pressed?0.72:1})}>
            <SvgXml xml={BACK_ARROW_SVG} width={19} height={19}/>
          </Pressable>
          <BrandEmblem size={30}/>
          <View style={{ width: 42 }}/>
        </View>
        <Reveal duration={230}><View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>{t('usePasskey')}</Text>
          {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <Button icon="shield" disabled={busy} label={t(busy?'signingIn':'continue')} onPress={()=>void signInWithPasskey()}/>
        </View></Reveal>
      </> : authMode==='code'||authMode==='register' ? (
        <View style={{width:'100%',maxWidth:460,alignSelf:'center',gap:12}}>
          <PhoneAccess
            key={authMode}
            role={role}
            register={authMode==='register'}
            error={error}
            busy={busy}
            recover={authMode==='code'}
            verify={authMode==='register'?verifyEmailRegistration:verifyRecovery}
            emailRegistration={authMode==='register'}
            onBack={()=>setShowWelcome(true)}
            onOpenHelp={()=>setTourStep(0)}
            onOpenLanguage={()=>setLangModal(true)}
            onUsePassword={authMode==='code'?()=>{setAuthMode('email');setPassword('');setShowPassword(false);}:undefined}
            onUsePasskey={authMode==='code'&&supportsPasskeys()?()=>setAuthMode('passkey'):undefined}
            onSwitchToRegister={authMode==='code'?()=>setAuthMode('register'):undefined}
            onSwitchToSignIn={authMode==='register'?()=>setAuthMode('code'):undefined}
          />
        </View>
      ) : (
        <View style={{width:'100%',maxWidth:460,alignSelf:'center',gap:14}}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('back')} onPress={()=>{setAuthMode('code');setPassword('');setShowPassword(false);}}
              style={({pressed})=>({width:42,height:42,borderRadius:21,backgroundColor:theme.surface2,borderWidth:1,borderColor:theme.border,alignItems:'center',justifyContent:'center',opacity:pressed?0.72:1})}>
              <SvgXml xml={BACK_ARROW_SVG} width={19} height={19}/>
            </Pressable>
            <BrandEmblem size={30}/>
            <View style={{ width: 42 }}/>
          </View>
          <Reveal duration={230}><View style={{ gap: 14 }}>
            <Text accessibilityRole="header" style={styles.title}>{t('signIn')}</Text>
            <View style={{ gap: 6 }}>
              <Text style={styles.muted}>{t('email')}</Text>
              <TextInput accessibilityLabel={t('email')} placeholder="driver@example.com" placeholderTextColor={theme.muted} autoCapitalize="none" autoComplete="email" autoCorrect={false} keyboardType="email-address" style={styles.input} value={email} onChangeText={setEmail} />
            </View>
            <View style={{ gap: 6 }}>
              <Text style={styles.muted}>{t('password')}</Text>
              <View style={styles.passwordRow}>
                <TextInput accessibilityLabel={t('password')} placeholder="••••••••" placeholderTextColor={theme.muted} autoComplete="current-password"
                  autoCapitalize="none" autoCorrect={false} secureTextEntry={!showPassword}
                  style={[styles.input, styles.passwordInput]} value={password} onChangeText={setPassword} />
                <Pressable accessibilityRole="button" disabled={busy} style={({pressed})=>[styles.eye, (pressed||busy)&&styles.disabledSecondary]}
                  accessibilityLabel={t(showPassword?'hidePassword':'showPassword')}
                  onPress={() => setShowPassword(visible => !visible)}>
                  <Svg width={22} height={22} viewBox="0 0 24 24" fill="none"
                    stroke={theme.teal} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                    <Path d="M2 12Q6 5 12 5T22 12Q18 19 12 19T2 12Z" />
                    <Circle cx={12} cy={12} r={3} />
                    {showPassword && <Path d="M3 3L21 21" />}
                  </Svg>
                </Pressable>
              </View>
            </View>
            {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
            <Button icon="lock" label={t(busy?'signingIn':'signIn')} disabled={!email.trim() || !password || busy} onPress={() => void submit()} />
            <Pressable accessibilityRole="button" disabled={busy} onPress={()=>{setAuthMode('code');setPassword('');setShowPassword(false);}} style={{minHeight:44,alignItems:'center',justifyContent:'center'}}><Text style={[styles.authLink]}>{t('emailCodeSignIn')}</Text></Pressable>
            {supportsPasskeys()&&<Button secondary icon="shield" disabled={busy} label={t('usePasskey')} onPress={()=>setAuthMode('passkey')}/>}
          </View></Reveal>
        </View>
      )}
    </ScrollView>
    )}

    {/* Crisp White Minimal Bottom Tab Bar with Ceylon Teal active state & Yamu Gold top indicator (identical to Rider App) */}
    {access==='ready'&&<SafeAreaView edges={['bottom']} style={{backgroundColor:theme.surface,borderTopWidth:1,borderTopColor:theme.border}}>
      <View style={{flexDirection:'row',paddingHorizontal:8,paddingVertical:6,gap:4,width:'100%',maxWidth:520,alignSelf:'center'}}>
        {([['home','drive','car'], ['earnings','earnings','chart'], ['docs','docs','fileCheck'], ['account','profile','user']] as const).map(([item,labelKey,icon])=>{
          const selected=item==='home'&&!section&&!account||item===section||item==='account'&&account;
          const color=selected?theme.teal:theme.muted;
          return <Pressable key={item} accessibilityRole="tab" accessibilityState={{selected}} accessibilityLabel={t(labelKey)} onPress={()=>{
            setAccount(item==='account');
            setSection(item==='home'||item==='account'?undefined:item);
            scroll.current?.scrollTo({y:0,animated:false});
          }} style={{flex:1,minHeight:48,borderRadius:12,alignItems:'center',justifyContent:'center',paddingHorizontal:4,paddingVertical:4,gap:3,position:'relative'}}>
            {selected&&<View style={{position:'absolute',top:-6,width:30,height:3.5,borderRadius:99,backgroundColor:theme.gold}}/>}
            <Icon name={icon} size={19} color={color}/>
            <Text numberOfLines={1} style={{fontSize:11,fontFamily:selected?'PlusJakartaSans_700Bold':'PlusJakartaSans_500Medium',color,textAlign:'center'}}>{t(labelKey)}</Text>
          </Pressable>;
        })}
      </View>
    </SafeAreaView>}

    {/* Shared Crisp White Language Bottom Sheet */}
    <Modal visible={langModal} transparent animationType="fade" onRequestClose={()=>setLangModal(false)}>
      <Pressable style={{flex:1,backgroundColor:'rgba(11,63,54,0.52)',justifyContent:'flex-end'}} onPress={()=>setLangModal(false)}>
        <Pressable style={{backgroundColor:theme.surface,borderTopLeftRadius:24,borderTopRightRadius:24,paddingHorizontal:20,paddingTop:18,paddingBottom:28,gap:6,shadowColor:theme.teal,shadowOffset:{width:0,height:-6},shadowOpacity:0.2,shadowRadius:18,elevation:14}} onPress={()=>{}}>
          <Text style={{fontSize:19,fontFamily:'Fraunces_700Bold',color:theme.teal,textAlign:'center',paddingBottom:10}}>{screenText('copySelectLanguage')}</Text>
          {(Object.keys(languages) as Array<keyof typeof languages>).map(code=>{
            const active=language===code;
            return (
              <Pressable key={code} accessibilityRole="radio" accessibilityState={{checked:active}}
                onPress={async()=>{try{await select(code);}catch{} setLangModal(false);}}
                style={({pressed})=>({minHeight:54,flexDirection:'row',alignItems:'center',justifyContent:'center',borderTopWidth:1,borderTopColor:theme.border,backgroundColor:pressed?theme.bg:active?theme.goldSoft:theme.surface})}>
                <Text style={{fontSize:16.5,fontFamily:active?'PlusJakartaSans_700Bold':'PlusJakartaSans_500Medium',color:active?theme.teal:theme.ink}}>{languages[code]}</Text>
                {active&&<View style={{position:'absolute',right:8,width:24,height:24,borderRadius:12,backgroundColor:theme.gold,alignItems:'center',justifyContent:'center'}}><Icon name="check" size={13} color={theme.teal}/></View>}
              </Pressable>
            );
          })}
          <Pressable accessibilityRole="button" accessibilityLabel={screenText('uiCloseLanguageSelector')} onPress={()=>setLangModal(false)}
            style={({pressed})=>({minHeight:48,borderRadius:12,backgroundColor:theme.surface2,borderWidth:1,borderColor:theme.border,alignItems:'center',justifyContent:'center',marginTop:10,opacity:pressed?0.75:1})}>
            <Icon name="x" size={19} color={theme.teal}/>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>

    {hidden && <View style={[StyleSheet.absoluteFill, {backgroundColor: theme.teal}]} />}
  </KeyboardAvoidingView></SafeAreaView></SafeAreaProvider>;
}
