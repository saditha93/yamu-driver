import {useCallback,useState,useEffect,type ReactNode} from 'react';
import {View,Text,useWindowDimensions} from 'react-native';
import * as Location from 'expo-location';
import {GoogleMap,googleMapsEnabled,decodeRoute} from './GoogleMap';
import {useForegroundRefresh,styles} from './Ui';
import {useLanguage} from './Language';
import {request,type Trip} from './client';
import {Icon} from './Design';
export function DriverMap({trip,compact=false,overlay}:{trip?:Trip;compact?:boolean;overlay?:ReactNode}){
  const {t}=useLanguage();
  const {height}=useWindowDimensions();
  const mapHeight=compact?185:Math.min(400,Math.max(250,Math.round(height*0.44)));
  const [area,setArea]=useState<{latitude:number;longitude:number}>();
  useEffect(()=>{
    if(!googleMapsEnabled||trip?.mapDetails)return;
    const controller=new AbortController();
    request<{center:{latitude:number;longitude:number}|null}>('drivers/me/map-center',undefined,controller.signal)
      .then(({center})=>{if(!controller.signal.aborted)setArea(center??undefined);}).catch(()=>{});
    return ()=>controller.abort();
  },[!!trip?.mapDetails]);
  const [point,setPoint]=useState<{latitude:number;longitude:number;heading?:number}>();
  const refresh=useCallback(async(signal:AbortSignal)=>{
    try{const permission=await Location.getForegroundPermissionsAsync();const fix=permission.granted?await Location.getLastKnownPositionAsync({maxAge:30000,requiredAccuracy:100}):null;
      if(!signal.aborted)setPoint(fix?{latitude:fix.coords.latitude,longitude:fix.coords.longitude,heading:fix.coords.heading!=null&&fix.coords.heading>=0?fix.coords.heading:undefined}:undefined);
    }catch{if(!signal.aborted)setPoint(undefined);}
  },[]);
  useForegroundRefresh(refresh);
  const driver=trip?.driverLocation??point,details=trip?.mapDetails,center=details?.pickup??driver??area;
  if(!googleMapsEnabled||!center)return <View style={{borderRadius:18,backgroundColor:'#e5f0eb',padding:18,flexDirection:'row',alignItems:'center',gap:12}}><Icon name="location" size={35}/><Text style={[styles.body,{flex:1}]}>{t(googleMapsEnabled?'noPosition':'mapsError')}</Text></View>;
  return <View style={{position:'relative',borderRadius:20,overflow:'hidden'}}>
    <GoogleMap key={details?'trip':driver?'gps':'area'} center={center} driver={driver} categoryCode={trip?.categoryCode} heading={point?.heading} pickup={details?.pickup} dropoff={details?.dropoff} stops={details?.stops?.slice(trip?.completedStops??0)} route={decodeRoute(details?.encodedPolyline)} height={mapHeight} fit={!!details} follow={!details}/>
    {overlay}
    {!driver&&!details&&<View pointerEvents="none" style={{position:'absolute',bottom:26,left:12,right:12,alignItems:'flex-start'}}>
      <View style={{backgroundColor:'rgba(15,61,62,0.88)',paddingHorizontal:12,paddingVertical:6,borderRadius:99}}>
        <Text style={{color:'white',fontFamily:'PlusJakartaSans_500Medium',fontSize:12}}>{t('areaOnly')}</Text>
      </View>
    </View>}
  </View>;
}
