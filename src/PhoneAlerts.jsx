import React, {useEffect, useState} from 'react';
import {publicKey} from '../supabase/functions/_shared/push-key.js';

const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isAppleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installFirst = isAppleMobile && !matchMedia('(display-mode: standalone)').matches && !navigator.standalone;

export async function disablePush(db) {
  if (!supported) return;
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  const {error} = await db.rpc('jf_push_device',{action:'remove',endpoint_url:subscription.endpoint});
  const removed = await subscription.unsubscribe();
  if (error && !removed) throw new Error('Could not disconnect phone alerts.');
}

export default function PhoneAlerts({db,hasPrefs}) {
  const [enabled,setEnabled] = useState(false);
  const [ready,setReady] = useState(false);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  useEffect(() => {
    let active = true;
    async function check() {
      if (supported && !installFirst) {
        await navigator.serviceWorker.register('/push-worker.js');
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          const {data,error} = await db.rpc('jf_push_device',{action:'status',endpoint_url:sub.endpoint});
          if (error) throw error;
          if (active) setEnabled(data === true);
        }
      }
      if (active) setReady(true);
    }
    check().catch(()=>{if(active) setMessage('Could not load notification settings. Refresh to retry.');});
    return ()=>{active=false;};
  },[db]);

  async function toggle() {
    setMessage('');
    if (installFirst) {setMessage('On iOS 16.4 or later, tap Share → Add to Home Screen. Open Firststep from that icon to enable alerts.');return;}
    if (!supported) {setMessage('Open this site in a browser that supports Web Push.');return;}
    setBusy(true);
    try {
      if (enabled) {
        await disablePush(db);
        setEnabled(false);
      } else {
        if (!hasPrefs) throw new Error('Choose your career fields and levels in Job preferences first.');
        if (await Notification.requestPermission() !== 'granted') throw new Error('Allow notifications in your browser or phone settings, then try again.');
        const reg = await navigator.serviceWorker.ready;
        const old = await reg.pushManager.getSubscription();
        if (old) await old.unsubscribe();
        const sub = await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:publicKey});
        const {keys} = sub.toJSON();
        const {data,error} = await db.rpc('jf_push_device',{action:'enable',endpoint_url:sub.endpoint,key_p256dh:keys.p256dh,key_auth:keys.auth});
        if (error || !data) {await sub.unsubscribe();throw new Error('Could not register this device for alerts. Try again.');}
        setEnabled(true);
        setMessage('This device will receive alerts for new jobs matching your preferences.');
      }
    } catch(e) {setMessage(e.message);}
    finally {setBusy(false);}
  }
  return <div className="phone-alerts"><button className="account" disabled={!ready || busy} aria-pressed={enabled} onClick={toggle}>
    {busy?'Updating…':enabled?'Turn off phone alerts':'Enable phone alerts'}
  </button>{message && <small role="status">{message}</small>}</div>;
}
