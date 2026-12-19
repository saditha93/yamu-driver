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
  return serialize(async()=>{
    const foreground=await Location.requestForegroundPermissionsAsync();
    if(!foreground.granted)throw Error('Allow precise location to go online.');
    const background=await Location.requestBackgroundPermissionsAsync();
    if(!background.granted)throw Error('Choose Allow all the time in Android location settings.');
    const account=(await auth?.auth.getSession())?.data.session?.user.id;
    if(!account)throw Error('Sign in again.');
    const {lease}=await request<{lease:string}>('drivers/me/tracking',{action:'start'});
    try {
      await SecureStore.setItemAsync(key,JSON.stringify({account,lease}));
      await Location.startLocationUpdatesAsync(task,{
        accuracy:Location.Accuracy.High,timeInterval:5000,distanceInterval:0,
        deferredUpdatesInterval:0, deferredUpdatesDistance:0,
        foregroundService:{notificationTitle:'Yamu Driver is online',
          notificationBody:'Location sharing is active. Open Driver to go offline.',
          notificationColor:'#104b41',killServiceOnDestroy:true},
      });
    } catch(error) {
      await SecureStore.deleteItemAsync(key);
      await request('drivers/me/tracking',{action:'stop',lease}).catch(()=>{});
      throw error;
    }
  });
}
TaskManager.defineTask<{locations:Location.LocationObject[]}>(task,async({data,error})=>{
  if(error || !data?.locations?.length)return;
  const fix=data.locations.reduce((a,b)=>a.timestamp>b.timestamp?a:b);
  if(fix.coords.accuracy==null || fix.coords.accuracy>100 || Date.now()-fix.timestamp>25000)return;
  await serialize(async()=>{
    const state=await saved();
    if(!state)return;
    const account=(await auth?.auth.getSession())?.data.session?.user.id;
    if(account!==state.account) {
      await SecureStore.deleteItemAsync(key);
      if(await Location.hasStartedLocationUpdatesAsync(task))await Location.stopLocationUpdatesAsync(task);
      return;
    }
    try {
      await request('drivers/me/tracking',{action:'fix',lease:state.lease,point:{
        latitude:fix.coords.latitude,longitude:fix.coords.longitude,capturedAt:Math.round(fix.timestamp)
      }});
    } catch {
      // The server expires the last fix even if connectivity is lost.
    }
  });
});
export async function serverTracking() {
  return request<{online:boolean;sharing:boolean;active:boolean}>('drivers/me/tracking');
}
