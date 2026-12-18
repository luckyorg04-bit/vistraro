package com.vistraro.admin

// Release rebuild checkpoint: keep the Super Admin APK aligned with the shared Vistraro release.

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

private val BG=Color(0xFF050B0A)
private val PANEL=Color(0xFF0B1714)
private val INK=Color(0xFFE2FFF3)
private val MUTED=Color(0xFF82A99A)
private val TEAL=Color(0xFF00F5A0)
private val NAVY=Color(0xFF07110F)
private val GRID=Color(0xFF17372B)
private val ALERT=Color(0xFFFFB454)

class MainActivity:ComponentActivity(){
 override fun onCreate(savedInstanceState:Bundle?){super.onCreate(savedInstanceState);androidx.core.view.WindowCompat.setDecorFitsSystemWindows(window,true);window.statusBarColor=android.graphics.Color.rgb(7,17,15);window.navigationBarColor=android.graphics.Color.rgb(7,17,15);setContent{AdminApp(this)}}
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
 suspend fun payments():JsonArray{
  val(c,raw)=request("rest/v1/payments?select=id,provider_order_id,provider_payment_id,status,amount_paise,split_status,split_vendor_amount_paise,split_platform_amount_paise,split_reference,split_error&order=created_at.desc&limit=200")
  if(c !in 200..299)throw Exception(message(raw,"Unable to load payment records"))
  return JsonParser.parseString(raw).asJsonArray
 }
 suspend fun settlements():JsonArray{
  val(c,raw)=request("rest/v1/cashfree_vendor_settlements?select=id,settlement_id,vendor_id,status,settlement_amount_paise,vendor_transaction_amount_paise,utr,payment_from,payment_till,settled_on,event_time&order=created_at.desc&limit=200")
  if(c !in 200..299)throw Exception(message(raw,"Unable to load vendor settlements"))
  return JsonParser.parseString(raw).asJsonArray
 }
 suspend fun businessAccounts():JsonArray{val(c,raw)=request("rest/v1/business_accounts?select=id,owner_auth_user_id,display_name,email,phone,verification_status,account_status,created_at,business_categories(name)&order=created_at.desc&limit=250");if(c !in 200..299)throw Exception(message(raw,"Unable to load business accounts"));return JsonParser.parseString(raw).asJsonArray}
 suspend fun businessPayouts():JsonArray{val(c,raw)=request("rest/v1/business_payout_accounts?select=id,business_account_id,payout_method,upi_vpa,account_holder_name,bank_account_last4,ifsc_code,verification_status,review_note&order=created_at.desc&limit=250");if(c !in 200..299)throw Exception(message(raw,"Unable to load payout accounts"));return JsonParser.parseString(raw).asJsonArray}
 suspend fun reviewBusiness(id:String,status:String){val body=JsonObject().apply{addProperty("verification_status",status);if(status=="approved")addProperty("account_status","active")};val(c,raw)=request("rest/v1/business_accounts?id=eq.$id","PATCH",body.toString());if(c !in 200..299)throw Exception(message(raw,"Business review failed"))}
 suspend fun reviewPayout(id:String,status:String){val body=JsonObject().apply{addProperty("verification_status",status);addProperty("review_note",if(status=="approved")"Approved by platform admin" else "Please correct payout details");addProperty("reviewed_at",java.time.Instant.now().toString())};val(c,raw)=request("rest/v1/business_payout_accounts?id=eq.$id","PATCH",body.toString());if(c !in 200..299)throw Exception(message(raw,"Payout review failed"))}
 suspend fun notifications():JsonArray{val(c,raw)=request("rest/v1/platform_notifications?select=id,title,body,category,priority,data,created_at,read_at&order=created_at.desc&limit=100");if(c !in 200..299)throw Exception(message(raw,"Unable to load admin notifications"));return JsonParser.parseString(raw).asJsonArray}
 suspend fun sendUrgentAlert(title:String,body:String){val payload=JsonObject().apply{addProperty("p_title",title.trim());addProperty("p_body",body.trim());addProperty("p_category","manual_urgent");add("p_data",JsonObject())};val(c,raw)=request("rest/v1/rpc/admin_send_urgent_alert","POST",payload.toString());if(c !in 200..299)throw Exception(message(raw,"Unable to send urgent alert"))}
 suspend fun markNotificationRead(id:String){val body=JsonObject().apply{addProperty("read_at",java.time.Instant.now().toString())};val(c,raw)=request("rest/v1/platform_notifications?id=eq.$id","PATCH",body.toString());if(c !in 200..299)throw Exception(message(raw,"Unable to update notification"))}
 suspend fun features():JsonArray{val(c,raw)=request("rest/v1/platform_features?select=feature_key,title,description,enabled,sort_order&order=sort_order.asc");if(c !in 200..299)throw Exception(message(raw,"Unable to load feature controls. Apply the platform feature migration first."));return JsonParser.parseString(raw).asJsonArray}
 suspend fun setFeature(key:String,enabled:Boolean){val body=JsonObject().apply{addProperty("enabled",enabled)};val(c,raw)=request("rest/v1/platform_features?feature_key=eq.${URLEncoder.encode(key,"UTF-8")}","PATCH",body.toString());if(c !in 200..299)throw Exception(message(raw,"Feature setting update failed"))}
 suspend fun bookingFee():Int{
  val(c,raw)=request("rest/v1/rpc/get_admin_booking_fee","POST","{}")
  if(c !in 200..299)throw Exception(message(raw,"Unable to load platform fee"))
  return JsonParser.parseString(raw).asInt
 }
 suspend fun saveFee(paise:Int){
  val(c,raw)=request("rest/v1/rpc/admin_set_booking_fee","POST",JsonObject().apply{addProperty("p_fee_paise",paise)}.toString())
  if(c !in 200..299)throw Exception(message(raw,"Unable to update platform fee"))
 }
 suspend fun patients():JsonArray{val(c,raw)=request("rest/v1/patients?select=id,full_name,phone,city,status,created_at&order=created_at.desc&limit=250");if(c !in 200..299)throw Exception(message(raw,"Unable to load patients"));return JsonParser.parseString(raw).asJsonArray}
 suspend fun clinics():JsonArray{val(c,raw)=request("rest/v1/clinics?select=id,name,doctor_id,address,city,booking_mode,payment_collection_mode,slot_minutes,opening_time,closing_time,is_active,created_at&order=created_at.desc&limit=250");if(c !in 200..299)throw Exception(message(raw,"Unable to load clinics"));return JsonParser.parseString(raw).asJsonArray}
 suspend fun activity():JsonArray{val(c,raw)=request("rest/v1/admin_audit_logs?select=id,actor_user_id,action,target_table,target_id,metadata,created_at&order=created_at.desc&limit=250");if(c !in 200..299)throw Exception(message(raw,"Unable to load activity logs"));return JsonParser.parseString(raw).asJsonArray}
 suspend fun categories():JsonArray{val(c,raw)=request("rest/v1/business_categories?select=id,name,slug,description,sort_order,is_active,profile_fields,required_documents&order=sort_order.asc");if(c !in 200..299)throw Exception(message(raw,"Unable to load categories"));return JsonParser.parseString(raw).asJsonArray}
 suspend fun feeRules():JsonArray{val(c,raw)=request("rest/v1/platform_fee_rules?select=*,business_categories(name),business_accounts(display_name)&order=created_at.desc");if(c !in 200..299)throw Exception(message(raw,"Unable to load fee rules"));return JsonParser.parseString(raw).asJsonArray}
 suspend fun updatePatient(id:String,status:String){val(c,raw)=request("rest/v1/patients?id=eq.$id","PATCH",JsonObject().apply{addProperty("status",status)}.toString());if(c !in 200..299)throw Exception(message(raw,"Patient status update failed"))}
 suspend fun updateAppointment(id:String,status:String){val(c,raw)=request("rest/v1/appointments?id=eq.$id","PATCH",JsonObject().apply{addProperty("status",status)}.toString());if(c !in 200..299)throw Exception(message(raw,"Appointment status update failed"))}
 suspend fun toggleClinic(id:String,active:Boolean){val(c,raw)=request("rest/v1/clinics?id=eq.$id","PATCH",JsonObject().apply{addProperty("is_active",active)}.toString());if(c !in 200..299)throw Exception(message(raw,"Clinic update failed"))}
 suspend fun addCategory(name:String,slug:String,description:String,sortOrder:Int){val body=JsonObject().apply{addProperty("name",name.trim());addProperty("slug",slug.trim().lowercase());addProperty("description",description.trim());addProperty("sort_order",sortOrder);addProperty("is_active",true);add("profile_fields",JsonArray());add("required_documents",JsonArray())};val(c,raw)=request("rest/v1/business_categories","POST",body.toString(),"return=representation");if(c !in 200..299)throw Exception(message(raw,"Category creation failed"))}
 suspend fun toggleCategory(id:String,active:Boolean){val(c,raw)=request("rest/v1/business_categories?id=eq.$id","PATCH",JsonObject().apply{addProperty("is_active",active)}.toString());if(c !in 200..299)throw Exception(message(raw,"Category update failed"))}
 suspend fun deactivateFeeRule(id:String){val(c,raw)=request("rest/v1/platform_fee_rules?id=eq.$id","PATCH",JsonObject().apply{addProperty("is_active",false)}.toString());if(c !in 200..299)throw Exception(message(raw,"Fee rule update failed"))}
 suspend fun addFeeRule(scope:String,mode:String,value:Double,target:String){val rules=feeRules();rules.elements().filter{val o=it.asJsonObject;o.get("is_active")?.asBoolean==true&&o.str("fee_mode")==mode&&when(scope){"global"->(o.get("category_id")==null||o.get("category_id").isJsonNull)&&(o.get("business_account_id")==null||o.get("business_account_id").isJsonNull);"category"->o.str("category_id")==target&& (o.get("business_account_id")==null||o.get("business_account_id").isJsonNull);else->o.str("business_account_id")==target}}.forEach{deactivateFeeRule(it.asJsonObject.str("id"))};val body=JsonObject().apply{if(scope=="category")addProperty("category_id",target)else add("category_id",com.google.gson.JsonNull.INSTANCE);if(scope=="business")addProperty("business_account_id",target)else add("business_account_id",com.google.gson.JsonNull.INSTANCE);addProperty("fee_mode",mode);addProperty("is_active",true);addProperty("percentage_basis_points",if(mode=="percentage")kotlin.math.round(value*100).toInt() else null as Int?);addProperty("fixed_fee_paise",if(mode=="fixed")kotlin.math.round(value*100).toInt() else null as Int?);addProperty("effective_from",java.time.Instant.now().toString())};val(c,raw)=request("rest/v1/platform_fee_rules","POST",body.toString(),"return=representation");if(c !in 200..299)throw Exception(message(raw,"Fee rule creation failed"))}

}
private fun JsonObject.str(k:String)=get(k)?.takeUnless{it.isJsonNull}?.asString.orEmpty()
private fun JsonArray.elements()=(0 until size()).map{get(it)}
private fun label(s:String)=s.replace("_"," ").replaceFirstChar{it.uppercase()}

