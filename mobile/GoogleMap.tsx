import {localized as screenText} from './Language';
import {categoryAccents,palette,vehicleSprites} from './HeritageAssets';
import {SvgXml} from 'react-native-svg';
import {MapLoading,useMotion} from './Design';
import { useEffect, useMemo, useRef, useState } from 'react';
import {useLanguage} from './Language';
import { Platform, View, Pressable, Text } from 'react-native';
import MapView, { Circle, Marker, Polyline, PROVIDER_GOOGLE, type LatLng } from 'react-native-maps';


export function decodeRoute(value?:string):LatLng[]|undefined{
  if(!value)return;
  const points:LatLng[]=[];
  let index=0,latitude=0,longitude=0;
  function delta(){
    let result=0,shift=0;
    while(index<value!.length&&shift<=30){
      const byte=value!.charCodeAt(index++)-63;
      if(byte<0||byte>63)throw Error('Invalid route geometry');
      result|=(byte&31)<<shift;
      if(byte<32)return result&1?~(result>>1):result>>1;
      shift+=5;
    }
    throw Error('Invalid route geometry');
  }
  try{
    while(index<value.length){
      latitude+=delta();longitude+=delta();
      const point={latitude:latitude/1e5,longitude:longitude/1e5};
      if(Math.abs(point.latitude)>90||Math.abs(point.longitude)>180)return;
      points.push(point);
    }
    return points.length>1?points:undefined;
  }catch{return;}
}

// Draw dashes by distance along the original route; preserve every bend.
function routeDashes(points:LatLng[],phase:number){
  const lengths=points.slice(1).map((p,index)=>Math.hypot(p.latitude-points[index].latitude,(p.longitude-points[index].longitude)*Math.cos(p.latitude*Math.PI/180)));
  const total=lengths.reduce((sum,length)=>sum+length,0);
  if(total<=0)return [];
  const period=total/8;
  const offset=phase*period;
  const dashes:LatLng[][]=[];
  for(let begin=offset-period;begin<total;begin+=period){
    const from=Math.max(0,begin),to=Math.min(total,begin+period*(8/17));
    if(to<=from)continue;
    const dash:LatLng[]=[];
    let covered=0;
    for(let i=0;i<lengths.length;i++){
      const length=lengths[i],end=covered+length;
      if(length>0&&end>from&&covered<to){
        const a=points[i],b=points[i+1];
        const at=(distance:number)=>({latitude:a.latitude+(b.latitude-a.latitude)*(distance-covered)/length,
          longitude:a.longitude+(b.longitude-a.longitude)*(distance-covered)/length});
        if(!dash.length)dash.push(at(Math.max(from,covered)));
        dash.push(at(Math.min(to,end)));
      }
      covered=end;
    }
    if(dash.length>1)dashes.push(dash);
  }
  return dashes;
}

function mapCategory(code?:string):keyof typeof vehicleSprites {
  if(code==='economy')return 'flex';
  if(code==='xl')return 'van';
  return code==='tuk'||code==='flex'||code==='van'?code:'car';
}

