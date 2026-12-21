import {useCallback,useState,useEffect} from 'react';
import {View,Text} from 'react-native';
import * as Location from 'expo-location';
import {GoogleMap,googleMapsEnabled,decodeRoute} from './GoogleMap';
import {useForegroundRefresh,styles} from './Ui';
import {useLanguage} from './Language';
import {request,type Trip} from './client';
import {Icon} from './Design';
export function DriverMap({trip}:{trip?:Trip}){
  const {t}=useLanguage();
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
  return <View>
    {!driver&&!details&&<Text style={styles.muted}>{t('areaOnly')}</Text>}
    <GoogleMap key={details?'trip':driver?'gps':'area'} center={center} driver={driver} categoryCode={trip?.categoryCode} heading={point?.heading} pickup={details?.pickup} dropoff={details?.dropoff} stops={details?.stops?.slice(trip?.completedStops??0)} route={decodeRoute(details?.encodedPolyline)} fit={!!details} follow={!details}/></View>;
}
