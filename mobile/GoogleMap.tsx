import {palette} from './HeritageAssets';
import {MapLoading} from './Design';
import { useEffect, useRef, useState } from 'react';
import { Platform, View, Text } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE, type LatLng } from 'react-native-maps';

export const googleMapsEnabled = Platform.OS === 'android' && process.env.EXPO_PUBLIC_GOOGLE_MAPS === '1';
export function GoogleMap({center,pickup,dropoff,driver,stops=[],choose,follow=false,fit=false}: {
  stops?:LatLng[]; center:LatLng; pickup?:LatLng; dropoff?:LatLng; driver?:LatLng;
  choose?:(point:LatLng)=>void; follow?:boolean; fit?:boolean;
}) {
  const map=useRef<MapView>(null);
  const [loaded,setLoaded]=useState(false);
  useEffect(()=>{
    if(follow && driver) map.current?.animateCamera({center:driver});
  },[follow,driver?.latitude,driver?.longitude]);
  const fitRoute=()=>{if(fit&&pickup&&dropoff)map.current?.fitToCoordinates([pickup,...stops,dropoff],{edgePadding:{top:45,bottom:45,left:45,right:45},animated:false});};
  useEffect(()=>{fitRoute();},[fit,pickup?.latitude,pickup?.longitude,dropoff?.latitude,dropoff?.longitude,JSON.stringify(stops)]);
  if(!googleMapsEnabled) return null;
  return <View style={{height:305,borderRadius:16,overflow:'hidden'}}>
    <MapView ref={map} provider={PROVIDER_GOOGLE} style={{flex:1}}
      initialRegion={{...center,latitudeDelta:0.04,longitudeDelta:0.04}}
      onMapReady={()=>{fitRoute();setLoaded(true);}} onPress={e=>choose?.(e.nativeEvent.coordinate)} toolbarEnabled={false}
      mapType="standard" accessibilityLabel="Google Maps">
      {pickup && <Marker coordinate={pickup} title="Pickup" pinColor={palette['map-pin-pickup']}/>}
      {stops.map((stop,index)=><Marker key={index} coordinate={stop} title={'Stop '+(index+1)} pinColor={palette['map-pin-stop']}/>)}
      {dropoff && <Marker coordinate={dropoff} title="Drop-off" pinColor={palette['map-pin-dropoff']}/>}
      {driver && <Marker coordinate={driver} title="Driver" pinColor={palette['map-car-roof']}/>}
    </MapView>
    {!loaded&&<MapLoading/>}
    <Text style={{backgroundColor:'white',textAlign:'center',fontSize:12}}>Google Maps · {driver?'Driver location':'Pickup and drop-off'}</Text>
  </View>;
}
