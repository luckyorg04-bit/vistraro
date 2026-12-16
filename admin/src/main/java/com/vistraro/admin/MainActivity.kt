package com.vistraro.admin

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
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
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

private val BG=Color(0xFFF3F6FA)
private val PANEL=Color.White
private val INK=Color(0xFF172638)
private val MUTED=Color(0xFF64748B)
private val TEAL=Color(0xFF087F8C)
private val NAVY=Color(0xFF10243A)

class MainActivity:ComponentActivity(){
 override fun onCreate(savedInstanceState:Bundle?){super.onCreate(savedInstanceState);setContent{AdminApp(this)}}
}

private data class Doctor(val id:String,val name:String,val specialty:String,val status:String,val phone:String,val city:String)
private data class Document(val type:String,val name:String,val url:String?)
private data class Detail(val doctor:JsonObject,val clinics:JsonArray,val documents:List<Document>,val schedules:JsonArray,val holidays:JsonArray)

private class AdminApi(ctx:Context){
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
  if(first.first==401&&!path.startsWith("auth/v1/")&&refreshSession())return performRequest(path,method,body,prefer)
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
  val(c,raw)=request("rest/v1/doctors?select=id,full_name,specialty,status,phone,city&order=created_at.desc&limit=200")
  if(c !in 200..299)throw Exception(message(raw,"Unable to load doctors"))
  return JsonParser.parseString(raw).asJsonArray.map{val o=it.asJsonObject;Doctor(o.str("id"),o.str("full_name"),o.str("specialty"),o.str("status"),o.str("phone"),o.str("city"))}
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
  return Detail(d,JsonParser.parseString(cr).asJsonArray,docs,JsonParser.parseString(sr).asJsonArray,JsonParser.parseString(hr).asJsonArray)
 }
 suspend fun setDoctorStatus(id:String,status:String){
  val(c,raw)=request("rest/v1/doctors?id=eq.$id","PATCH",JsonObject().apply{addProperty("status",status);if(status=="rejected")addProperty("rejection_reason","Application rejected by platform administrator.")else add("rejection_reason",null)}.toString())
  if(c !in 200..299)throw Exception(message(raw,"Doctor status update failed"))
 }
 suspend fun appointments():JsonArray{
  val(c,raw)=request("rest/v1/appointments?select=id,booking_code,starts_at,status,token_number,patient_name_snapshot,patient_phone_snapshot,consultation_fee_paise,booking_fee_paise&order=starts_at.desc&limit=200")
  if(c !in 200..299)throw Exception(message(raw,"Unable to load appointments"))
  return JsonParser.parseString(raw).asJsonArray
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
}
private fun JsonObject.str(k:String)=get(k)?.takeUnless{it.isJsonNull}?.asString.orEmpty()
private fun JsonArray.elements()=(0 until size()).map{get(it)}
private fun label(s:String)=s.replace("_"," ").replaceFirstChar{it.uppercase()}