export const googleMapsEnabled = Platform.OS === 'android' && process.env.EXPO_PUBLIC_GOOGLE_MAPS === '1';
export type SurgeZone = { id: string; pickup: string; latitude: number; longitude: number; radiusKm: number; surgePercent: number };
export function GoogleMap({center,pickup,dropoff,driver,surgeZones=[],categoryCode,heading,stops=[],route,choose,follow=false,fit=false,height=305,mapType='standard',onToggleMapType}: {
  stops?:LatLng[]; route?:LatLng[]; center:LatLng; pickup?:LatLng; dropoff?:LatLng; driver?:LatLng;
  surgeZones?:SurgeZone[]; categoryCode?:string; heading?:number; height?:number;
  choose?:(point:LatLng)=>void; follow?:boolean; fit?:boolean;
  mapType?:'standard'|'hybrid'; onToggleMapType?:()=>void;
}) {
  const map=useRef<MapView>(null);
  const [loaded,setLoaded]=useState(false);
  const {t}=useLanguage();
  const [attempt,retry]=useState(0);
  const [timedOut,setTimedOut]=useState(false);
  useEffect(()=>{
    if(loaded||!googleMapsEnabled)return;
    const timer=setTimeout(()=>setTimedOut(true),8000);
    return ()=>clearTimeout(timer);
  },[loaded,attempt]);
  const motion=useMotion();
  const [phase,setPhase]=useState(0);
  const category=mapCategory(categoryCode);
  const accent=categoryAccents[category];
  const points=useMemo(()=>route?.length?route:[],[route]);
  const signature=useMemo(()=>JSON.stringify(points),[points]);
  const stablePoints=useMemo(()=>JSON.parse(signature) as LatLng[],[signature]);
  const dashes=useMemo(()=>routeDashes(stablePoints,phase),[stablePoints,phase]);
  useEffect(()=>{
    setPhase(0);
    if(!motion||stablePoints.length<2||!loaded)return;
    const start=performance.now();
    // The prototype shifts two dash periods over its 850 ms cycle.
    const tick=()=>setPhase((((performance.now()-start)%850)/850*2)%1);
    const timer=setInterval(tick,42.5);
    return()=>clearInterval(timer);
  },[motion,stablePoints,loaded]);
  useEffect(()=>{
    if(follow && driver) map.current?.animateCamera({center:driver});
  },[follow,driver?.latitude,driver?.longitude]);
  const fitRoute=()=>{if(fit&&pickup&&dropoff)map.current?.fitToCoordinates([...stablePoints,pickup,...stops,dropoff],{edgePadding:{top:45,bottom:45,left:45,right:45},animated:false});};
  useEffect(()=>{fitRoute();},[fit,stablePoints,pickup?.latitude,pickup?.longitude,dropoff?.latitude,dropoff?.longitude,JSON.stringify(stops)]);
  if(!googleMapsEnabled)return <View style={{height,justifyContent:'center',alignItems:'center',padding:16,backgroundColor:palette['bg-surface-2']}}>
    <Text style={{color:palette['brand-primary']}}>{t('mapsOff')}</Text>
  </View>;
  return <View style={{height,borderRadius:22,overflow:'hidden',position:'relative'}}>
    <MapView key={attempt} ref={map} provider={PROVIDER_GOOGLE} style={{flex:1}}
      initialRegion={{...center,latitudeDelta:0.04,longitudeDelta:0.04}}
      onMapReady={()=>{fitRoute();setLoaded(true);}} onPress={e=>choose?.(e.nativeEvent.coordinate)} toolbarEnabled={false}
      mapType={mapType} accessibilityLabel="Google Maps">
      {points.length>1&&<>
        <Polyline coordinates={points} strokeColor={accent+'57'} strokeWidth={16} zIndex={1} lineCap="round" lineJoin="round"/>
        <Polyline coordinates={points} strokeColor={palette['map-route']} strokeWidth={6.5} zIndex={2} lineCap="round" lineJoin="round"/>
        {dashes.map((dash,index)=><Polyline key={index} coordinates={dash} strokeColor={accent} strokeWidth={2.8} zIndex={3} lineCap="round"/>)}
      </>}
      {!pickup && surgeZones.filter(z=>z.surgePercent>100).map(zone=>{
        const high=zone.surgePercent>=150;
        return <Circle key={zone.id} center={{latitude:zone.latitude,longitude:zone.longitude}} radius={Math.min(zone.radiusKm,12)*500}
          fillColor={high?'rgba(239,68,68,0.22)':'rgba(232,168,56,0.22)'}
          strokeColor={high?'rgba(239,68,68,0.7)':'rgba(217,119,6,0.75)'} strokeWidth={1.8}/>;
      })}
      {pickup && <Marker coordinate={pickup} title={screenText('uiPickup')} pinColor={palette['map-pin-pickup']}/>}
      {stops.map((stop,index)=><Marker key={index} coordinate={stop} title={'Stop '+(index+1)} pinColor={palette['map-pin-stop']}/>)}
      {dropoff && <Marker coordinate={dropoff} title={screenText('uiDropOff')} pinColor={palette['map-pin-dropoff']}/>}
      {driver && <Marker key={category} coordinate={driver} title={screenText('uiDriver')} anchor={{x:.5,y:.5}}
        flat rotation={heading==null?0:heading-90} tracksViewChanges={false} zIndex={4}>
        <SvgXml xml={vehicleSprites[category]} width={48} height={36} accessible={false}/>
      </Marker>}
    </MapView>
    {onToggleMapType && <Pressable accessibilityRole="button" accessibilityLabel={mapType==='hybrid'?'Switch to normal map':'Switch to satellite map'} onPress={onToggleMapType}
      style={({pressed})=>({position:'absolute',right:12,bottom:28,width:46,height:46,borderRadius:14,backgroundColor:mapType==='hybrid'?'#E8F2EC':'#164439',borderWidth:2.5,borderColor:'white',alignItems:'center',justifyContent:'center',shadowColor:'#0B3F36',shadowOffset:{width:0,height:3},shadowOpacity:0.28,shadowRadius:8,elevation:5,opacity:pressed?0.8:1})}>
      <Text style={{fontSize:9.5,fontFamily:'PlusJakartaSans_700Bold',color:mapType==='hybrid'?'#0F3D3E':'#FEF3C7',textAlign:'center'}}>{mapType==='hybrid'?'Map':'Sat'}</Text>
    </Pressable>}
    {!loaded&&(timedOut?
      <Pressable accessibilityRole="button" onPress={()=>{setTimedOut(false);retry(n=>n+1);}}
        style={{position:'absolute',inset:0,alignItems:'center',justifyContent:'center',padding:20,backgroundColor:palette['bg-surface-2']}}>
        <Text style={{fontFamily:'PlusJakartaSans_700Bold',textAlign:'center',color:palette['brand-primary']}}>{t('reloadGoogleMap')}</Text>
      </Pressable>:<MapLoading/>)}
  </View>;
}
