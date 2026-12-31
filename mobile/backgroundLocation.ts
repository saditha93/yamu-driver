import {asPoint,type FreshPoint} from './freshFix';
import {freshPosition} from './position';
import {localized} from './Language';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as SecureStore from 'expo-secure-store';
import { auth, request } from './client';

const task = 'yamu-driver-location';
const key = 'yamu-driver-tracking';
type Tracking = { account: string; lease: string };
let queue = Promise.resolve();
function serialize<T>(work:()=>Promise<T>) {
  const result=queue.then(work);
  queue=result.then(()=>{},()=>{});
  return result;
}
async function saved():Promise<Tracking|null> {
  const value=await SecureStore.getItemAsync(key);
  return value?JSON.parse(value):null;
}
export async function trackingStatus() {
  const state=await saved();
  const account=(await auth?.auth.getSession())?.data.session?.user.id;
  return !!state && state.account===account && await Location.hasStartedLocationUpdatesAsync(task);
}
export function stopTracking() {
  return serialize(async()=>{
    const state=await saved();
    await SecureStore.deleteItemAsync(key);
    try {
      if(await Location.hasStartedLocationUpdatesAsync(task))await Location.stopLocationUpdatesAsync(task);
    } finally {
      if(state) await request('drivers/me/tracking',{action:'stop',lease:state.lease}).catch(()=>{});
    }
  });
}
export async function startTracking() {
  const tracking=await serialize(async()=>{
    const foreground=await Location.requestForegroundPermissionsAsync();
    if(!foreground.granted)throw Error(localized('gpsPrecise'));
    const background=await Location.requestBackgroundPermissionsAsync();
    if(!background.granted)throw Error(localized('gpsAlways'));
    const account=(await auth?.auth.getSession())?.data.session?.user.id;
    if(!account)throw Error(localized('gpsLogin'));
    const {lease}=await request<{lease:string}>('drivers/me/tracking',{action:'start'});
    try {
      await SecureStore.setItemAsync(key,JSON.stringify({account,lease}));
      await Location.startLocationUpdatesAsync(task,{
        accuracy:Location.Accuracy.High,timeInterval:5000,distanceInterval:0,
        deferredUpdatesInterval:0, deferredUpdatesDistance:0,
        foregroundService:{notificationTitle:localized('gpsTitle'),
          notificationBody:localized('gpsBody'),
          notificationColor:'#104b41',killServiceOnDestroy:true},
      });
    } catch(error) {
      await SecureStore.deleteItemAsync(key);
      await request('drivers/me/tracking',{action:'stop',lease}).catch(()=>{});
      throw error;
    }
    return {account,lease};
  });
  // Don't hold the tracking queue while waiting for a satellite fix.
  void refreshPosition(tracking).catch(()=>{});
}

async function publish(point:FreshPoint,expected?:Tracking){
  return serialize(async()=>{
    const state=await saved();
    if(!state || (expected && (state.account!==expected.account||state.lease!==expected.lease)))return;
    const account=(await auth?.auth.getSession())?.data.session?.user.id;
    if(account!==state.account){
      await SecureStore.deleteItemAsync(key);
      if(await Location.hasStartedLocationUpdatesAsync(task))await Location.stopLocationUpdatesAsync(task);
      return;
    }
    if(Date.now()-point.capturedAt>25000)return;
    await request('drivers/me/tracking',{action:'fix',lease:state.lease,point});
  });
}

export async function refreshPosition(expected?:Tracking){
  const state=expected??await saved();
  if(!state)return;
  const point=await freshPosition(6000);
  if(point)await publish(point,state);
}

TaskManager.defineTask<{locations:Location.LocationObject[]}>(task,async({data,error})=>{
  if(error||!data?.locations?.length)return;
  const now=Date.now();
  let latest:FreshPoint|undefined;
  for(const reading of data.locations){
    const point=asPoint(reading,now);
    if(point&&(!latest||point.capturedAt>latest.capturedAt))latest=point;
  }
  if(latest)await publish(latest).catch(()=>{});
});
export async function serverTracking() {
  return request<{online:boolean;sharing:boolean;active:boolean;offerResumeAt?:string|null;releaseCase?:import("./ReleaseReview").ReleaseCase|null}>('drivers/me/tracking');
}