@Composable private fun AdminApp(ctx:Context){
 val api=remember{AdminApi(ctx)};val scope=rememberCoroutineScope()
 var logged by remember{mutableStateOf(api.isLogged())};var email by remember{mutableStateOf("")};var password by remember{mutableStateOf("")}
 var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var note by remember{mutableStateOf("")}
 var tab by remember{mutableStateOf("Overview")};var doctors by remember{mutableStateOf(emptyList<Doctor>())};var appointments by remember{mutableStateOf(JsonArray())}
 var fee by remember{mutableIntStateOf(500)};var feeInput by remember{mutableStateOf("5")};var selected by remember{mutableStateOf<Detail?>(null)}
 fun run(block:suspend()->Unit){scope.launch{busy=true;error="";note="";try{block()}catch(t:Throwable){error=t.message?: "Request failed"}finally{busy=false}}}
 fun refresh(){run{doctors=api.doctors();appointments=api.appointments();fee=api.bookingFee();feeInput=(fee/100.0).toString()}}
 LaunchedEffect(logged){if(logged)refresh()}
 MaterialTheme(colorScheme=lightColorScheme(primary=TEAL,secondary=NAVY,background=BG,surface=PANEL,onSurface=INK)){
  Surface(Modifier.fillMaxSize(),color=BG){
   if(!logged){
    Column(Modifier.fillMaxSize().padding(24.dp),verticalArrangement=Arrangement.Center){
     Text("VISTRARO",fontSize=30.sp,fontWeight=FontWeight.Black,color=NAVY)
     Text("SUPER ADMIN MOBILE CONSOLE",fontSize=11.sp,letterSpacing=1.4.sp,color=TEAL)
     Spacer(Modifier.height(24.dp))
     Card(colors=CardDefaults.cardColors(containerColor=PANEL),shape=RoundedCornerShape(18.dp)){
      Column(Modifier.padding(20.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
       Text("Secure admin sign in",fontSize=21.sp,fontWeight=FontWeight.Bold,color=INK)
       OutlinedTextField(email,{email=it},label={Text("Admin email")},singleLine=true,modifier=Modifier.fillMaxWidth(),keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Email))
       OutlinedTextField(password,{password=it},label={Text("Password")},singleLine=true,modifier=Modifier.fillMaxWidth(),visualTransformation=PasswordVisualTransformation())
       Button(onClick={run{api.login(email,password);logged=true}},enabled=!busy&&email.contains("@")&&password.isNotBlank(),modifier=Modifier.fillMaxWidth()){Text(if(busy)"SIGNING IN…" else "SIGN IN")}
      }
     }
     if(error.isNotBlank())Text(error,color=Color.Red,modifier=Modifier.padding(top=12.dp))
     Text("Only an account listed as Vistraro Super Admin can access this app.",color=MUTED,fontSize=11.sp,modifier=Modifier.padding(top=14.dp))
    }
   }else{
    Column(Modifier.fillMaxSize()){
     Row(Modifier.fillMaxWidth().background(NAVY).padding(16.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween){
      Column{Text("VISTRARO",color=Color.White,fontWeight=FontWeight.Black,fontSize=20.sp);Text("SUPER ADMIN",color=Color(0xFF71E2D1),fontSize=10.sp,letterSpacing=1.5.sp)}
      TextButton(onClick={api.logout();logged=false;selected=null}){Text("SIGN OUT",color=Color.White)}
     }
     Row(Modifier.fillMaxWidth().padding(horizontal=8.dp,vertical=8.dp),horizontalArrangement=Arrangement.SpaceEvenly){
      listOf("Overview","Doctors","Appointments","Settings").forEach{TextButton(onClick={tab=it;selected=null}){Text(it,color=if(tab==it)TEAL else MUTED,fontWeight=if(tab==it)FontWeight.Bold else FontWeight.Normal,fontSize=11.sp)}}
     }
     if(error.isNotBlank())Text(error,color=Color(0xFFB42318),modifier=Modifier.padding(horizontal=16.dp))
     if(note.isNotBlank())Text(note,color=TEAL,modifier=Modifier.padding(horizontal=16.dp))
     when(tab){
      "Overview"->LazyColumn(Modifier.weight(1f).padding(14.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
       item{Text("Platform overview",fontSize=23.sp,fontWeight=FontWeight.Bold,color=INK)}
       item{Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){Metric("Doctors",doctors.size.toString(),Modifier.weight(1f));Metric("Pending",doctors.count{it.status=="pending"}.toString(),Modifier.weight(1f))}}
       item{Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){Metric("Appointments",appointments.size().toString(),Modifier.weight(1f));Metric("Booking fee","₹"+(fee/100.0),Modifier.weight(1f))}}
       item{Button(onClick={refresh()},enabled=!busy,modifier=Modifier.fillMaxWidth()){Text("REFRESH LIVE DATA")}}
      }
      "Doctors"->LazyColumn(Modifier.weight(1f).padding(horizontal=14.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
       item{Text("Doctor applications",fontSize=22.sp,fontWeight=FontWeight.Bold,color=INK);Text("Open each profile to review submitted details and documents.",fontSize=11.sp,color=MUTED)}
       items(doctors){d->Card(Modifier.fillMaxWidth().clickable{run{selected=api.detail(d.id)}},colors=CardDefaults.cardColors(containerColor=PANEL),shape=RoundedCornerShape(12.dp)){Column(Modifier.padding(14.dp)){Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween){Text(d.name,fontWeight=FontWeight.Bold,color=INK);Text(label(d.status),color=if(d.status=="pending")Color(0xFFB7791F) else TEAL,fontSize=10.sp)};Text(d.specialty+" · "+d.city,color=MUTED,fontSize=11.sp);Text(d.phone,color=MUTED,fontSize=11.sp);Text("VIEW APPLICATION  →",color=TEAL,fontSize=10.sp,fontWeight=FontWeight.Bold,modifier=Modifier.padding(top=8.dp))}}}
      }
      "Appointments"->LazyColumn(Modifier.weight(1f).padding(14.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
       item{Text("Appointments",fontSize=22.sp,fontWeight=FontWeight.Bold,color=INK)}
       items(appointments.elements()){a->val o=a.asJsonObject;Card(colors=CardDefaults.cardColors(containerColor=PANEL)){Column(Modifier.padding(12.dp)){Text(o.str("booking_code")+" · "+label(o.str("status")),fontWeight=FontWeight.Bold,color=INK);Text(o.str("patient_name_snapshot")+" · "+o.str("patient_phone_snapshot"),color=MUTED,fontSize=11.sp);Text("Consultation ₹"+((o.get("consultation_fee_paise")?.asInt?:0)/100.0)+" + Platform ₹"+((o.get("booking_fee_paise")?.asInt?:0)/100.0),color=TEAL,fontSize=11.sp)}}}
      }
      "Settings"->Column(Modifier.weight(1f).padding(18.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
       Text("Platform booking fee",fontSize=22.sp,fontWeight=FontWeight.Bold,color=INK)
       Text("This amount is added to each new patient QR booking. Existing bookings keep their saved fee.",color=MUTED,fontSize=12.sp)
       OutlinedTextField(feeInput,{feeInput=it},label={Text("Fee in INR")},singleLine=true,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Decimal),modifier=Modifier.fillMaxWidth())
       Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){listOf("5","10","15").forEach{OutlinedButton(onClick={feeInput=it}){Text("₹$it")}}}
       Button(onClick={run{val v=feeInput.toDoubleOrNull()?:throw Exception("Enter a valid amount");if(v<0||v>1000||v*100%1.0!=0.0)throw Exception("Fee must be ₹0–₹1,000 with up to 2 decimals");api.saveFee((v*100).toInt());fee=(v*100).toInt();note="Platform booking fee updated."}},enabled=!busy,modifier=Modifier.fillMaxWidth()){Text(if(busy)"SAVING…" else "SAVE PLATFORM FEE")}
       Text("Current saved fee: ₹"+(fee/100.0),color=TEAL,fontWeight=FontWeight.Bold)
      }
     }
     Row(Modifier.fillMaxWidth().background(PANEL).padding(6.dp),horizontalArrangement=Arrangement.SpaceEvenly){listOf("Overview","Doctors","Appointments","Settings").forEach{TextButton(onClick={tab=it}){Text(it,color=if(tab==it)TEAL else MUTED,fontSize=10.sp)}}}
    }
    if(selected!=null)DoctorReviewDialog(selected!!,busy,{selected=null},{url->try{ctx.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(url)))}catch(_:Throwable){}},{id,status->run{api.setDoctorStatus(id,status);doctors=api.doctors();selected=null;note="Doctor status updated."}})
   }
  }
 }
}

