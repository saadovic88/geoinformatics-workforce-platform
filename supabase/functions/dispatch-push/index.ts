// Supabase Edge Function: securely delivers an already-authorised in-app
// notification to every registered device of its recipient.
// Secrets required in Supabase: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
// VAPID_SUBJECT (for example mailto:it@geoinformatics.com).
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: corsHeaders });

  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY');
  const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY');
  const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:it@geoinformatics.com';
  if (!vapidPublicKey || !vapidPrivateKey) {
    return Response.json({ delivered: false, reason: 'Push is not configured.' }, { status: 503, headers: corsHeaders });
  }

  const { notificationId, deliveryToken } = await request.json().catch(() => ({}));
  if (typeof notificationId !== 'string' || notificationId.length > 300) return new Response('Invalid notification', { status: 400, headers: corsHeaders });
  const admin = createClient(url, serviceRoleKey);
  const { data: document, error: documentError } = await admin.from('company_data_documents')
    .select('payload').eq('kind','notification').eq('document_id',notificationId).eq('is_archived',false).maybeSingle();
  if (documentError || !document) return new Response('Notification not found', { status: 404, headers: corsHeaders });
  const notification = document.payload as Record<string, unknown>;
  if (typeof deliveryToken !== 'string') {
    // Compatibility for old clients: they may request delivery, but only the
    // database's authenticated outbox can actually perform it.
    const callerClient = createClient(url, anonKey, { global: { headers: { Authorization: request.headers.get('Authorization') || '' } } });
    const { data: { user } } = await callerClient.auth.getUser();
    if (!user || notification.createdBy !== user.id) return new Response('Unauthorized', {status:401,headers:corsHeaders});
    return Response.json({queued:true}, {headers:corsHeaders});
  }
  const { data: claim, error: claimError } = await admin.from('push_delivery_outbox')
    .update({state:'processing',updated_at:new Date().toISOString()})
    .eq('notification_id',notificationId).eq('delivery_token',deliveryToken).eq('state','pending')
    .select('notification_id').maybeSingle();
  if (claimError) return new Response('Delivery unavailable',{status:503,headers:corsHeaders});
  if (!claim) return Response.json({claimed:false},{headers:corsHeaders});
  const finish = async (state:string) => { const {error}=await admin.from('push_delivery_outbox')
    .update({state,updated_at:new Date().toISOString()}).eq('notification_id',notificationId).eq('delivery_token',deliveryToken);
    if(error) throw error;
  };
  let subscriptionsQuery = admin.from('push_subscriptions').select('id, endpoint, subscription');
  subscriptionsQuery = notification.userId === 'all'
    ? subscriptionsQuery
    : subscriptionsQuery.eq('user_id', notification.userId as string);
  const { data: subscriptions, error: subscriptionsError } = await subscriptionsQuery;
  if (subscriptionsError) { await finish('failed'); return Response.json({ delivered: false, reason: 'Could not load device subscriptions.' }, { status: 500, headers: corsHeaders }); }
  if (!subscriptions?.length) { await finish('no_devices'); return Response.json({ delivered: true, sent: 0 }, { headers: corsHeaders }); }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  const payload = JSON.stringify({
    title: notification.titleEn || 'Geoinformatics',
    body: String(notification.messageEn || '').slice(0, 240),
    titleAr: notification.titleAr || '',
    bodyAr: String(notification.messageAr || '').slice(0, 240),
    actionUrl: notification.actionUrl || '/',
    notificationId,
  });
  const {data:receipts,error:receiptError}=await admin.from('push_delivery_receipts').select('subscription_id').eq('notification_id',notificationId);
  if(receiptError){await finish('failed');return new Response('Receipts unavailable',{status:503,headers:corsHeaders});}
  const done=new Set((receipts||[]).map(r=>r.subscription_id));
  const targets=subscriptions.filter(entry=>!done.has(entry.id));
  let failed=0, sent=0;
  await Promise.all(targets.map(async entry=>{
    let status='delivered';
    try { await webpush.sendNotification(entry.subscription as webpush.PushSubscription,payload,{TTL:43200}); sent++; }
    catch(error){const code=(error as {statusCode?:number}).statusCode;if(code===404||code===410)status='expired';else{failed++;return;}}
    const {error}=await admin.from('push_delivery_receipts').upsert({notification_id:notificationId,subscription_id:entry.id,status},{onConflict:'notification_id,subscription_id'});
    if(error)failed++;
  }));
  await finish(failed?'failed':'delivered');
  return Response.json({delivered:failed===0,sent,failed},{status:failed?502:200,headers:corsHeaders});
});
