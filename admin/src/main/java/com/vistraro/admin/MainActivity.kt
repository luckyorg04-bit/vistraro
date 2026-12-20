package com.vistraro.admin

// Release rebuild checkpoint: Super Admin APK with manual doctor settlement review.

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import android.app.Activity
import android.content.Context
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

private val BG=Color(0xFFF0F5FF)
private val PANEL=Color(0xFFFFFFFF)
private val INK=Color(0xFF10264A)
private val MUTED=Color(0xFF647A98)
private val TEAL=Color(0xFF0866E8)
private val NAVY=Color(0xFF092B67)
private val GRID=Color(0xFFD7E5FA)
private val ALERT=Color(0xFFFFB454)

class MainActivity:ComponentActivity(){
 override fun onCreate(savedInstanceState:Bundle?){super.onCreate(savedInstanceState);if(Build.VERSION.SDK_INT>=33&&ContextCompat.checkSelfPermission(this,Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS),4102)};setContent{AdminApp(this)}}
}

private data class Doctor(val id:String,val name:String,val specialty:String,val status:String,val phone:String,val city:String,val consultationFeePaise:Int)
private data class Document(val type:String,val name:String,val url:String?)
private data class Detail(val doctor:JsonObject,val clinics:JsonArray,val documents:List<Document>,val schedules:JsonArray,val holidays:JsonArray,val doctorFeeMode:String,val doctorFeeValue:String)