@Composable private fun Metric(title:String,value:String,modifier:Modifier=Modifier){
 Card(modifier,colors=CardDefaults.cardColors(containerColor=PANEL),shape=RoundedCornerShape(12.dp)){Column(Modifier.padding(14.dp)){Text(title,color=MUTED,fontSize=11.sp);Text(value,color=INK,fontSize=22.sp,fontWeight=FontWeight.Bold)}}
}

@Composable private fun DoctorReviewDialog(detail:Detail,busy:Boolean,onClose:()->Unit,onOpen:(String)->Unit,onStatus:(String,String)->Unit){
 val d=detail.doctor
 AlertDialog(onDismissRequest=onClose,title={Text("Doctor application review",fontWeight=FontWeight.Bold)},text={
  Column(Modifier.heightIn(max=520.dp)){
   LazyColumn(verticalArrangement=Arrangement.spacedBy(5.dp)){
    item{Text(d.str("full_name")+" · "+d.str("status"),color=TEAL,fontWeight=FontWeight.Bold)}
    listOf("phone","email","date_of_birth","gender","specialty","registration_number","qualification","experience_years","bio","clinic_address","city","state","consultation_fee_paise","rejection_reason").forEach{k->item{val v=d.get(k);if(v!=null&&!v.isJsonNull)Text(label(k)+": "+if(k=="consultation_fee_paise")"₹"+(v.asInt/100.0) else v.asString,color=INK,fontSize=12.sp)}} 
    item{Text("CLINICS",color=TEAL,fontWeight=FontWeight.Bold)}
    items(detail.clinics.elements()){c->val o=c.asJsonObject;Text(o.str("name")+" · "+o.str("address")+" · "+o.str("city"),color=INK,fontSize=12.sp)}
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