@Composable private fun AdminApp(ctx:Context){
 val api=remember{AdminApi(ctx)};val scope=rememberCoroutineScope()
 var lightTheme by remember{mutableStateOf(ctx.getSharedPreferences("vistraro_admin_ui",Context.MODE_PRIVATE).getBoolean("light_theme",false))};val BG=if(lightTheme)Color(0xFFF4F6FA) else Color(0xFF050B0A);val PANEL=if(lightTheme)Color.White else Color(0xFF0B1714);val INK=if(lightTheme)Color(0xFF14231D) else Color(0xFFE2FFF3);val MUTED=if(lightTheme)Color(0xFF5B6B64) else Color(0xFF82A99A);val TEAL=if(lightTheme)Color(0xFF087A4B) else Color(0xFF00F5A0);val NAVY=if(lightTheme)Color(0xFFE8EDF3) else Color(0xFF07110F);val GRID=if(lightTheme)Color(0xFFD7E0DA) else Color(0xFF17372B);val ALERT=if(lightTheme)Color(0xFF9A5A00) else Color(0xFFFFB454);var logged by remember{mutableStateOf(api.isLogged())};var email by remember{mutableStateOf("")};var password by remember{mutableStateOf("")}
 var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var note by remember{mutableStateOf("")}
 var tab by remember{mutableStateOf("Overview")};var doctors by remember{mutableStateOf(emptyList<Doctor>())};var appointments by remember{mutableStateOf(JsonArray())};var payments by remember{mutableStateOf(JsonArray())};var settlements by remember{mutableStateOf(JsonArray())}
 var businesses by remember{mutableStateOf(JsonArray())};var payouts by remember{mutableStateOf(JsonArray())};var notifications by remember{mutableStateOf(JsonArray())};var urgentTitle by remember{mutableStateOf("")};var urgentBody by remember{mutableStateOf("")};var features by remember{mutableStateOf(JsonArray())};var fee by remember{mutableIntStateOf(0)};var feeInput by remember{mutableStateOf("0")};var selected by remember{mutableStateOf<Detail?>(null)};var patients by remember{mutableStateOf(JsonArray())};var clinics by remember{mutableStateOf(JsonArray())};var activity by remember{mutableStateOf(JsonArray())};var categories by remember{mutableStateOf(JsonArray())};var feeRules by remember{mutableStateOf(JsonArray())};var categoryName by remember{mutableStateOf("")};var categorySlug by remember{mutableStateOf("")};var categoryDescription by remember{mutableStateOf("")};var ruleScope by remember{mutableStateOf("global")};var ruleMode by remember{mutableStateOf("percentage")};var ruleValue by remember{mutableStateOf("5")};var ruleTarget by remember{mutableStateOf("")}
 fun run(block:suspend()->Unit){scope.launch{busy=true;error="";note="";try{block()}catch(t:Throwable){error=t.message?: "Request failed"}finally{busy=false}}}
 fun refresh(){run{doctors=api.doctors();appointments=api.appointments();payments=api.payments();settlements=api.settlements();businesses=api.businessAccounts();payouts=api.businessPayouts();notifications=api.notifications();features=api.features();fee=api.bookingFee();feeInput=(fee/100.0).toString();patients=api.patients();clinics=api.clinics();activity=api.activity();categories=api.categories();feeRules=api.feeRules()}}
 LaunchedEffect(logged){if(logged)refresh()}
 MaterialTheme(colorScheme=if(lightTheme)lightColorScheme(primary=TEAL,secondary=NAVY,background=BG,surface=PANEL,onSurface=INK) else darkColorScheme(primary=TEAL,secondary=NAVY,background=BG,surface=PANEL,onSurface=INK)){
  Surface(Modifier.fillMaxSize(),color=MaterialTheme.colorScheme.background){
   if(!logged){
    Column(Modifier.fillMaxSize().padding(24.dp),verticalArrangement=Arrangement.Center){
     Text("VISTRARO // ROOT ACCESS",fontSize=27.sp,fontWeight=FontWeight.Black,color=MaterialTheme.colorScheme.primary)
     Text("SECURE CONTROL NODE  ·  AUTHENTICATED ACCESS",fontSize=10.sp,letterSpacing=1.4.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)
     Spacer(Modifier.height(24.dp))
     Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface),shape=RoundedCornerShape(18.dp)){
      Column(Modifier.padding(20.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
       Text("IDENTITY VERIFICATION",fontSize=18.sp,fontWeight=FontWeight.Bold,color=MaterialTheme.colorScheme.primary)
       OutlinedTextField(email,{email=it},label={Text("Admin email")},singleLine=true,modifier=Modifier.fillMaxWidth(),keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Email))
       OutlinedTextField(password,{password=it},label={Text("Password")},singleLine=true,modifier=Modifier.fillMaxWidth(),visualTransformation=PasswordVisualTransformation())
       Button(onClick={run{api.login(email,password);logged=true}},enabled=!busy&&email.contains("@")&&password.isNotBlank(),modifier=Modifier.fillMaxWidth()){Text(if(busy)"SIGNING IN…" else "SIGN IN")}
      }
     }
     if(error.isNotBlank())Text(error,color=Color.Red,modifier=Modifier.padding(top=12.dp))
     Text("RESTRICTED NETWORK // AUTHORIZED SUPER ADMIN ONLY",color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=10.sp,modifier=Modifier.padding(top=14.dp))
    }
   }else{
    Column(Modifier.fillMaxSize()){
     Row(Modifier.fillMaxWidth().background(NAVY).padding(horizontal=16.dp,vertical=13.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween){
      Column{Text("VISTRARO",color=MaterialTheme.colorScheme.primary,fontWeight=FontWeight.Black,fontSize=21.sp,letterSpacing=2.sp);Text("ROOT CONSOLE  /  ${tab.uppercase()}",color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=9.sp,letterSpacing=1.2.sp)}
      Row(verticalAlignment=Alignment.CenterVertically){Text("● LIVE",color=MaterialTheme.colorScheme.primary,fontSize=10.sp,fontWeight=FontWeight.Bold);TextButton(onClick={lightTheme=!lightTheme;ctx.getSharedPreferences("vistraro_admin_ui",Context.MODE_PRIVATE).edit().putBoolean("light_theme",lightTheme).apply()}){Text(if(lightTheme)"LIGHT" else "HACKER",color=MaterialTheme.colorScheme.primary,fontSize=10.sp)};TextButton(onClick={api.logout();logged=false;selected=null}){Text("EXIT  ↗",color=ALERT,fontSize=10.sp)}}
     }
     Row(Modifier.fillMaxWidth().padding(horizontal=14.dp,vertical=9.dp),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
      Text("SYSTEM STATUS  /  ENCRYPTED SESSION",color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=9.sp,letterSpacing=1.sp)
      TextButton(onClick={refresh()},enabled=!busy){Text(if(busy)"SYNCING…" else "↻ SYNC",color=MaterialTheme.colorScheme.primary,fontSize=10.sp)}
     }
     if(error.isNotBlank())Text(error,color=Color(0xFFB42318),modifier=Modifier.padding(horizontal=16.dp))
     if(note.isNotBlank())Text(note,color=MaterialTheme.colorScheme.primary,modifier=Modifier.padding(horizontal=16.dp))
     when(tab){
      "Overview"->LazyColumn(Modifier.weight(1f).padding(horizontal=14.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
       item{Column(Modifier.fillMaxWidth().background(PANEL, RoundedCornerShape(16.dp)).padding(16.dp)){Text("COMMAND CENTER  /  OVERVIEW",color=MaterialTheme.colorScheme.primary,fontSize=10.sp,letterSpacing=1.8.sp,fontWeight=FontWeight.Bold);Text("Platform at a glance",fontSize=23.sp,fontWeight=FontWeight.Black,color=MaterialTheme.colorScheme.onSurface);Text("Live records from Vistraro control plane",fontSize=11.sp,color=MaterialTheme.colorScheme.onSurfaceVariant);Spacer(Modifier.height(10.dp));Row(verticalAlignment=Alignment.CenterVertically){Text("●",color=MaterialTheme.colorScheme.primary);Text("  SECURE SESSION ACTIVE",color=MaterialTheme.colorScheme.primary,fontSize=10.sp,fontWeight=FontWeight.Bold);Spacer(Modifier.weight(1f));Text(if(busy)"SYNCING" else "CONNECTED",color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=9.sp)}}}
       item{Row(horizontalArrangement=Arrangement.spacedBy(9.dp)){Metric("DOCTORS",doctors.size.toString(),Modifier.weight(1f));Metric("PENDING REVIEW",doctors.count{it.status=="pending"}.toString(),Modifier.weight(1f))}}
       item{Row(horizontalArrangement=Arrangement.spacedBy(9.dp)){Metric("APPOINTMENTS",appointments.size().toString(),Modifier.weight(1f));Metric("BOOKING FEE","₹"+(fee/100.0),Modifier.weight(1f))}}
       item{Text("QUICK OPERATIONS",color=MaterialTheme.colorScheme.primary,fontWeight=FontWeight.Bold,fontSize=10.sp,letterSpacing=1.6.sp)}
       item{ConsoleAction("01","DOCTOR VERIFICATION","Review applications, credentials and documents","OPEN MODULE"){tab="Doctors";selected=null}}
       item{ConsoleAction("02","APPOINTMENT MONITOR","Inspect platform bookings and current statuses","OPEN MODULE"){tab="Appointments";selected=null}}
       item{ConsoleAction("03","PAYMENT MONITOR","Inspect Cashfree collections and split status","OPEN MODULE"){tab="Payments";selected=null}}
       item{ConsoleAction("04","VENDOR SETTLEMENTS","Review settlement batches, UTRs and failures","OPEN MODULE"){tab="Settlements";selected=null}}
       item{ConsoleAction("05","BUSINESS ACCOUNTS","Review professionals, businesses, groups and payout accounts","OPEN MODULE"){tab="Businesses";selected=null}}
       item{ConsoleAction("06","PLATFORM CONFIGURATION","Control booking fee and core settings","OPEN MODULE"){tab="Settings";selected=null}}
       item{Text("LIVE DATA ONLY  ·  NO SIMULATED METRICS",color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=9.sp,letterSpacing=1.sp,modifier=Modifier.padding(vertical=8.dp))}
      }
      "Doctors"->LazyColumn(Modifier.weight(1f).padding(horizontal=14.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
       item{Text("DOCTOR ACCESS CONTROL",fontSize=21.sp,fontWeight=FontWeight.Black,color=MaterialTheme.colorScheme.primary);Text("Select an application to inspect profile, credentials and uploaded proof.",fontSize=11.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)}
       items(doctors){d->Card(Modifier.fillMaxWidth().clickable{run{selected=api.detail(d.id)}},colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface),shape=RoundedCornerShape(12.dp)){Column(Modifier.padding(14.dp)){Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween){Text(d.name,fontWeight=FontWeight.Bold,color=MaterialTheme.colorScheme.onSurface);Text(label(d.status),color=if(d.status=="pending")Color(0xFFB7791F) else TEAL,fontSize=10.sp)};Text(d.specialty+" · "+d.city,color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=11.sp);Text(d.phone,color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=11.sp);Text("VIEW APPLICATION  →",color=MaterialTheme.colorScheme.primary,fontSize=10.sp,fontWeight=FontWeight.Bold,modifier=Modifier.padding(top=8.dp))}}}
      }
      "Appointments"->LazyColumn(Modifier.weight(1f).padding(14.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
       item{Text("GLOBAL APPOINTMENT MONITOR",fontSize=20.sp,fontWeight=FontWeight.Black,color=MaterialTheme.colorScheme.primary)}
       items(appointments.elements()){a->val o=a.asJsonObject;Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface)){Column(Modifier.padding(12.dp)){Text(o.str("booking_code")+" · "+label(o.str("status")),fontWeight=FontWeight.Bold,color=MaterialTheme.colorScheme.onSurface);Text(o.str("patient_name_snapshot")+" · "+o.str("patient_phone_snapshot"),color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=11.sp);Text("Consultation ₹"+((o.get("consultation_fee_paise")?.asInt?:0)/100.0)+" + Platform ₹"+((o.get("booking_fee_paise")?.asInt?:0)/100.0),color=MaterialTheme.colorScheme.primary,fontSize=11.sp)}}}
      }
      "Payments"->LazyColumn(Modifier.weight(1f).padding(14.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
       item{Text("CASHFREE PAYMENT MONITOR",fontSize=20.sp,fontWeight=FontWeight.Black,color=MaterialTheme.colorScheme.primary);Text("Payment collection and Easy Split request status. Requested does not mean settled.",fontSize=11.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)}
       items(payments.elements()){a->val o=a.asJsonObject;Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface)){Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){Text(o.str("provider_order_id").ifBlank{"Payment "+o.str("id").take(8)},fontWeight=FontWeight.Bold,color=MaterialTheme.colorScheme.onSurface);Text("Payment: "+label(o.str("status"))+" · Split: "+label(o.str("split_status")),color=MaterialTheme.colorScheme.primary,fontSize=11.sp);Text("Total ₹"+((o.get("amount_paise")?.asInt?:0)/100.0)+" · Doctor ₹"+((o.get("split_vendor_amount_paise")?.asInt?:0)/100.0)+" · Platform ₹"+((o.get("split_platform_amount_paise")?.asInt?:0)/100.0),color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=11.sp);if(o.str("split_reference").isNotBlank())Text("Split ref: "+o.str("split_reference"),color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=10.sp);if(o.str("split_error").isNotBlank())Text("Error: "+o.str("split_error"),color=ALERT,fontSize=10.sp)} }}
       if(payments.size()==0)item{Text("No payment records found.",color=MaterialTheme.colorScheme.onSurfaceVariant)}
      }
      "Settlements"->LazyColumn(Modifier.weight(1f).padding(14.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
       item{Text("CASHFREE VENDOR SETTLEMENTS",fontSize=20.sp,fontWeight=FontWeight.Black,color=MaterialTheme.colorScheme.primary);Text("Only Cashfree settlement webhook confirmations are shown here.",fontSize=11.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)}
       items(settlements.elements()){a->val o=a.asJsonObject;Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface)){Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){Text(o.str("settlement_id"),fontWeight=FontWeight.Bold,color=MaterialTheme.colorScheme.onSurface);Text("Status: "+label(o.str("status")),color=MaterialTheme.colorScheme.primary,fontSize=11.sp);Text("Vendor: "+o.str("vendor_id"),color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=10.sp);Text("Settlement ₹"+((o.get("settlement_amount_paise")?.asInt?:0)/100.0)+" · Vendor transaction ₹"+((o.get("vendor_transaction_amount_paise")?.asInt?:0)/100.0),color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=11.sp);Text("UTR: "+o.str("utr").ifBlank{"—"},color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=10.sp);Text("Period: "+o.str("payment_from")+" → "+o.str("payment_till"),color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=10.sp)} }}
       if(settlements.size()==0)item{Text("No confirmed vendor settlements yet.",color=MaterialTheme.colorScheme.onSurfaceVariant)}
      }
      "Businesses"->LazyColumn(Modifier.weight(1f).padding(14.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){
       item{Text("UNIVERSAL BUSINESS DIRECTORY",fontSize=20.sp,fontWeight=FontWeight.Black,color=MaterialTheme.colorScheme.primary);Text("Review business profiles and payout account submissions.",fontSize=11.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)}
       item{Text("BUSINESS PROFILES  ·  ${businesses.size()}",color=MaterialTheme.colorScheme.primary,fontWeight=FontWeight.Bold,fontSize=12.sp)}
       items(businesses.elements()){v->val o=v.asJsonObject;Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface),shape=RoundedCornerShape(12.dp)){Column(Modifier.padding(13.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){Text(o.str("display_name"),color=MaterialTheme.colorScheme.onSurface,fontWeight=FontWeight.Bold);Text(o.str("email")+" · "+o.str("phone"),color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=10.sp);Text("Status: "+label(o.str("verification_status"))+" · "+label(o.str("account_status")),color=MaterialTheme.colorScheme.primary,fontSize=11.sp);if(o.str("verification_status")!="approved")Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){Button(onClick={run{api.reviewBusiness(o.str("id"),"approved");businesses=api.businessAccounts();note="Business profile approved."}},enabled=!busy){Text("APPROVE")};OutlinedButton(onClick={run{api.reviewBusiness(o.str("id"),"rejected");businesses=api.businessAccounts();note="Business profile marked for correction."}},enabled=!busy){Text("REJECT")}}}}}
       item{Text("PAYOUT ACCOUNTS  ·  ${payouts.size()}",color=MaterialTheme.colorScheme.primary,fontWeight=FontWeight.Bold,fontSize=12.sp,modifier=Modifier.padding(top=10.dp))}
       items(payouts.elements()){v->val o=v.asJsonObject;Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface),shape=RoundedCornerShape(12.dp)){Column(Modifier.padding(13.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){Text(if(o.str("payout_method")=="upi")"UPI · "+o.str("upi_vpa") else "Bank · ••••"+o.str("bank_account_last4")+" · "+o.str("ifsc_code"),color=MaterialTheme.colorScheme.onSurface,fontWeight=FontWeight.Bold);Text("Holder: "+o.str("account_holder_name")+" · "+label(o.str("verification_status")),color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=11.sp);if(o.str("verification_status")=="pending")Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){Button(onClick={run{api.reviewPayout(o.str("id"),"approved");payouts=api.businessPayouts();note="Payout account verified."}},enabled=!busy){Text("VERIFY")};OutlinedButton(onClick={run{api.reviewPayout(o.str("id"),"rejected");payouts=api.businessPayouts();note="Payout account rejected."}},enabled=!busy){Text("REJECT")}}}}}
      }
      "Notifications"->LazyColumn(Modifier.weight(1f).padding(14.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
       item{Text("ADMIN NOTIFICATION CENTER",fontSize=20.sp,fontWeight=FontWeight.Black,color=MaterialTheme.colorScheme.primary);Text("Urgent settlement alerts and all platform events.",fontSize=11.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)}
       item{Card(colors=CardDefaults.cardColors(containerColor=Color(0xFF24100F)),shape=RoundedCornerShape(14.dp),border=androidx.compose.foundation.BorderStroke(1.dp,Color(0xFFB42318))){Column(Modifier.padding(14.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){Text("SEND URGENT ADMIN ALERT",color=Color(0xFFFF7777),fontWeight=FontWeight.Black,fontSize=13.sp);OutlinedTextField(value=urgentTitle,onValueChange={urgentTitle=it},label={Text("Alert title")},singleLine=true,modifier=Modifier.fillMaxWidth());OutlinedTextField(value=urgentBody,onValueChange={urgentBody=it},label={Text("Urgent message")},minLines=3,modifier=Modifier.fillMaxWidth());Button(onClick={run{if(urgentTitle.isBlank()||urgentBody.isBlank())throw Exception("Enter both title and message");api.sendUrgentAlert(urgentTitle,urgentBody);urgentTitle="";urgentBody="";notifications=api.notifications();note="Urgent alert sent to all authorized Super Admin accounts."}},enabled=!busy&&urgentTitle.isNotBlank()&&urgentBody.isNotBlank(),modifier=Modifier.fillMaxWidth(),colors=ButtonDefaults.buttonColors(containerColor=Color(0xFFB42318))){Text(if(busy)"SENDING…" else "SEND URGENT ALERT")}}}}
       items(notifications.elements()){v->val o=v.asJsonObject;val urgent=o.str("priority")=="urgent";Card(colors=CardDefaults.cardColors(containerColor=if(urgent)Color(0xFF24100F) else PANEL),shape=RoundedCornerShape(12.dp),border=androidx.compose.foundation.BorderStroke(if(urgent)1.5.dp else 1.dp,if(urgent)Color(0xFFB42318) else MaterialTheme.colorScheme.outline)){Column(Modifier.padding(13.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){if(urgent)Text("URGENT · ACTION REQUIRED",color=Color(0xFFFF7777),fontWeight=FontWeight.Black,fontSize=10.sp);Text(o.str("title"),color=MaterialTheme.colorScheme.onSurface,fontWeight=FontWeight.Bold);Text(o.str("body"),color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=12.sp);Text(o.str("category")+" · "+o.str("created_at"),color=if(urgent)Color(0xFFFF7777) else TEAL,fontSize=10.sp);if(o.str("category")=="doctor_settlement"||o.str("category")=="settlement")TextButton(onClick={tab="Settlements"}){Text("OPEN SETTLEMENTS",color=MaterialTheme.colorScheme.primary)};if(o.get("read_at")==null||o.get("read_at").isJsonNull)TextButton(onClick={run{api.markNotificationRead(o.str("id"));notifications=api.notifications()}}){Text("MARK READ",color=MaterialTheme.colorScheme.primary)}}}}
       if(notifications.size()==0)item{Text("No notifications.",color=MaterialTheme.colorScheme.onSurfaceVariant)}
      }

      "Patients"->LazyColumn(Modifier.weight(1f).padding(14.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){
       item{Text("PATIENT DIRECTORY",fontSize=20.sp,fontWeight=FontWeight.Black,color=MaterialTheme.colorScheme.primary);Text("${patients.size()} patient records · search and status management",fontSize=11.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)}
       items(patients.elements()){v->val o=v.asJsonObject;Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface),shape=RoundedCornerShape(12.dp)){Column(Modifier.fillMaxWidth().padding(14.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){Text(o.str("full_name"),color=MaterialTheme.colorScheme.onSurface,fontWeight=FontWeight.Bold,fontSize=15.sp);Text(o.str("phone")+" · "+o.str("city"),color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=12.sp);Text("Status: "+label(o.str("status")),color=MaterialTheme.colorScheme.primary,fontSize=11.sp);Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){listOf("active","suspended","blocked").forEach{st->if(st!=o.str("status"))OutlinedButton(onClick={run{api.updatePatient(o.str("id"),st);patients=api.patients();note="Patient status updated."}},enabled=!busy,contentPadding=PaddingValues(horizontal=10.dp,vertical=6.dp)){Text(label(st),fontSize=10.sp)}}}}}}
       if(patients.size()==0)item{Text("No patient records found.",color=MaterialTheme.colorScheme.onSurfaceVariant)}
      }
      "Clinics"->LazyColumn(Modifier.weight(1f).padding(14.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){
       item{Text("CLINICS & BOOKING",fontSize=20.sp,fontWeight=FontWeight.Black,color=MaterialTheme.colorScheme.primary);Text("${clinics.size()} clinic records · booking mode and availability",fontSize=11.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)}
       items(clinics.elements()){v->val o=v.asJsonObject;Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface),shape=RoundedCornerShape(12.dp)){Column(Modifier.fillMaxWidth().padding(14.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){Text(o.str("name"),color=MaterialTheme.colorScheme.onSurface,fontWeight=FontWeight.Bold,fontSize=15.sp);Text(o.str("address")+" · "+o.str("city"),color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=11.sp);Text("Mode: "+label(o.str("booking_mode"))+" · Collection: "+label(o.str("payment_collection_mode")),color=MaterialTheme.colorScheme.primary,fontSize=11.sp);Text("Hours: "+o.str("opening_time")+" – "+o.str("closing_time")+" · Slot: "+o.str("slot_minutes")+" min",color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=11.sp);Row(verticalAlignment=Alignment.CenterVertically){Text(if(o.get("is_active")?.asBoolean==true)"ACTIVE" else "INACTIVE",color=if(o.get("is_active")?.asBoolean==true)TEAL else ALERT,fontSize=10.sp,fontWeight=FontWeight.Bold);Spacer(Modifier.weight(1f));Switch(checked=o.get("is_active")?.asBoolean==true,onCheckedChange={v2->run{api.toggleClinic(o.str("id"),v2);clinics=api.clinics();note="Clinic availability updated."}},enabled=!busy)}}}}
       if(clinics.size()==0)item{Text("No clinic records found.",color=MaterialTheme.colorScheme.onSurfaceVariant)}
      }
      "Activity"->LazyColumn(Modifier.weight(1f).padding(14.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
       item{Text("ADMIN ACTIVITY LOGS",fontSize=20.sp,fontWeight=FontWeight.Black,color=MaterialTheme.colorScheme.primary);Text("Latest ${activity.size()} recorded administrative events",fontSize=11.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)}
       items(activity.elements()){v->val o=v.asJsonObject;Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface),shape=RoundedCornerShape(10.dp)){Column(Modifier.fillMaxWidth().padding(13.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){Text(label(o.str("action")),color=MaterialTheme.colorScheme.onSurface,fontWeight=FontWeight.Bold);Text((o.str("target_table").ifBlank{"Platform"})+" · "+o.str("target_id").ifBlank{"—"},color=MaterialTheme.colorScheme.primary,fontSize=11.sp);Text(o.str("created_at"),color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=10.sp);val meta=o.get("metadata");if(meta!=null&&!meta.isJsonNull)Text(meta.toString(),color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=10.sp)}}}
       if(activity.size()==0)item{Text("No activity logs found.",color=MaterialTheme.colorScheme.onSurfaceVariant)}
      }
      "Categories"->LazyColumn(Modifier.weight(1f).padding(14.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){
       item{Text("BUSINESS CATEGORIES",fontSize=20.sp,fontWeight=FontWeight.Black,color=MaterialTheme.colorScheme.primary);Text("Create, activate or deactivate registration categories.",fontSize=11.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)}
       item{Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface),shape=RoundedCornerShape(12.dp)){Column(Modifier.padding(14.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){OutlinedTextField(categoryName,{categoryName=it;categorySlug=it.lowercase().trim().replace(Regex("[^a-z0-9]+"),"-").trim('-')},label={Text("Category name")},singleLine=true,modifier=Modifier.fillMaxWidth());OutlinedTextField(categorySlug,{categorySlug=it},label={Text("Slug")},singleLine=true,modifier=Modifier.fillMaxWidth());OutlinedTextField(categoryDescription,{categoryDescription=it},label={Text("Description")},modifier=Modifier.fillMaxWidth());Button(onClick={run{if(categoryName.isBlank()||categorySlug.isBlank())throw Exception("Enter category name and slug");api.addCategory(categoryName,categorySlug,categoryDescription,categories.size()+1);categoryName="";categorySlug="";categoryDescription="";categories=api.categories();note="Category created."}},enabled=!busy&&categoryName.isNotBlank()&&categorySlug.isNotBlank(),modifier=Modifier.fillMaxWidth()){Text("ADD CATEGORY")}}}}
       items(categories.elements()){v->val o=v.asJsonObject;Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface),shape=RoundedCornerShape(10.dp)){Row(Modifier.fillMaxWidth().padding(13.dp),verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f)){Text(o.str("name"),color=MaterialTheme.colorScheme.onSurface,fontWeight=FontWeight.Bold);Text(o.str("slug")+" · "+(if(o.get("is_active")?.asBoolean==true)"Active" else "Inactive"),color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=10.sp)};Switch(checked=o.get("is_active")?.asBoolean==true,onCheckedChange={v2->run{api.toggleCategory(o.str("id"),v2);categories=api.categories()}},enabled=!busy)}}}
      }
      "Fees"->LazyColumn(Modifier.weight(1f).padding(14.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){
       item{Text("PLATFORM COMMISSION & BOOKING FEES",fontSize=19.sp,fontWeight=FontWeight.Black,color=MaterialTheme.colorScheme.primary);Text("Business-specific rules override category rules; category rules override global rules.",fontSize=11.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)}
       item{Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface),shape=RoundedCornerShape(12.dp)){Column(Modifier.padding(14.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){Text("CREATE / REPLACE FEE RULE",color=MaterialTheme.colorScheme.onSurface,fontWeight=FontWeight.Bold);Text("Scope",color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=11.sp);Row(horizontalArrangement=Arrangement.spacedBy(5.dp)){listOf("global","category","business").forEach{v2->FilterChip(selected=ruleScope==v2,onClick={ruleScope=v2;ruleTarget=""},label={Text(label(v2))})}};if(ruleScope!="global"){Text("Target",color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=11.sp);val opts=if(ruleScope=="category")categories.elements() else businesses.elements();opts.forEach{v2->val o=v2.asJsonObject;val id=o.str("id");val nm=o.str(if(ruleScope=="category")"name" else "display_name");if(id.isNotBlank())FilterChip(selected=ruleTarget==id,onClick={ruleTarget=id},label={Text(nm.ifBlank{"Unnamed"})})}};Text("Fee type",color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=11.sp);Row(horizontalArrangement=Arrangement.spacedBy(5.dp)){FilterChip(selected=ruleMode=="percentage",onClick={ruleMode="percentage"},label={Text("Commission %")});FilterChip(selected=ruleMode=="fixed",onClick={ruleMode="fixed"},label={Text("Fixed booking fee")})};OutlinedTextField(ruleValue,{ruleValue=it},label={Text(if(ruleMode=="percentage")"Commission percent" else "Fixed fee ₹")},singleLine=true,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Decimal),modifier=Modifier.fillMaxWidth());Button(onClick={run{val v=ruleValue.toDoubleOrNull()?:throw Exception("Enter a valid fee");if(v<0||(ruleMode=="percentage"&&v>100)||(ruleMode=="fixed"&&v>10000)||v*100%1.0!=0.0)throw Exception("Fee value is outside the allowed range");if(ruleScope!="global"&&ruleTarget.isBlank())throw Exception("Select a target");api.addFeeRule(ruleScope,ruleMode,v,ruleTarget);feeRules=api.feeRules();note="Fee rule saved."}},enabled=!busy&&ruleValue.isNotBlank()&&(ruleScope=="global"||ruleTarget.isNotBlank()),modifier=Modifier.fillMaxWidth()){Text("SAVE FEE RULE")}}}}
       items(feeRules.elements()){v->val o=v.asJsonObject;Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface),shape=RoundedCornerShape(10.dp)){Row(Modifier.fillMaxWidth().padding(13.dp),verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f)){val targetName=try{o.getAsJsonObject("business_accounts")?.str("display_name")?:o.getAsJsonObject("business_categories")?.str("name")?:"Global default"}catch(_:Throwable){"Global default"};Text(targetName,color=MaterialTheme.colorScheme.onSurface,fontWeight=FontWeight.Bold);Text(if(o.str("fee_mode")=="percentage")((o.get("percentage_basis_points")?.asInt?:0)/100.0).toString()+"% commission" else "₹"+((o.get("fixed_fee_paise")?.asInt?:0)/100.0)+" fixed / booking",color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=11.sp);Text(if(o.get("is_active")?.asBoolean==true)"ACTIVE" else "INACTIVE",color=if(o.get("is_active")?.asBoolean==true)TEAL else ALERT,fontSize=9.sp)};if(o.get("is_active")?.asBoolean==true)TextButton(onClick={run{api.deactivateFeeRule(o.str("id"));feeRules=api.feeRules() }},enabled=!busy){Text("DEACTIVATE",color=ALERT)}}}}
      }
      "More"->LazyColumn(Modifier.weight(1f).padding(14.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){item{Text("ADMINISTRATION",fontSize=20.sp,fontWeight=FontWeight.Black,color=MaterialTheme.colorScheme.primary);Text("All Web Admin sections, grouped for mobile navigation",fontSize=11.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)};listOf(Triple("01","Professionals","Doctors and business verification"),Triple("02","Patients","Patient directory and account status"),Triple("03","Appointments","Booking operations"),Triple("04","Clinics","Clinics and booking configuration"),Triple("05","Payments","Collections and split status"),Triple("06","Settlements","Vendor settlement batches"),Triple("07","Activity","Admin audit logs"),Triple("08","Features","Platform feature switches"),Triple("09","Fees","Commission and booking fee rules"),Triple("10","Categories","Business registration categories"),Triple("11","Businesses","Business profiles and payout accounts"),Triple("12","Notifications","Platform and urgent alerts"),Triple("13","Settings","Global booking fee configuration")).forEach{v2->item{ConsoleAction(v2.first,v2.second,v2.third,"OPEN"){tab=when(v2.second){"Professionals"->"Doctors";"Patients"->"Patients";"Appointments"->"Appointments";"Clinics"->"Clinics";"Payments"->"Payments";"Settlements"->"Settlements";"Activity"->"Activity";"Features"->"Features";"Fees"->"Fees";"Categories"->"Categories";"Businesses"->"Businesses";"Notifications"->"Notifications";else->"Settings"};selected=null}}}}
      "Features"->LazyColumn(Modifier.weight(1f).padding(14.dp),verticalArrangement=Arrangement.spacedBy(9.dp)){
       item{Text("PLATFORM FEATURE CONTROL",fontSize=20.sp,fontWeight=FontWeight.Black,color=MaterialTheme.colorScheme.primary);Text("Enable or pause product modules. Changes are stored in the shared platform database and reflected in the web control panel.",fontSize=11.sp,color=MaterialTheme.colorScheme.onSurfaceVariant)}
       items(features.elements()){v->val o=v.asJsonObject;Card(colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface),shape=RoundedCornerShape(12.dp),border=androidx.compose.foundation.BorderStroke(1.dp,MaterialTheme.colorScheme.outline)){Row(Modifier.fillMaxWidth().padding(14.dp),verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){Text(o.str("title"),color=MaterialTheme.colorScheme.onSurface,fontWeight=FontWeight.Bold);Text(o.str("description"),color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=10.sp);Text(if(o.get("enabled")?.asBoolean==true)"ENABLED" else "PAUSED",color=if(o.get("enabled")?.asBoolean==true)TEAL else ALERT,fontSize=9.sp,fontWeight=FontWeight.Bold)};Switch(checked=o.get("enabled")?.asBoolean==true,onCheckedChange={enabled->run{api.setFeature(o.str("feature_key"),enabled);features=api.features();note=o.str("title")+(if(enabled)" enabled." else " paused.")}},enabled=!busy)}}}
       if(features.size()==0)item{Text("No feature flags found. Apply the platform feature migration.",color=ALERT)}
      }
      "Settings"->Column(Modifier.weight(1f).padding(18.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
       Text("PLATFORM CONFIGURATION",fontSize=20.sp,fontWeight=FontWeight.Black,color=MaterialTheme.colorScheme.primary)
       Text("This amount is added to each new patient QR booking. Existing bookings keep their saved fee.",color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=12.sp)
       OutlinedTextField(feeInput,{feeInput=it},label={Text("Fee in INR")},singleLine=true,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Decimal),modifier=Modifier.fillMaxWidth())
       Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){listOf("5","10","15").forEach{OutlinedButton(onClick={feeInput=it}){Text("₹$it")}}}
       Button(onClick={run{val v=feeInput.toDoubleOrNull()?:throw Exception("Enter a valid amount");if(v<0||v>1000||v*100%1.0!=0.0)throw Exception("Fee must be ₹0–₹1,000 with up to 2 decimals");api.saveFee((v*100).toInt());fee=(v*100).toInt();note="Platform booking fee updated."}},enabled=!busy,modifier=Modifier.fillMaxWidth()){Text(if(busy)"SAVING…" else "SAVE PLATFORM FEE")}
       Text("Current saved fee: ₹"+(fee/100.0),color=MaterialTheme.colorScheme.primary,fontWeight=FontWeight.Bold)
      }
     }
     NavigationBar(containerColor=NAVY,contentColor=TEAL){listOf("Overview","Doctors","Businesses","Payments","More").forEach{item->NavigationBarItem(selected=tab==item,onClick={tab=item;selected=null},icon={Text(when(item){"Overview"->"⌂";"Doctors"->"⌘";"Businesses"->"▦";"Payments"->"₹";else->"⋯"},fontSize=19.sp)},label={Text(item,fontSize=10.sp)},colors=NavigationBarItemDefaults.colors(selectedIconColor=TEAL,selectedTextColor=TEAL,indicatorColor=GRID,unselectedIconColor=MUTED,unselectedTextColor=MUTED))}}
    }
    if(selected!=null)DoctorReviewDialog(selected!!,busy,{selected=null},{url->try{ctx.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(url)))}catch(_:Throwable){}},{id,status->run{api.setDoctorStatus(id,status);doctors=api.doctors();selected=null;note="Doctor status updated."}})
   }
  }
 }
}