private class AdminApi(private val ctx:Context){
 private val prefs=ctx.getSharedPreferences("vistraro_admin",Context.MODE_PRIVATE)
 private val http=OkHttpClient.Builder().connectTimeout(20,TimeUnit.SECONDS).readTimeout(30,TimeUnit.SECONDS).build()
 private val base=BuildConfig.SUPABASE_URL.trimEnd('/')
 private val key=BuildConfig.SUPABASE_PUBLISHABLE_KEY
 private var access:String?=prefs.getString("access",null)
 fun isLogged()=access!=null
 fun logout(){access=null;prefs.edit().clear().apply()}
 private suspend fun performRequest(path:String,method:String,body:String?,prefer:String?):Pair<Int,String> = withContext(Dispatchers.IO){
  val b=Request.Builder().url(base+"/"+path).header("apikey",key).header("Accept","application/json")
  access?.let{b.header("Authorization","Bearer "+it)}
  if(prefer!=null)b.header("Prefer",prefer)
  val payload=body?.toRequestBody("application/json".toMediaType())
  when(method){"POST"->b.post(payload?: "{}".toRequestBody("application/json".toMediaType()));"PATCH"->b.patch(payload?: "{}".toRequestBody("application/json".toMediaType()));else->b.get()}
  http.newCall(b.build()).execute().use{it.code to (it.body?.string()?: "")}
 }
 private suspend fun refreshSession():Boolean{
  val refresh=prefs.getString("refresh",null)?:return false
  val payload=JsonObject().apply{addProperty("refresh_token",refresh)}
  val(c,raw)=withContext(Dispatchers.IO){
   val b=Request.Builder().url(base+"/auth/v1/token?grant_type=refresh_token").header("apikey",key).header("Content-Type","application/json").post(payload.toString().toRequestBody("application/json".toMediaType()))
   http.newCall(b.build()).execute().use{it.code to (it.body?.string()?: "")}
  }
  if(c !in 200..299)return false
  return try{val o=JsonParser.parseString(raw).asJsonObject;access=o.get("access_token").asString;prefs.edit().putString("access",access).putString("refresh",o.get("refresh_token")?.asString?:refresh).apply();true}catch(_:Throwable){false}
 }
 private suspend fun request(path:String,method:String="GET",body:String?=null,prefer:String?=null):Pair<Int,String>{
  val first=performRequest(path,method,body,prefer)
  if(first.first==401&&!path.startsWith("auth/v1/")){
   if(refreshSession()){
    val retried=performRequest(path,method,body,prefer)
    if(retried.first==401){logout()}
    return retried
   }
   logout()
  }
  return first
 }
 private fun message(raw:String,fallback:String)=try{val o=JsonParser.parseString(raw).asJsonObject;o.get("message")?.asString?:o.get("msg")?.asString?:o.get("error_description")?.asString?:fallback}catch(_:Throwable){fallback}
 suspend fun login(email:String,password:String){
  val body=JsonObject().apply{addProperty("email",email.trim());addProperty("password",password)}
  val(c,raw)=request("auth/v1/token?grant_type=password","POST",body.toString())
  if(c !in 200..299)throw Exception(message(raw,"Admin sign-in failed"))
  val session=JsonParser.parseString(raw).asJsonObject
  val token=session.get("access_token")?.asString?:throw Exception("No session returned")
  access=token;prefs.edit().putString("access",token).putString("refresh",session.get("refresh_token")?.asString).apply()
  val(rc,rr)=request("rest/v1/rpc/is_vistraro_super_admin","POST","{}")
  if(rc !in 200..299||rr.trim()!="true"){logout();throw Exception("This account is not authorized as Vistraro Super Admin.")}
 }
 suspend fun doctors():List<Doctor>{
  val(c,raw)=request("rest/v1/doctors?select=id,full_name,specialty,status,phone,city,consultation_fee_paise&order=created_at.desc&limit=200")
  if(c !in 200..299)throw Exception(message(raw,"Unable to load doctors"))
  return JsonParser.parseString(raw).asJsonArray.map{val o=it.asJsonObject;Doctor(o.str("id"),o.str("full_name"),o.str("specialty"),o.str("status"),o.str("phone"),o.str("city"),o.get("consultation_fee_paise")?.asInt?:0)}
 }
 suspend fun detail(id:String):Detail{
  val(c,raw)=request("rest/v1/doctors?select=*&id=eq.$id&limit=1")
  if(c !in 200..299)throw Exception(message(raw,"Doctor profile unavailable"))
  val d=JsonParser.parseString(raw).asJsonArray.firstOrNull()?.asJsonObject?:throw Exception("Doctor not found")
  val(cc,cr)=request("rest/v1/clinics?select=*&doctor_id=eq.$id")
  if(cc !in 200..299)throw Exception(message(cr,"Clinic details unavailable"))
  val(sc,sr)=request("rest/v1/doctor_schedules?select=*&doctor_id=eq.$id&order=weekday.asc")
  if(sc !in 200..299)throw Exception(message(sr,"Schedule details unavailable"))
  val(hc,hr)=request("rest/v1/doctor_holidays?select=*&doctor_id=eq.$id&order=holiday_date.asc")
  if(hc !in 200..299)throw Exception(message(hr,"Clinic holidays unavailable"))
  val(dc,dr)=request("rest/v1/doctor_documents?select=id,document_type,storage_path,original_file_name,review_status&doctor_id=eq.$id")
  if(dc !in 200..299)throw Exception(message(dr,"Verification documents unavailable"))
  val docs=JsonParser.parseString(dr).asJsonArray.map{doc->
   val o=doc.asJsonObject
   val path=o.str("storage_path").split("/").joinToString("/") { URLEncoder.encode(it,"UTF-8") }
   val(sc2,sr2)=request("storage/v1/object/sign/doctor-verification/$path","POST","""{"expiresIn":300}""")
   val signed=if(sc2 in 200..299)try{val v=JsonParser.parseString(sr2).asJsonObject.get("signedURL").asString;base+"/storage/v1"+v.removePrefix("/storage/v1")}catch(_:Throwable){null}else null
   Document(o.str("document_type"),o.str("original_file_name"),signed)
  }
  val feeMode=if((d.get("consultation_fee_paise")?.asInt?:0)>0)"percentage" else "fixed"
  val(frc,frr)=request("rest/v1/platform_fee_rules?select=fee_mode,percentage_basis_points,fixed_fee_paise&doctor_id=eq.$id&fee_mode=eq.$feeMode&is_active=eq.true&order=effective_from.desc&limit=1")
  if(frc !in 200..299)throw Exception(message(frr,"Doctor platform fee could not be loaded"))
  val feeRule=JsonParser.parseString(frr).asJsonArray.firstOrNull()?.asJsonObject
  val feeValue=if(feeRule==null)"" else if(feeMode=="percentage")((feeRule.get("percentage_basis_points")?.asInt?:0)/100.0).toString() else ((feeRule.get("fixed_fee_paise")?.asInt?:0)/100.0).toString()
  return Detail(d,JsonParser.parseString(cr).asJsonArray,docs,JsonParser.parseString(sr).asJsonArray,JsonParser.parseString(hr).asJsonArray,feeMode,feeValue)
 }
 suspend fun setDoctorStatus(id:String,status:String){
  val(c,raw)=request("rest/v1/doctors?id=eq.$id","PATCH",JsonObject().apply{addProperty("status",status);if(status=="rejected")addProperty("rejection_reason","Application rejected by platform administrator.")else add("rejection_reason",null)}.toString())
  if(c !in 200..299)throw Exception(message(raw,"Doctor status update failed"))
 }
 suspend fun appointments():JsonArray{
  val(c,raw)=request("rest/v1/appointments?select=id,booking_code,starts_at,service_date,status,token_number,patient_name_snapshot,patient_phone_snapshot,consultation_fee_paise,booking_fee_paise,doctor_id,doctors(full_name)&order=service_date.desc,token_number.asc&limit=1000")
  if(c !in 200..299)throw Exception(message(raw,"Unable to load appointments"))
  return JsonParser.parseString(raw).asJsonArray
 }
 suspend fun payments():JsonArray{
  val(c,raw)=request("rest/v1/payments?select=id,provider_order_id,provider_payment_id,status,amount_paise&order=created_at.desc&limit=200")
  if(c !in 200..299)throw Exception(message(raw,"Unable to load payment records"))
  return JsonParser.parseString(raw).asJsonArray
 }
 suspend fun doctorSettlements():JsonArray{
  val(c,raw)=request("rest/v1/doctor_settlement_requests?select=id,doctor_id,amount_paise,status,payout_details_snapshot,payment_reference,admin_note,receipt_path,requested_at,doctors(full_name,phone,email)&order=requested_at.desc&limit=200")
  if(c !in 200..299)throw Exception(message(raw,"Unable to load doctor settlement requests"))
  val rows=JsonParser.parseString(raw).asJsonArray
  for(row in rows){val o=row.asJsonObject;val path=o.str("receipt_path");if(path.isNotBlank()){val encoded=path.split("/").joinToString("/") { Uri.encode(it) };val(sc,sr)=request("storage/v1/object/sign/doctor-settlement-receipts/"+encoded,"POST","""{"expiresIn":300}""");if(sc in 200..299){try{val signed=JsonParser.parseString(sr).asJsonObject.get("signedURL").asString;o.addProperty("receipt_url",base+"/storage/v1"+signed.removePrefix("/storage/v1"))}catch(_:Throwable){}}}}
  return rows
 }
 suspend fun uploadSettlementReceipt(id:String,uri:Uri){
  val mime=ctx.contentResolver.getType(uri)?:throw Exception("Receipt image type unavailable")
  val ext=when(mime){"image/jpeg"->"jpg";"image/png"->"png";"image/webp"->"webp";else->throw Exception("Choose JPG, PNG or WebP receipt image")}
  val bytes=withContext(Dispatchers.IO){ctx.contentResolver.openInputStream(uri)?.use{it.readBytes()}?:throw Exception("Could not read receipt image")}
  if(bytes.isEmpty()||bytes.size>5*1024*1024)throw Exception("Receipt image must be 5 MB or smaller")
  val path=id+"/receipt-"+System.currentTimeMillis()+"."+ext
  val(c,raw)=withContext(Dispatchers.IO){
   val encoded=path.split("/").joinToString("/") { Uri.encode(it) }
   val b=Request.Builder().url(base+"/storage/v1/object/doctor-settlement-receipts/"+encoded).header("apikey",key).header("Authorization","Bearer "+access).header("Content-Type",mime).header("x-upsert","true").post(bytes.toRequestBody(mime.toMediaType()))
   http.newCall(b.build()).execute().use{it.code to (it.body?.string()?: "")}
  }
  if(c !in 200..299)throw Exception(message(raw,"Receipt upload failed"))
  val body=JsonObject().apply{addProperty("p_request_id",id);addProperty("p_receipt_path",path)}
  val(rc,rr)=request("rest/v1/rpc/admin_set_settlement_receipt_path","POST",body.toString())
  if(rc !in 200..299)throw Exception(message(rr,"Receipt record could not be saved"))
 }
 suspend fun processDoctorSettlement(id:String,status:String,reference:String="",note:String=""){
  val body=JsonObject().apply{addProperty("p_request_id",id);addProperty("p_status",status);addProperty("p_payment_reference",reference.takeIf{it.isNotBlank()});addProperty("p_admin_note",note.takeIf{it.isNotBlank()})}
  val(c,raw)=request("rest/v1/rpc/admin_process_doctor_settlement","POST",body.toString())
  if(c !in 200..299)throw Exception(message(raw,"Doctor settlement update failed"))
 }
 suspend fun bookingFee():Int{
  val(c,raw)=request("rest/v1/rpc/get_admin_booking_fee","POST","{}")
  if(c !in 200..299)throw Exception(message(raw,"Unable to load platform fee"))
  return JsonParser.parseString(raw).asInt
 }
 suspend fun saveFee(paise:Int){
  val(c,raw)=request("rest/v1/rpc/admin_set_booking_fee","POST",JsonObject().apply{addProperty("p_fee_paise",paise)}.toString())
  if(c !in 200..299)throw Exception(message(raw,"Unable to update platform fee"))
 }
 suspend fun setDoctorPlatformFee(doctorId:String,mode:String,value:Double){
  val body=JsonObject().apply{addProperty("p_doctor_id",doctorId);addProperty("p_fee_mode",mode);addProperty("p_fee_value",value)}
  val(c,raw)=request("rest/v1/rpc/admin_set_doctor_fee","POST",body.toString())
  if(c !in 200..299)throw Exception(message(raw,"Unable to update doctor platform fee"))
 }
}
private fun JsonObject.str(k:String)=get(k)?.takeUnless{it.isJsonNull}?.asString.orEmpty()
private fun JsonArray.elements()=(0 until size()).map{get(it)}
private fun label(s:String)=s.replace("_"," ").replaceFirstChar{it.uppercase()}

