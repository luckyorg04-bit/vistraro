const worker = "self.addEventListener(\"push\",event=>{let data={title:\"Vistraro — Your turn\",body:\"The doctor is ready. Please proceed to the clinic.\",url:\"/\",tag:\"vistraro-turn\"};try{data={...data,...event.data.json()}}catch{};event.waitUntil((async()=>{const payload={type:\"VISTRARO_TOKEN_CALLED\",title:data.title,body:data.body,token_number:data.token_number||null,appointment_id:data.appointment_id||null};const windows=await self.clients.matchAll({type:\"window\",includeUncontrolled:true});for(const client of windows){try{client.postMessage(payload)}catch{}}await self.registration.showNotification(data.title,{body:data.body,icon:\"/vistraro-icon.svg\",badge:\"/vistraro-icon.svg\",tag:(data.tag||\"vistraro-turn\")+\"-\"+Date.now(),renotify:true,requireInteraction:true,silent:false,vibrate:[500,220,500,220,500,250,900,350,900,350,1200],timestamp:Date.now(),data:{url:data.url||\"/\",token_number:data.token_number||null}})})());});\nself.addEventListener(\"notificationclick\",event=>{event.notification.close();const target=new URL(event.notification.data?.url||\"/\",self.location.origin).href;event.waitUntil(clients.matchAll({type:\"window\",includeUncontrolled:true}).then(list=>{for(const client of list){if(\"focus\" in client)return client.focus().then(()=>client.navigate(target));}return clients.openWindow(target)}));});\nself.addEventListener(\"install\",()=>self.skipWaiting());\nself.addEventListener(\"activate\",event=>event.waitUntil(self.clients.claim()));";

export const dynamic = "force-static";

export async function GET() {
  return new Response(worker, {
    status: 200,
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Service-Worker-Allowed": "/",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