@Composable private fun ConsoleAction(number:String,title:String,detail:String,action:String,onClick:()->Unit){
 Card(Modifier.fillMaxWidth().clickable(onClick=onClick),colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface),shape=RoundedCornerShape(14.dp),border=androidx.compose.foundation.BorderStroke(1.dp,MaterialTheme.colorScheme.outline)){
  Row(Modifier.fillMaxWidth().padding(14.dp),verticalAlignment=Alignment.CenterVertically){
   Text(number,color=MaterialTheme.colorScheme.primary,fontSize=22.sp,fontWeight=FontWeight.Black)
   Spacer(Modifier.width(13.dp))
   Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){Text(title,color=MaterialTheme.colorScheme.onSurface,fontSize=12.sp,fontWeight=FontWeight.Bold,letterSpacing=1.sp);Text(detail,color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=10.sp)}
   Text(action+"  →",color=MaterialTheme.colorScheme.primary,fontSize=9.sp,fontWeight=FontWeight.Bold)
  }
 }
}
@Composable private fun Metric(title:String,value:String,modifier:Modifier=Modifier){
 Card(modifier,colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface),shape=RoundedCornerShape(12.dp),border=androidx.compose.foundation.BorderStroke(1.dp,MaterialTheme.colorScheme.outline)){Column(Modifier.padding(14.dp)){Text(title,color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=9.sp,letterSpacing=1.sp);Text(value,color=MaterialTheme.colorScheme.primary,fontSize=25.sp,fontWeight=FontWeight.Black)}}
}