@Composable private fun AdminApp(ctx:Context){
 val api=remember{AdminApi(ctx)};val scope=rememberCoroutineScope()
 var logged by remember{mutableStateOf(api.isLogged())};var email by remember{mutableStateOf("")};var password by remember{mutableStateOf("")}
 var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var note by remember{mutableStateOf("")}
 var tab by remember{mutableStateOf("Overview")};var lastBackAt by remember{mutableLongStateOf(0L)};var doctors by remember{mutableStateOf(emptyList<Doctor>())};var appointments by remember{mutableStateOf(JsonArray())};var payments by remember{mutableStateOf(JsonArray())};var doctorSettlements by remember{mutableStateOf(JsonArray())};var settlementRefs by remember{mutableStateOf<Map<String,String>>(emptyMap())};var receiptForSettlement by remember{mutableStateOf("")}
 var fee by remember{mutableIntStateOf(0)};var feeInput by remember{mutableStateOf("0")};var selected by remember{mutableStateOf<Detail?>(null)};var appointmentDate by remember{mutableStateOf("")};var appointmentDoctor by remember{mutableStateOf("")}
 fun run(block:suspend()->Unit){scope.launch{busy=true;error="";note="";try{block()}catch(t:Throwable){error=t.message?: "Request failed"}finally{busy=false}}}
 val receiptPicker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->if(uri!=null&&receiptForSettlement.isNotBlank()){scope.launch{busy=true;error="";try{api.uploadSettlementReceipt(receiptForSettlement,uri);doctorSettlements=api.doctorSettlements();note="Settlement receipt uploaded.";receiptForSettlement=""}catch(t:Throwable){error=t.message?:"Receipt upload failed"}finally{busy=false}}}}
 fun refresh(silent:Boolean=false){scope.launch{
  if(!silent){busy=true;error="";note=""}
  val failures=mutableListOf<String>()
  try{doctors=api.doctors()}catch(t:Throwable){failures.add("Doctors: "+(t.message?: "load failed"))}
  try{appointments=api.appointments()}catch(t:Throwable){failures.add("Appointments: "+(t.message?: "load failed"))}
  try{payments=api.payments()}catch(t:Throwable){failures.add("Payments: "+(t.message?: "load failed"))}
  try{doctorSettlements=api.doctorSettlements()}catch(t:Throwable){failures.add("Doctor settlements: "+(t.message?: "load failed"))}
  try{val latestFee=api.bookingFee();val oldFee=fee;fee=latestFee;val oldDraft=oldFee/100.0;if(!silent||feeInput.toDoubleOrNull()==oldDraft)feeInput=(latestFee/100.0).toString()}catch(t:Throwable){failures.add("Platform fee: "+(t.message?: "load failed"))}
  if(!api.isLogged()){logged=false;selected=null;error="Admin session expired or was revoked. Sign in with the newly created Super Admin account.";if(!silent)busy=false;return@launch}
  error=if(failures.isEmpty())"" else failures.joinToString("\n")
  if(!silent&&failures.isEmpty())note="All admin datasets are up to date."
  if(!silent)busy=false
 }}

 BackHandler(enabled=logged){if(selected!=null){selected=null}else if(tab!="Overview"){tab="Overview"}else{val now=SystemClock.elapsedRealtime();if(now-lastBackAt<2000L){(ctx as? Activity)?.finish()}else{lastBackAt=now;Toast.makeText(ctx,"Press back again to exit Vistraro Admin",Toast.LENGTH_SHORT).show()}}}
 LaunchedEffect(logged){if(logged){refresh(true);while(true){delay(5000);refresh(true)}}}
 MaterialTheme(colorScheme=lightColorScheme(primary=TEAL,secondary=NAVY,background=BG,surface=PANEL,onSurface=INK)){
  Surface(Modifier.fillMaxSize(),color=BG){
   if(!logged){
    Column(Modifier.fillMaxSize().padding(24.dp),verticalArrangement=Arrangement.Center){
     Text("VISTRARO // ROOT ACCESS",fontSize=27.sp,fontWeight=FontWeight.Black,color=TEAL)
     Text("SECURE CONTROL NODE  ·  AUTHENTICATED ACCESS",fontSize=10.sp,letterSpacing=1.4.sp,color=MUTED)
     Spacer(Modifier.height(24.dp))
     Card(colors=CardDefaults.cardColors(containerColor=PANEL),shape=RoundedCornerShape(18.dp)){
      Column(Modifier.padding(20.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
       Text("IDENTITY VERIFICATION",fontSize=18.sp,fontWeight=FontWeight.Bold,color=TEAL)
       OutlinedTextField(email,{email=it},label={Text("Admin email")},singleLine=true,modifier=Modifier.fillMaxWidth(),keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Email))
       OutlinedTextField(password,{password=it},label={Text("Password")},singleLine=true,modifier=Modifier.fillMaxWidth(),visualTransformation=PasswordVisualTransformation())
       Button(onClick={run{api.login(email,password);logged=true}},enabled=!busy&&email.contains("@")&&password.isNotBlank(),modifier=Modifier.fillMaxWidth()){Text(if(busy)"SIGNING IN…" else "SIGN IN")}
      }
     }
     if(error.isNotBlank())Text(error,color=Color.Red,modifier=Modifier.padding(top=12.dp))
     Text("RESTRICTED NETWORK // AUTHORIZED SUPER ADMIN ONLY",color=MUTED,fontSize=10.sp,modifier=Modifier.padding(top=14.dp))
    }
   }else{
    Column(Modifier.fillMaxSize()){
     Row(Modifier.fillMaxWidth().background(NAVY).padding(horizontal=16.dp,vertical=13.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween){
      Column{Text("VISTRARO",color=TEAL,fontWeight=FontWeight.Black,fontSize=21.sp,letterSpacing=2.sp);Text("ROOT CONSOLE  /  ${tab.uppercase()}",color=MUTED,fontSize=9.sp,letterSpacing=1.2.sp)}
      Row(verticalAlignment=Alignment.CenterVertically){Text("● LIVE",color=TEAL,fontSize=10.sp,fontWeight=FontWeight.Bold)}
     }
     Row(Modifier.fillMaxWidth().padding(horizontal=14.dp,vertical=9.dp),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
      Text("SYSTEM STATUS  /  ENCRYPTED SESSION",color=MUTED,fontSize=9.sp,letterSpacing=1.sp)
      TextButton(onClick={refresh()},enabled=!busy){Text(if(busy)"SYNCING…" else "↻ SYNC",color=TEAL,fontSize=10.sp)}
     }
     if(error.isNotBlank())Text(error,color=Color(0xFFB42318),modifier=Modifier.padding(horizontal=16.dp))
     if(note.isNotBlank())Text(note,color=TEAL,modifier=Modifier.padding(horizontal=16.dp))
     when(tab){
      "Overview"->LazyColumn(Modifier.weight(1f).padding(horizontal=14.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
       val pendingSettlements=doctorSettlements.elements().map{it.asJsonObject}.filter{it.str("status") in listOf("requested","processing")}
       val pendingSettlementCount=pendingSettlements.size
       if(pendingSettlementCount>0)item{val first=pendingSettlements.first();val payout=try{first.getAsJsonObject("payout_details_snapshot")}catch(_:Throwable){JsonObject()};val payoutLine=if(payout.str("payout_method")=="bank")"Bank: "+payout.str("bank_name")+" · A/C: "+payout.str("bank_account_number")+" · IFSC: "+payout.str("ifsc_code") else "UPI: "+payout.str("upi_vpa");val doctor=try{first.getAsJsonObject("doctors")}catch(_:Throwable){JsonObject()};val amount=(first.get("amount_paise")?.asLong?:0L)/100.0;Card(colors=CardDefaults.cardColors(containerColor=Color(0xFFFFF3E0)),shape=RoundedCornerShape(14.dp)){Column(Modifier.fillMaxWidth().padding(14.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){Text("URGENT · $pendingSettlementCount DOCTOR SETTLEMENT REQUEST(S)",color=Color(0xFF9A4B00),fontWeight=FontWeight.Black,fontSize=12.sp);Text(doctor.str("full_name")+" · ₹"+amount,color=Color(0xFF7A4A20),fontWeight=FontWeight.Bold,fontSize=11.sp);Text("Manual transfer required. "+payoutLine,color=Color(0xFF7A4A20),fontSize=10.sp);Button(onClick={tab="Doctor Settlements"},colors=ButtonDefaults.buttonColors(containerColor=Color(0xFF9A4B00))){Text("OPEN SETTLEMENTS")}}}}
       item{Column(Modifier.fillMaxWidth().background(PANEL, RoundedCornerShape(16.dp)).padding(16.dp)){Text("COMMAND CENTER  /  OVERVIEW",color=TEAL,fontSize=10.sp,letterSpacing=1.8.sp,fontWeight=FontWeight.Bold);Text("Platform at a glance",fontSize=23.sp,fontWeight=FontWeight.Black,color=INK);Text("Live records from Vistraro control plane",fontSize=11.sp,color=MUTED);Spacer(Modifier.height(10.dp));Row(verticalAlignment=Alignment.CenterVertically){Text("●",color=TEAL);Text("  SECURE SESSION ACTIVE",color=TEAL,fontSize=10.sp,fontWeight=FontWeight.Bold);Spacer(Modifier.weight(1f));Text(if(busy)"SYNCING" else "CONNECTED",color=MUTED,fontSize=9.sp)}}}
       item{Row(horizontalArrangement=Arrangement.spacedBy(9.dp)){Metric("DOCTORS",doctors.size.toString(),Modifier.weight(1f));Metric("PENDING REVIEW",doctors.count{it.status=="pending"}.toString(),Modifier.weight(1f))}}
       item{Row(horizontalArrangement=Arrangement.spacedBy(9.dp)){Metric("APPOINTMENTS",appointments.size().toString(),Modifier.weight(1f));Metric("BOOKING FEE","₹"+(fee/100.0),Modifier.weight(1f))}}
       item{Text("QUICK OPERATIONS",color=TEAL,fontWeight=FontWeight.Bold,fontSize=10.sp,letterSpacing=1.6.sp)}
       item{ConsoleAction("01","DOCTOR VERIFICATION","Review applications, credentials and documents","OPEN MODULE"){tab="Doctors";selected=null}}
       item{ConsoleAction("02","APPOINTMENT MONITOR","Inspect platform bookings and current statuses","OPEN MODULE"){tab="Appointments";selected=null}}
       item{ConsoleAction("03","PAYMENT MONITOR","Review patient Cashfree payments and platform fees","OPEN MODULE"){tab="Payments";selected=null}}
       item{ConsoleAction("05","DOCTOR SETTLEMENTS","URGENT · Manual payout requests waiting for transfer","OPEN MODULE"){tab="Doctor Settlements";selected=null}}
       item{ConsoleAction("06","PLATFORM CONFIGURATION","Control booking fee and core settings","OPEN MODULE"){tab="Settings";selected=null}}
       item{Text("LIVE DATA ONLY  ·  NO SIMULATED METRICS",color=MUTED,fontSize=9.sp,letterSpacing=1.sp,modifier=Modifier.padding(vertical=8.dp))}
      }
      "Doctors"->LazyColumn(Modifier.weight(1f).padding(horizontal=14.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
       item{Text("DOCTOR ACCESS CONTROL",fontSize=21.sp,fontWeight=FontWeight.Black,color=TEAL);Text("Select an application to inspect profile, credentials and uploaded proof.",fontSize=11.sp,color=MUTED)}
       items(doctors){d->Card(Modifier.fillMaxWidth().clickable{run{selected=api.detail(d.id)}},colors=CardDefaults.cardColors(containerColor=PANEL),shape=RoundedCornerShape(12.dp)){Column(Modifier.padding(14.dp)){Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween){Text(d.name,fontWeight=FontWeight.Bold,color=INK);Text(label(d.status),color=if(d.status=="pending")Color(0xFFB7791F) else TEAL,fontSize=10.sp)};Text(d.specialty+" · "+d.city,color=MUTED,fontSize=11.sp);Text(d.phone,color=MUTED,fontSize=11.sp);Text("Consultation fee: ₹"+(d.consultationFeePaise/100.0),color=TEAL,fontSize=12.sp,fontWeight=FontWeight.Bold);Text("VIEW APPLICATION  →",color=TEAL,fontSize=10.sp,fontWeight=FontWeight.Bold,modifier=Modifier.padding(top=8.dp))}}}
      }
      "Appointments"->LazyColumn(Modifier.weight(1f).padding(14.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
       val filteredAppointments=appointments.elements().map{it.asJsonObject}.filter{o->(appointmentDate.isBlank()||o.str("service_date").ifBlank{o.str("starts_at").take(10)}==appointmentDate)&&(appointmentDoctor.isBlank()||try{o.getAsJsonObject("doctors")?.get("full_name")?.asString.orEmpty().contains(appointmentDoctor,true)}catch(_:Throwable){false})}
       item{Text("GLOBAL APPOINTMENT MONITOR",fontSize=20.sp,fontWeight=FontWeight.Black,color=TEAL);Text("Filter by service date and doctor. Daily token numbering is independent for each clinic day.",fontSize=11.sp,color=MUTED);OutlinedTextField(appointmentDate,{appointmentDate=it.take(10)},label={Text("Service date · YYYY-MM-DD (blank = all dates)")},singleLine=true,modifier=Modifier.fillMaxWidth());OutlinedTextField(appointmentDoctor,{appointmentDoctor=it},label={Text("Doctor name filter")},singleLine=true,modifier=Modifier.fillMaxWidth());Text("${filteredAppointments.size} appointments match the filters",color=TEAL,fontSize=11.sp)}
       items(filteredAppointments){o->val a=o;Card(colors=CardDefaults.cardColors(containerColor=PANEL)){Column(Modifier.padding(12.dp)){Text("TOKEN #"+o.str("token_number")+" · "+o.str("booking_code")+" · "+label(o.str("status")),fontWeight=FontWeight.Bold,color=INK);Text(o.str("patient_name_snapshot")+" · "+o.str("patient_phone_snapshot"),color=MUTED,fontSize=11.sp);Text("Doctor: "+try{o.getAsJsonObject("doctors")?.get("full_name")?.asString?:"—"}catch(_:Throwable){"—"},color=INK,fontSize=11.sp);Text("Service date: "+o.str("service_date").ifBlank{o.str("starts_at").take(10)},color=MUTED,fontSize=11.sp);Text("Consultation ₹"+((o.get("consultation_fee_paise")?.asInt?:0)/100.0)+" + Platform ₹"+((o.get("booking_fee_paise")?.asInt?:0)/100.0),color=TEAL,fontSize=11.sp)}}}
      }
      "Payments"->LazyColumn(Modifier.weight(1f).padding(14.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
       item{Text("CASHFREE PAYMENT MONITOR",fontSize=20.sp,fontWeight=FontWeight.Black,color=TEAL);Text("Patient payments are collected into the Vistraro Cashfree merchant account. Doctor transfers are handled in Doctor Settlements.",fontSize=11.sp,color=MUTED)}
       items(payments.elements()){a->val o=a.asJsonObject;Card(colors=CardDefaults.cardColors(containerColor=PANEL)){Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){Text(o.str("provider_order_id").ifBlank{"Payment "+o.str("id").take(8)},fontWeight=FontWeight.Bold,color=INK);Text("Payment: "+label(o.str("status"))+" · Collection: Vistraro merchant account",color=TEAL,fontSize=11.sp);Text("Collected amount: ₹"+((o.get("amount_paise")?.asInt?:0)/100.0),color=MUTED,fontSize=11.sp)} }}
       if(payments.size()==0)item{Text("No payment records found.",color=MUTED)}
      }
      "Doctor Settlements"->LazyColumn(Modifier.weight(1f).padding(14.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
       item{Text("URGENT · DOCTOR SETTLEMENT REQUESTS",fontSize=20.sp,fontWeight=FontWeight.Black,color=TEAL);Text("Patient payments stay in your Vistraro merchant account. Transfer the amount manually, then enter the UTR / transaction reference and mark Paid.",fontSize=11.sp,color=MUTED)}
       items(doctorSettlements.elements()){a->
        val o=a.asJsonObject
        val details=try{o.getAsJsonObject("payout_details_snapshot")}catch(_:Throwable){JsonObject()}
        val doctor=try{o.getAsJsonObject("doctors")}catch(_:Throwable){JsonObject()}
        Card(colors=CardDefaults.cardColors(containerColor=PANEL),shape=RoundedCornerShape(14.dp)){
         Column(Modifier.padding(14.dp),verticalArrangement=Arrangement.spacedBy(7.dp)){
          Text(doctor.str("full_name")+" · ₹"+((o.get("amount_paise")?.asLong?:0L)/100.0),fontWeight=FontWeight.Bold,color=INK,fontSize=17.sp)
          Text("Status: "+label(o.str("status"))+" · "+o.str("requested_at").replace("T"," ").take(16),color=TEAL,fontSize=11.sp)
          Text("Phone: "+doctor.str("phone"),color=MUTED,fontSize=11.sp)
          if(details.str("payout_method")=="bank"){
           Text("Bank: "+details.str("bank_name")+" · "+details.str("account_holder_name"),color=INK,fontSize=12.sp)
           Text("A/C: "+details.str("bank_account_number")+" · IFSC: "+details.str("ifsc_code"),color=MUTED,fontSize=11.sp)
           Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){OutlinedButton(onClick={val cm=ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager;cm.setPrimaryClip(ClipData.newPlainText("Bank account",details.str("bank_account_number")));note="Bank account number copied."}){Text("COPY ACCOUNT")};OutlinedButton(onClick={val cm=ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager;cm.setPrimaryClip(ClipData.newPlainText("IFSC",details.str("ifsc_code")));note="IFSC copied."}){Text("COPY IFSC")}}
          }else{Text("UPI ID: "+details.str("upi_vpa"),color=INK,fontSize=12.sp);OutlinedButton(onClick={val cm=ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager;cm.setPrimaryClip(ClipData.newPlainText("UPI ID",details.str("upi_vpa")));note="UPI ID copied."}){Text("COPY UPI ID")}}
          Text("PAN: "+details.str("pan_number"),color=MUTED,fontSize=11.sp)
          if(o.str("payment_reference").isNotBlank())Text("Transfer ref: "+o.str("payment_reference"),color=TEAL,fontSize=11.sp);if(o.str("receipt_url").isNotBlank())TextButton(onClick={ctx.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(o.str("receipt_url"))))}){Text("VIEW RECEIPT IMAGE")};if(o.str("status")=="paid")Text("✓ SUCCESSFULLY TRANSFERRED",color=TEAL,fontWeight=FontWeight.Bold,fontSize=12.sp)
          OutlinedButton(onClick={receiptForSettlement=o.str("id");receiptPicker.launch(arrayOf("image/jpeg","image/png","image/webp"))},enabled=!busy,modifier=Modifier.fillMaxWidth()){Text(if(o.str("receipt_path").isNotBlank())"REPLACE RECEIPT IMAGE" else "UPLOAD RECEIPT IMAGE")}
          if(o.str("status")!="paid"&&o.str("status")!="rejected"){
           OutlinedTextField(settlementRefs[o.str("id")].orEmpty(),{settlementRefs=settlementRefs+(o.str("id") to it)},label={Text("Bank / UPI transfer UTR")},singleLine=true,modifier=Modifier.fillMaxWidth())
           Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
            Button(onClick={run{val reference=settlementRefs[o.str("id")].orEmpty();if(reference.isBlank()&&o.str("receipt_path").isBlank())throw Exception("Enter a UTR or upload the payment receipt.");api.processDoctorSettlement(o.str("id"),"paid",reference);settlementRefs=settlementRefs-o.str("id");doctorSettlements=api.doctorSettlements();note="Manual doctor settlement marked Paid."}},enabled=!busy&&(settlementRefs[o.str("id")].orEmpty().isNotBlank()||o.str("receipt_path").isNotBlank()),modifier=Modifier.weight(1f)){Text("MARK PAID")}
            OutlinedButton(onClick={run{api.processDoctorSettlement(o.str("id"),"rejected");doctorSettlements=api.doctorSettlements();note="Settlement request rejected."}},enabled=!busy,modifier=Modifier.weight(1f)){Text("REJECT")}
           }
          }
         }
        }
       }
       if(doctorSettlements.size()==0)item{Text("No doctor settlement requests.",color=MUTED)}
      }
      "More"->LazyColumn(Modifier.weight(1f).padding(14.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){item{Text("ADMINISTRATION",fontSize=20.sp,fontWeight=FontWeight.Black,color=TEAL);Text("Additional platform controls and records",fontSize=11.sp,color=MUTED)};item{ConsoleAction("01","APPOINTMENTS","Review bookings and appointment status","OPEN MODULE"){tab="Appointments"}};item{ConsoleAction("02","DOCTOR SETTLEMENTS","Transfer doctor earnings manually and record UTR","OPEN MODULE"){tab="Doctor Settlements"}};item{ConsoleAction("04","PLATFORM SETTINGS","Manage booking fee and platform configuration","OPEN MODULE"){tab="Settings"}};item{Spacer(Modifier.height(10.dp))};item{ConsoleAction("05","SIGN OUT","End this administrator session","SIGN OUT"){api.logout();logged=false;selected=null}}}
      "Settings"->Column(Modifier.weight(1f).padding(18.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
       Text("PLATFORM CONFIGURATION",fontSize=20.sp,fontWeight=FontWeight.Black,color=TEAL)
       Text("This amount is added to each new patient QR booking. Existing bookings keep their saved fee.",color=MUTED,fontSize=12.sp)
       OutlinedTextField(feeInput,{feeInput=it},label={Text("Fee in INR")},singleLine=true,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Decimal),modifier=Modifier.fillMaxWidth())
       Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){listOf("5","10","15").forEach{OutlinedButton(onClick={feeInput=it}){Text("₹$it")}}}
       Button(onClick={run{val v=feeInput.toDoubleOrNull()?:throw Exception("Enter a valid amount");if(v<0||v>1000||v*100%1.0!=0.0)throw Exception("Fee must be ₹0–₹1,000 with up to 2 decimals");api.saveFee((v*100).toInt());fee=(v*100).toInt();note="Platform booking fee updated."}},enabled=!busy,modifier=Modifier.fillMaxWidth()){Text(if(busy)"SAVING…" else "SAVE PLATFORM FEE")}
       Text("Current saved fee: ₹"+(fee/100.0),color=TEAL,fontWeight=FontWeight.Bold)
      }
     }
     NavigationBar(containerColor=NAVY,contentColor=TEAL){listOf("Overview","Doctors","Appointments","Payments","More").forEach{item->NavigationBarItem(selected=tab==item,onClick={tab=item;selected=null},icon={Text(when(item){"Overview"->"⌂";"Doctors"->"⌘";"Appointments"->"▦";"Payments"->"₹";else->"⋯"},fontSize=19.sp)},label={Text(item,fontSize=10.sp)},colors=NavigationBarItemDefaults.colors(selectedIconColor=TEAL,selectedTextColor=TEAL,indicatorColor=GRID,unselectedIconColor=MUTED,unselectedTextColor=MUTED))}}
    }
    if(selected!=null)DoctorReviewDialog(selected!!,busy,{selected=null},{url->try{ctx.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(url)))}catch(_:Throwable){}},{id,status->run{api.setDoctorStatus(id,status);doctors=api.doctors();selected=null;note="Doctor status updated."}},{doctorId,mode,value->run{api.setDoctorPlatformFee(doctorId,mode,value);selected=api.detail(doctorId);note="Doctor platform fee updated for new bookings."}})
   }
  }
 }
}

