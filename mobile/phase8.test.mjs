import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';

function loadFunctions(file,start,end,functions){
  const source=readFileSync(new URL(file,import.meta.url),'utf8');
  const from=source.indexOf(start),to=source.indexOf(end,from);
  assert.ok(from>=0&&to>from);
  const js=ts.transpile(source.slice(from,to),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
  return Function('exports',js+';return {'+functions+'};')({});
}

test('all languages preserve named values and provide non-empty copy',()=>{
  const {messages,translate}=loadFunctions('Language.tsx','const messages=', 'let currentLanguage','messages,translate');
  const vars=s=>s.match(/[{]\w+[}]/g)?.sort()??[];
  for(const [id,values] of Object.entries(messages)){
    assert.equal(values.length,3,id);
    for(const language of ['si','ta']){
      const text=translate(language,id);
      assert.ok(text.trim(),id);
      assert.match(text,language==='si'?/[\u0D80-\u0DFF]/u:/[\u0B80-\u0BFF]/u,id);
      assert.deepEqual(vars(text),vars(values[0]),id);
    }
  }
});

test('decoded road and animated dash points follow both legs of a turn',()=>{
  const {decodeRoute,routeDashes}=loadFunctions('GoogleMap.tsx','export function decodeRoute','function mapCategory','decodeRoute,routeDashes');
  assert.equal(decodeRoute('???'),undefined);
  const road=decodeRoute('???_ibE_ibE?');
  assert.equal(road.length,3);
  for(let frame=0;frame<20;frame++){
    const dashes=routeDashes(road,frame/20);
    assert.ok(dashes.length>0);
    for(const point of dashes.flat())assert.ok(point.latitude===0||point.longitude===1);
  }
});

test('screen labels use localized copy except brand names and units',()=>{
  const exceptions=new Set(['+LKR','SLST (LKR)','Yamu Wallet']);
  const dir=new URL('.',import.meta.url);
  const missing=[];
  for(const file of readdirSync(dir).filter(name=>name.endsWith('.tsx'))){
    const source=ts.createSourceFile(file,readFileSync(new URL(file,dir),'utf8'),ts.ScriptTarget.Latest,true);
    function visit(node){
      if(ts.isJsxText(node)){
        const text=node.text.replace(/&(ldquo|rdquo);/g,'').trim();
        if(/[a-zA-Z]{3}/.test(text)&&!exceptions.has(text))missing.push(file+' '+text);
      }
      ts.forEachChild(node,visit);
    }
    visit(source);
  }
  assert.deepEqual(missing,[]);
});

test('package catalogue translates without replacing operator edits',()=>{
  const {messages,translate}=loadFunctions('Language.tsx','const messages=', 'let currentLanguage','messages,translate');
  const source=readFileSync(new URL('Language.tsx',import.meta.url),'utf8');
  const js=ts.transpile(source.slice(source.indexOf('const packageKeys=')),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
  for(const lang of ['si','ta']){
    const label=Function('exports','messages','localized',js+';return packageLabel;')({},messages,id=>translate(lang,id));
    for(const key of ['pkgCity','pkgHalf','pkgReturn']){
      assert.equal(label('Standard · '+messages[key][0]),'Standard · '+translate(lang,key));
      assert.equal(label(messages[key+'Info'][0]),translate(lang,key+'Info'));
      assert.equal(label(messages[key][0]+' Plus'),messages[key][0]+' Plus');
    }
  }
});

test('native GPS task filters stale fixes, resumes after connection loss and stops on logout',async()=>{
  const calls=[],cache=new Map();
  let callback,active=false,account='driver',offline=false,resolveFix;
  const modules={
    './freshFix':await import('./freshFix.ts'),
    './position':{freshPosition:()=>new Promise(resolve=>{resolveFix=resolve;})},
    'expo-location':{
      Accuracy:{High:4},
      requestForegroundPermissionsAsync:async()=>({granted:true}),
      requestBackgroundPermissionsAsync:async()=>({granted:true}),
      startLocationUpdatesAsync:async(_,options)=>{
        assert.equal(options.foregroundService.notificationTitle,'gpsTitle');
        active=true;
      },
      stopLocationUpdatesAsync:async()=>{active=false;},
      hasStartedLocationUpdatesAsync:async()=>active,
    },
    'expo-secure-store':{getItemAsync:k=>cache.get(k),setItemAsync:(k,v)=>cache.set(k,v),deleteItemAsync:k=>cache.delete(k)},
    'expo-task-manager':{defineTask:(_,task)=>{callback=task;}},
    './Language':{localized:k=>k},
    './client':{
      auth:{auth:{getSession:async()=>({data:{session:account?{user:{id:account}}:null}})}},
      request:async(_,body)=>{
        if(offline)throw Error('offline');
        calls.push(body);
        return {lease:'local'};
      },
    },
  };
  const source=readFileSync(new URL('backgroundLocation.ts',import.meta.url),'utf8');
  const js=ts.transpile(source,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
  const gps=Function('exports','require',js+';return exports')({},name=>modules[name]);
  const emit=(...locations)=>callback({data:{locations}});
  const fix=(age=0,accuracy=5)=>({timestamp:Date.now()-age,coords:{latitude:7.29,longitude:80.63,accuracy}});
  await gps.startTracking();
  assert.ok(await gps.trackingStatus());
  await emit(fix(30000));
  await emit(fix(0,101));
  offline=true;
  await emit(fix());
  offline=false;
  const fresh=fix();
  await emit(fresh,fix(1000),fix(-1,500));
  assert.equal(calls[1].point.capturedAt,fresh.timestamp);
  const delayed=resolveFix;
  await gps.stopTracking();
  delayed({latitude:7,longitude:81,capturedAt:Date.now()});
  await new Promise(resolve=>setImmediate(resolve));
  await emit(fix());
  await gps.startTracking();
  resolveFix({latitude:7,longitude:81,capturedAt:Date.now()});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.at(-1).point.longitude,81);
  account=null;
  await emit(fix());
  assert.equal(active,false);
  assert.equal(cache.size,0);
  assert.deepEqual(calls.map(c=>c.action),['start','fix','stop','start','fix']);
});

test('Ride calling asks before dialing, keeps codes out of phone history and distinguishes support',()=>{
 const source=readFileSync(new URL('RideCall.ts',import.meta.url),'utf8');
 const js=ts.transpile(source,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
 const calls=[],alerts=[],exports={};
 Function('exports','require',js)(exports,id=>id==='react-native'?{
   Alert:{alert:(...args)=>alerts.push(args)},Linking:{openURL:async url=>calls.push(url)}
 }:{localized:key=>key});
 const ask=exports.confirmRideCall;
 const proxy={mode:'masked_proxy',privacyMasked:true,dialNumber:'+15005550006',pin:'456123',expiresAt:new Date(Date.now()+90000).toISOString()};
 ask(proxy);
 assert.equal(calls.length,0);
 assert.equal(alerts[0][0],'voicePrivate');
 assert.match(alerts[0][1],/456123/);
 alerts[0][2][1].onPress();
 assert.deepEqual(calls,['tel:+15005550006']);
 ask({mode:'support',privacyMasked:false,dialNumber:'+94112009268'});
 assert.equal(alerts.at(-1)[0],'voiceSupport');
 alerts.at(-1)[2][1].onPress();
 assert.equal(calls[1],'tel:+94112009268');
 for(const change of [{expiresAt:'2001-01-01'},{mode:'relay'},{pin:undefined},{dialNumber:'+94700000001;123'},{mode:'unavailable'}]){
  ask({...proxy,...change});
  assert.equal(alerts.at(-1)[1],'voiceChat');
 }
 assert.equal(calls.length,2);
});