@Composable private fun DoctorReviewDialog(detail:Detail,busy:Boolean,onClose:()->Unit,onOpen:(String)->Unit,onStatus:(String,String)->Unit){
 val d=detail.doctor
 AlertDialog(onDismissRequest=onClose,title={Text("Doctor application review",fontWeight=FontWeight.Bold)},text={
  Column(Modifier.heightIn(max=520.dp)){
   LazyColumn(verticalArrangement=Arrangement.spacedBy(5.dp)){
    item{Text(d.str("full_name")+" · "+d.str("status"),color=MaterialTheme.colorScheme.primary,fontWeight=FontWeight.Bold)}
    listOf("phone","email","date_of_birth","gender","specialty","registration_number","qualification","experience_years","bio","clinic_address","city","state","consultation_fee_paise","rejection_reason").forEach{k->item{val v=d.get(k);if(v!=null&&!v.isJsonNull)Text(label(k)+": "+if(k=="consultation_fee_paise")"₹"+(v.asInt/100.0) else v.asString,color=MaterialTheme.colorScheme.onSurface,fontSize=12.sp)}} 
    item{Text("CLINICS",color=MaterialTheme.colorScheme.primary,fontWeight=FontWeight.Bold)}
    items(detail.clinics.elements()){c->val o=c.asJsonObject;Text(o.str("name")+" · "+o.str("address")+" · "+o.str("city"),color=MaterialTheme.colorScheme.onSurface,fontSize=12.sp)}
    item{Text("VERIFICATION DOCUMENTS",color=MaterialTheme.colorScheme.primary,fontWeight=FontWeight.Bold)}
    items(detail.documents){doc->Column{Text(label(doc.type)+": "+doc.name,color=MaterialTheme.colorScheme.onSurface,fontSize=12.sp);doc.url?.let{url->TextButton(onClick={onOpen(url)}){Text("OPEN DOCUMENT")}}?:Text("Document link unavailable",color=MaterialTheme.colorScheme.onSurfaceVariant,fontSize=10.sp)}}
    item{Text("CLINIC HOLIDAYS",color=MaterialTheme.colorScheme.primary,fontWeight=FontWeight.Bold)}
    items(detail.holidays.elements()){h->val o=h.asJsonObject;Text(o.str("holiday_date")+" · "+o.str("reason"),color=MaterialTheme.colorScheme.onSurface,fontSize=11.sp)}
    item{Text("WEEKLY SCHEDULE",color=MaterialTheme.colorScheme.primary,fontWeight=FontWeight.Bold)}
    items(detail.schedules.elements()){s->val o=s.asJsonObject;Text("Day "+o.get("weekday").asInt+": "+o.str("start_time")+" – "+o.str("end_time"),color=MaterialTheme.colorScheme.onSurface,fontSize=11.sp)}
   }
  }
 },confirmButton={Row(horizontalArrangement=Arrangement.spacedBy(4.dp)){TextButton(enabled=!busy,onClick={onStatus(d.str("id"),"verified")}){Text("APPROVE")};TextButton(enabled=!busy,onClick={onStatus(d.str("id"),"rejected")}){Text("REJECT")};TextButton(enabled=!busy,onClick={onStatus(d.str("id"),"suspended")}){Text("SUSPEND")}}},dismissButton={TextButton(onClick=onClose){Text("CLOSE")}})
}