@Composable private fun ConsoleAction(number:String,title:String,detail:String,action:String,onClick:()->Unit){
 Card(Modifier.fillMaxWidth().clickable(onClick=onClick),colors=CardDefaults.cardColors(containerColor=PANEL),shape=RoundedCornerShape(14.dp),border=androidx.compose.foundation.BorderStroke(1.dp,GRID)){
  Row(Modifier.fillMaxWidth().padding(14.dp),verticalAlignment=Alignment.CenterVertically){
   Text(number,color=TEAL,fontSize=22.sp,fontWeight=FontWeight.Black)
   Spacer(Modifier.width(13.dp))
   Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){Text(title,color=INK,fontSize=12.sp,fontWeight=FontWeight.Bold,letterSpacing=1.sp);Text(detail,color=MUTED,fontSize=10.sp)}
   Text(action+"  →",color=TEAL,fontSize=9.sp,fontWeight=FontWeight.Bold)
  }
 }
}
@Composable private fun Metric(title:String,value:String,modifier:Modifier=Modifier){
 Card(modifier,colors=CardDefaults.cardColors(containerColor=PANEL),shape=RoundedCornerShape(12.dp),border=androidx.compose.foundation.BorderStroke(1.dp,GRID)){Column(Modifier.padding(14.dp)){Text(title,color=MUTED,fontSize=9.sp,letterSpacing=1.sp);Text(value,color=TEAL,fontSize=25.sp,fontWeight=FontWeight.Black)}}
}

@Composable private fun DoctorReviewDialog(detail:Detail,busy:Boolean,onClose:()->Unit,onOpen:(String)->Unit,onStatus:(String,String)->Unit,onSetDoctorFee:(String,String,Double)->Unit){
 val d=detail.doctor
 var doctorFeeText by remember(detail.doctor.get("id")?.asString,detail.doctorFeeValue){mutableStateOf(detail.doctorFeeValue)}
 AlertDialog(onDismissRequest=onClose,title={Text("Doctor application review",fontWeight=FontWeight.Bold)},text={
  Column(Modifier.heightIn(max=520.dp)){
   LazyColumn(verticalArrangement=Arrangement.spacedBy(5.dp)){
    item{Text(d.str("full_name")+" · "+d.str("status"),color=TEAL,fontWeight=FontWeight.Bold)}
    listOf("phone","email","date_of_birth","gender","specialty","registration_number","qualification","experience_years","bio","clinic_address","city","state","consultation_fee_paise","rejection_reason").forEach{k->item{val v=d.get(k);if(v!=null&&!v.isJsonNull)Text(label(k)+": "+if(k=="consultation_fee_paise")"₹"+(v.asInt/100.0) else v.asString,color=INK,fontSize=12.sp)}} 
    item{Text("DOCTOR PLATFORM FEE",color=TEAL,fontWeight=FontWeight.Bold)}
    item{Text(if(detail.doctorFeeMode=="percentage")"This percentage is deducted from each completed consultation." else "This fixed amount is charged per completed booking because the consultation fee is ₹0.",color=MUTED,fontSize=10.sp)}
    item{OutlinedTextField(doctorFeeText,{doctorFeeText=it},label={Text(if(detail.doctorFeeMode=="percentage")"Platform fee percentage" else "Platform fee per booking (₹)")},singleLine=true,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Decimal),modifier=Modifier.fillMaxWidth())}
    item{Button(enabled=!busy&&doctorFeeText.toDoubleOrNull()!=null&&doctorFeeText.toDoubleOrNull()!!>=0,onClick={val value=doctorFeeText.toDoubleOrNull()?:return@Button;onSetDoctorFee(d.str("id"),detail.doctorFeeMode,value)},modifier=Modifier.fillMaxWidth()){Text("SAVE DOCTOR PLATFORM FEE")}}
    item{Text("CLINICS",color=TEAL,fontWeight=FontWeight.Bold)}
    items(detail.clinics.elements()){c->
     val o=c.asJsonObject
     Column(verticalArrangement=Arrangement.spacedBy(6.dp)){
      Text(o.str("name")+" · "+o.str("address")+" · "+o.str("city"),color=INK,fontSize=12.sp)
      Text("Consultation fee: ₹"+((o.get("consultation_fee_paise")?.asInt?:0)/100.0),color=TEAL,fontSize=12.sp,fontWeight=FontWeight.Bold)
      Text("Doctor-level platform fee applies to new bookings across this doctor’s clinics.",color=MUTED,fontSize=10.sp)
     }
    }
    item{Text("VERIFICATION DOCUMENTS",color=TEAL,fontWeight=FontWeight.Bold)}
    items(detail.documents){doc->Column{Text(label(doc.type)+": "+doc.name,color=INK,fontSize=12.sp);doc.url?.let{url->TextButton(onClick={onOpen(url)}){Text("OPEN DOCUMENT")}}?:Text("Document link unavailable",color=MUTED,fontSize=10.sp)}}
    item{Text("CLINIC HOLIDAYS",color=TEAL,fontWeight=FontWeight.Bold)}
    items(detail.holidays.elements()){h->val o=h.asJsonObject;Text(o.str("holiday_date")+" · "+o.str("reason"),color=INK,fontSize=11.sp)}
    item{Text("WEEKLY SCHEDULE",color=TEAL,fontWeight=FontWeight.Bold)}
    items(detail.schedules.elements()){s->val o=s.asJsonObject;Text("Day "+o.get("weekday").asInt+": "+o.str("start_time")+" – "+o.str("end_time"),color=INK,fontSize=11.sp)}
   }
  }
 },confirmButton={Row(horizontalArrangement=Arrangement.spacedBy(4.dp)){TextButton(enabled=!busy,onClick={onStatus(d.str("id"),"verified")}){Text("APPROVE")};TextButton(enabled=!busy,onClick={onStatus(d.str("id"),"rejected")}){Text("REJECT")};TextButton(enabled=!busy,onClick={onStatus(d.str("id"),"suspended")}){Text("SUSPEND")}}},dismissButton={TextButton(onClick=onClose){Text("CLOSE")}})
}
