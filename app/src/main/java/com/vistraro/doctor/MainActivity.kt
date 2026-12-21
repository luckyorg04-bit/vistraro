package com.vistraro.doctor

// Patient payments are collected by Vistraro; doctor settlements are manual. Wallet balance is ledger-backed and requests require recorded payout KYC consent.

// Platform booking fee is fetched from the shared Super Admin setting. Manual settlements only.
// CI rebuild checkpoint: doctor email/password authentication.
import android.Manifest
import android.app.DatePickerDialog
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.location.Geocoder
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Looper
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import android.net.Uri
import android.os.Bundle
import android.os.Build
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.core.tween
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.ui.text.style.TextOverflow
import androidx.core.view.WindowCompat
import androidx.core.content.ContextCompat
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Logout
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.CalendarToday
import androidx.compose.material.icons.filled.ViewList
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.google.gson.JsonObject
import com.google.gson.JsonArray
import com.google.gson.JsonParser
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import java.util.concurrent.TimeUnit

@SuppressLint("MissingPermission")
private suspend fun requestFreshLocation(ctx:Context):Location? {
 val fine=ContextCompat.checkSelfPermission(ctx,Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED
 val coarse=ContextCompat.checkSelfPermission(ctx,Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED
 if(!fine&&!coarse)return null
 val manager=ctx.getSystemService(Context.LOCATION_SERVICE) as LocationManager
 val providers=manager.getProviders(true)
 return withTimeoutOrNull(12000L){
  suspendCancellableCoroutine{continuation->
   val listener=object:LocationListener{
    override fun onLocationChanged(location:Location){if(continuation.isActive){continuation.resume(location);manager.removeUpdates(this)}}
    override fun onProviderEnabled(provider:String){}
    override fun onProviderDisabled(provider:String){}
    @Deprecated("Deprecated in Android") override fun onStatusChanged(provider:String?,status:Int,extras:Bundle?){}
   }
   continuation.invokeOnCancellation{manager.removeUpdates(listener)}
   var requested=false
   providers.forEach{provider->try{manager.requestSingleUpdate(provider,listener,Looper.getMainLooper());requested=true}catch(_:Throwable){}}
   if(!requested&&continuation.isActive)continuation.resume(null)
  }
 }
}

private const val BOOKING_BASE_URL = "https://pleasant-forestgreen-toad-77.hostingersite.com"
private val BG=Color(0xFFEAF2FF); private val PANEL=Color(0xFFF8FBFF); private val MINT=Color(0xFF0866E8); private val BLUE=Color(0xFF0B2E6F); private val WHITE=Color(0xFF0B2E6F); private val MUTED=Color(0xFF334155)
class MainActivity:ComponentActivity(){override fun onCreate(savedInstanceState:Bundle?){super.onCreate(savedInstanceState);WindowCompat.setDecorFitsSystemWindows(window,true);if(Build.VERSION.SDK_INT>=33&&ContextCompat.checkSelfPermission(this,Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS),4101)};setContent{DoctorApp(this)}}}
private data class Profile(val id:String,val name:String,val status:String,val specialty:String,val email:String="",val phone:String="",val registrationNumber:String="",val qualification:String="",val experience:Int=0,val city:String="",val state:String="",val profileImageUrl:String="",val bio:String="",val dob:String="",val gender:String="")
private data class SettlementPreference(val mode:String="platform_managed",val upi:String="",val method:String="upi",val accountHolder:String="",val bankAccount:String="",val ifsc:String="",val bankName:String="",val pan:String="",val termsAccepted:Boolean=false)
private data class Clinic(val id:String,val name:String,val qr:String,val address:String="",val city:String="",val phone:String="",val feePaise:Int=0,val opening:String="09:00:00",val closing:String="18:00:00",val slot:Int=15,val bookingEnabled:Boolean=true,val bookingMode:String="queue",val timezone:String="Asia/Kolkata",val paymentCollectionMode:String="platform")
private data class Doc(val type:String,val uri:Uri,val name:String,val mime:String)
private fun JsonObject.stringValue(key:String, default:String=""):String { val e=get(key) ?: return default; return if(e.isJsonNull || !e.isJsonPrimitive) default else e.asString }
private fun JsonObject.intValue(key:String, default:Int=0):Int { val e=get(key) ?: return default; return try { if(e.isJsonNull || !e.isJsonPrimitive) default else e.asInt } catch(_:Throwable) { default } }
private fun JsonObject.boolValue(key:String, default:Boolean=false):Boolean { val e=get(key) ?: return default; return try { if(e.isJsonNull || !e.isJsonPrimitive) default else e.asBoolean } catch(_:Throwable) { default } }
private fun qrBitmap(value:String,size:Int=560):Bitmap { val hints=mapOf(EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M,EncodeHintType.MARGIN to 4);val matrix=QRCodeWriter().encode(value,BarcodeFormat.QR_CODE,size,size,hints);val bmp=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);for(y in 0 until size)for(x in 0 until size)bmp.setPixel(x,y,if(matrix[x,y]) android.graphics.Color.rgb(11,46,111) else android.graphics.Color.WHITE);return bmp }


private fun writeQrPdf(ctx:Context,uri:Uri,doctor:Profile,clinic:Clinic,bookingUrl:String,template:Int){
 val doc=PdfDocument()
 try{
  val page=doc.startPage(PdfDocument.PageInfo.Builder(595,842,1).create());val c=page.canvas;val p=Paint(Paint.ANTI_ALIAS_FLAG)
  fun fill(color:Int){p.color=color;p.style=Paint.Style.FILL}
  fun text(value:String,x:Float,y:Float,size:Float,color:Int,bold:Boolean=true,align:Paint.Align=Paint.Align.CENTER){fill(color);p.textSize=size;p.textAlign=align;p.typeface=android.graphics.Typeface.create("sans-serif",if(bold)android.graphics.Typeface.BOLD else android.graphics.Typeface.NORMAL);c.drawText(value,x,y,p)}
  fun round(l:Float,t:Float,r:Float,b:Float,rad:Float,color:Int){fill(color);c.drawRoundRect(l,t,r,b,rad,rad,p)}
  val navy=0xFF0B2E6F.toInt();val blue=0xFF1E6BFF.toInt();val qr=qrBitmap(bookingUrl,720)
  when(template){
   1->{fill(0xFFF4F8FF.toInt());c.drawColor(p.color);round(0f,0f,595f,300f,0f,navy);fill(0xFF1E6BFF.toInt());c.drawOval(340f,185f,680f,340f,p);text("✚",70f,90f,36f,0xFFFFFFFF.toInt());text("Book Your Appointment",297f,210f,31f,0xFFFFFFFF.toInt());text("Dr. "+doctor.name,297f,365f,27f,navy);text(clinic.name,297f,399f,19f,blue,false);round(125f,430f,470f,775f,28f,0xFFFFFFFF.toInt());round(130f,435f,465f,770f,24f,0xFFBBD7FF.toInt());c.drawBitmap(qr,null,android.graphics.Rect(150,455,445,750),p);round(0f,790f,595f,842f,0f,0xFF22D3EE.toInt());text("Scan to book",297f,824f,18f,0xFFFFFFFF.toInt())}
   2->{fill(0xFFECFDF5.toInt());c.drawColor(p.color);fill(0xFF10B981.toInt());c.drawOval(390f,-70f,680f,220f,p);fill(0xFFA3E635.toInt());c.drawOval(-100f,650f,180f,930f,p);text("♥ 〰",297f,90f,30f,0xFF059669.toInt());text("Dr. "+doctor.name,297f,180f,27f,0xFF064E3B.toInt());text("❧",297f,220f,23f,0xFF10B981.toInt());text(clinic.name,297f,258f,19f,0xFF059669.toInt(),false);round(112f,300f,483f,725f,30f,0xFF10B981.toInt());round(127f,315f,468f,710f,22f,0xFFFFFFFF.toInt());c.drawBitmap(qr,null,android.graphics.Rect(145,333,450,638),p);round(115f,755f,480f,810f,24f,0xFF059669.toInt());text("Scan to book",297f,790f,18f,0xFFFFFFFF.toInt())}
   3->{val colors=android.graphics.LinearGradient(0f,0f,595f,842f, intArrayOf(0xFF4C1D95.toInt(),0xFF7C3AED.toInt(),0xFFF97316.toInt()),null,android.graphics.Shader.TileMode.CLAMP);p.shader=colors;c.drawRect(0f,0f,595f,842f,p);p.shader=null;fill(0x33FFFFFF);c.drawCircle(520f,100f,115f,p);c.drawCircle(40f,650f,150f,p);text("Scan & Book",297f,140f,34f,0xFFFFFFFF.toInt());text("Dr. "+doctor.name,297f,205f,25f,0xFFFFFFFF.toInt());text(clinic.name,297f,240f,19f,0xFFFED7AA.toInt(),false);round(110f,285f,485f,690f,38f,0x66FFFFFF);round(125f,300f,470f,675f,30f,0xFFFFFFFF.toInt());c.drawBitmap(qr,null,android.graphics.Rect(145,320,450,625),p);round(205f,735f,390f,790f,26f,0xFFF97316.toInt());text("Scan to book",297f,770f,17f,0xFFFFFFFF.toInt())}
   else->{val shader=android.graphics.LinearGradient(0f,0f,595f,0f,0xFF0F766E.toInt(),0xFF2563EB.toInt(),android.graphics.Shader.TileMode.CLAMP);p.shader=shader;c.drawRect(0f,0f,595f,190f,p);p.shader=null;text("Dr. "+doctor.name,297f,83f,27f,0xFFFFFFFF.toInt());text(clinic.name,297f,125f,18f,0xFFE0F2FE.toInt(),false);val rows=listOf("1  Scan the QR code","2  Pay a small booking fee online","3  Pay the consultation fee at the clinic","4  Allow ring and alert notifications");val cs=intArrayOf(0xFF2563EB.toInt(),0xFF10B981.toInt(),0xFFF97316.toInt(),0xFF8B5CF6.toInt());rows.forEachIndexed{i,line->val y=225f+i*78f;round(40f,y-35f,555f,y+32f,16f,0xFFF1F5F9.toInt());fill(cs[i]);c.drawCircle(78f,y,20f,p);text((i+1).toString(),78f,y+7f,17f,0xFFFFFFFF.toInt());text(line,115f,y+5f,14f,navy,false,Paint.Align.LEFT)};round(165f,565f,430f,830f,22f,0xFF0F766E.toInt());round(175f,575f,420f,820f,16f,0xFFFFFFFF.toInt());c.drawBitmap(qr,null,android.graphics.Rect(190,590,405,805),p);text("Scan to book",297f,825f,12f,0xFF0F766E.toInt())}
  }
  doc.finishPage(page);ctx.contentResolver.openOutputStream(uri)?.use{doc.writeTo(it)}?:throw Exception("Could not open PDF destination.")
 }finally{doc.close()}
}
private val helpFaqs=listOf(
 "Notifications are not coming" to "Open Android Settings > Apps > Vistraro Doctor > Notifications and allow notifications. Enable sound and vibration, then reopen the app.",
 "QR code is not scanning" to "Increase screen brightness, clean the camera lens and scan the complete QR. You can also share the booking link from Clinic & QR.",
 "Payment failed or money was deducted" to "Do not pay again immediately. Check booking and payment status. If money was deducted but the booking is missing, contact support with the payment reference.",
 "Booking is not showing" to "Refresh the app and check the selected service date. Confirm that the booking was completed and payment succeeded.",
 "How do I change my fees?" to "Open More > Fees & Payments, update the consultation fee and save. The platform booking fee is controlled by the Vistraro administrator.",
 "How do I download the QR PDF?" to "Open More > Clinic & QR, select a design template and tap Download A4 PDF. Choose a location on your device.",
 "How do I edit my profile?" to "Open More > Professional profile, update the available fields and tap Save Profile.",
 "I forgot my password or cannot log in" to "Check your registered sign-in details and internet connection. If access is still unavailable, contact Vistraro support.",
 "How do I cancel or reschedule a booking?" to "Open Appointments and locate the booking. Contact the patient or support if the booking cannot be changed in the app.",
 "The app is slow or not loading" to "Check your internet connection, close unused apps and reopen Vistraro Doctor. Contact support if the issue continues.",
 "How do I update clinic timings?" to "Open More > Clinic schedule, update opening and closing times, then save.",
 "How do I add or block a time slot?" to "Open Clinic schedule and review booking mode and slot duration. Contact support if date blocking is unavailable.",
 "How do I see earnings and payouts?" to "Open More > Earnings to review wallet summary, available balance and settlement history.",
 "How do I use the queue desk?" to "Open Queue, review the waiting list and tap Next Patient only when ready to call the next eligible patient.",
 "How do I mark a patient completed?" to "Open Appointments, find the patient and use the available status action to mark the consultation completed.",
 "How do I enable ring and alerts?" to "Allow Vistraro Doctor notifications in Android Settings. Enable sound and vibration and keep notification volume turned up.",
 "How do I change the booking mode?" to "Open More > Clinic schedule, choose Live queue or Fixed slots, and save.",
 "How do I update the consultation fee?" to "Open More > Fees & Payments, enter the new consultation fee in rupees and save.",
 "How do I log out or switch account?" to "Open More and tap Sign Out. Then sign in with the other doctor account.",
 "How do I contact support?" to "Open More > Need Help? and choose Call, WhatsApp or Email."
)

private class Api(private val ctx:Context){
 private val prefs=ctx.getSharedPreferences("doctor_auth",Context.MODE_PRIVATE)
 private val http=OkHttpClient.Builder().connectTimeout(20,TimeUnit.SECONDS).readTimeout(30,TimeUnit.SECONDS).build()
 private val base=BuildConfig.SUPABASE_URL.trimEnd('/'); private val key=BuildConfig.SUPABASE_PUBLISHABLE_KEY
 private var access:String?=null; private var uid:String?=null
 fun restore():Boolean{access=prefs.getString("access",null);uid=prefs.getString("uid",null);return access!=null&&uid!=null}
 fun logout(){access=null;uid=null;prefs.edit().clear().apply()}
 private suspend fun performReq(path:String,method:String,body:String?,extra:Map<String,String>,mime:String):Pair<Int,String> = withContext(Dispatchers.IO){
  val b=Request.Builder().url(base+"/"+path).header("apikey",key).header("Accept","application/json")
  access?.let{b.header("Authorization","Bearer "+it)};extra.forEach{(k,v)->b.header(k,v)}
  val rb=body?.toRequestBody(mime.toMediaType())
  when(method){"POST"->b.post(rb?: "{}".toRequestBody("application/json".toMediaType()));"PATCH"->b.patch(rb?: "{}".toRequestBody("application/json".toMediaType()));"DELETE"->b.delete();else->b.get()}
  http.newCall(b.build()).execute().use{it.code to (it.body?.string()?: "")}
 }
 private suspend fun refreshSession():Boolean{
  val refresh=prefs.getString("refresh",null)?:return false
  val payload=JsonObject().apply{addProperty("refresh_token",refresh)}
  val(c,raw)=withContext(Dispatchers.IO){
   val request=Request.Builder().url(base+"/auth/v1/token?grant_type=refresh_token").header("apikey",key).header("Content-Type","application/json").post(payload.toString().toRequestBody("application/json".toMediaType())).build()
   http.newCall(request).execute().use{it.code to (it.body?.string()?: "")}
  }
  if(c !in 200..299)return false
  return try{saveSession(raw);true}catch(_:Throwable){false}
 }
 private suspend fun req(path:String,method:String="GET",body:String?=null,extra:Map<String,String> = emptyMap(),mime:String="application/json"):Pair<Int,String>{
  val first=performReq(path,method,body,extra,mime)
  if(first.first==401 && !path.startsWith("auth/v1/") && refreshSession())return performReq(path,method,body,extra,mime)
  return first
 }
private fun msg(raw:String,fallback:String):String=try{
  val parsed=JsonParser.parseString(raw)
  if(!parsed.isJsonObject) fallback else {
   val o=parsed.asJsonObject
   fun value(k:String):String?{val e=o.get(k)?:return null;if(e.isJsonNull||!e.isJsonPrimitive)return null;return e.asString.takeIf{it.isNotBlank()}}
   value("message")?:value("msg")?:value("error_description")?:value("details")?:value("hint")?:value("error")?:fallback
  }
 }catch(_:Throwable){fallback}

 private fun saveSession(raw:String){
  val o=JsonParser.parseString(raw).asJsonObject
  val token=o.get("access_token")?.asString?:throw Exception("Authentication response did not include a session.")
  val user=o.getAsJsonObject("user")?:throw Exception("Authentication response did not include a user.")
  val userId=user.get("id")?.asString?:throw Exception("User ID missing from authentication response.")
  access=token;uid=userId
  prefs.edit().clear().putString("access",token).putString("uid",userId).putString("refresh",o.get("refresh_token")?.takeUnless{it.isJsonNull}?.asString).apply()
 }
 suspend fun debugPhoneSignIn(phone:String){
  if(!BuildConfig.DEBUG)throw Exception("Testing phone sign-in is disabled in production builds.")
  val clean=phone.filter{it.isDigit()}
  if(clean.length !in 10..15)throw Exception("Enter a valid phone number.")
  val payload=JsonObject().apply{add("data",JsonObject().apply{addProperty("phone_number",clean);addProperty("auth_mode","vistraro_debug_otp")})}
  val(c,raw)=withContext(Dispatchers.IO){
   val request=Request.Builder().url(base+"/auth/v1/signup").header("apikey",key).header("Content-Type","application/json").post(payload.toString().toRequestBody("application/json".toMediaType())).build()
   http.newCall(request).execute().use{it.code to (it.body?.string()?: "")}
  }
  if(c !in 200..299)throw Exception(msg(raw,"Testing sign-in needs Supabase Anonymous Sign-Ins enabled."))
  val response=JsonParser.parseString(raw).asJsonObject
  if(!response.has("access_token")||response.get("access_token").isJsonNull)throw Exception("Supabase did not create a testing session. Enable Anonymous Sign-Ins in Supabase Auth settings.")
  saveSession(raw)
 }
 suspend fun signInEmail(email:String,password:String){
  val clean=email.trim().lowercase()
  if(!android.util.Patterns.EMAIL_ADDRESS.matcher(clean).matches())throw Exception("Enter a valid email address.")
  if(password.isBlank())throw Exception("Enter your password.")
  val payload=JsonObject().apply{addProperty("email",clean);addProperty("password",password)}
  val(c,raw)=withContext(Dispatchers.IO){
   val request=Request.Builder().url(base+"/auth/v1/token?grant_type=password").header("apikey",key).header("Content-Type","application/json").post(payload.toString().toRequestBody("application/json".toMediaType())).build()
   http.newCall(request).execute().use{it.code to (it.body?.string()?: "")}
  }
  if(c !in 200..299)throw Exception(msg(raw,"Email or password is incorrect."))
  saveSession(raw)
 }
 suspend fun signUpEmail(email:String,password:String):Boolean{
  val clean=email.trim().lowercase()
  if(!android.util.Patterns.EMAIL_ADDRESS.matcher(clean).matches())throw Exception("Enter a valid email address.")
  if(password.length<8)throw Exception("Password must contain at least 8 characters.")
  val payload=JsonObject().apply{addProperty("email",clean);addProperty("password",password)}
  val(c,raw)=withContext(Dispatchers.IO){
   val request=Request.Builder().url(base+"/auth/v1/signup").header("apikey",key).header("Content-Type","application/json").post(payload.toString().toRequestBody("application/json".toMediaType())).build()
   http.newCall(request).execute().use{it.code to (it.body?.string()?: "")}
  }
  if(c !in 200..299)throw Exception(msg(raw,"Doctor account could not be created."))
  val response=JsonParser.parseString(raw).asJsonObject
  if(response.has("access_token")&&!response.get("access_token").isJsonNull){
   saveSession(raw)
   return true
  }
  return false
 }
 suspend fun sendPasswordReset(email:String){
  val clean=email.trim().lowercase()
  if(!android.util.Patterns.EMAIL_ADDRESS.matcher(clean).matches())throw Exception("Enter a valid email address first.")
  val payload=JsonObject().apply{addProperty("email",clean)}
  val(c,raw)=withContext(Dispatchers.IO){
   val request=Request.Builder().url(base+"/auth/v1/recover").header("apikey",key).header("Content-Type","application/json").post(payload.toString().toRequestBody("application/json".toMediaType())).build()
   http.newCall(request).execute().use{it.code to (it.body?.string()?: "")}
  }
  if(c !in 200..299)throw Exception(msg(raw,"Password reset email could not be sent."))
 }
 suspend fun profile():Profile?{
  val(c,raw)=req("rest/v1/doctors?select=id,full_name,status,specialty,email,phone,registration_number,qualification,experience_years,city,state,profile_image_url,bio,date_of_birth,gender&auth_user_id=eq."+uid+"&limit=1")
  if(c !in 200..299)throw Exception(msg(raw,"Profile load failed"))
  val a=JsonParser.parseString(raw).asJsonArray;if(a.size()==0)return null
  val o=a[0].asJsonObject;val doctorId=o.stringValue("id");if(doctorId.isBlank())throw Exception("Doctor profile response is missing its ID.");return Profile(doctorId,o.stringValue("full_name"),o.stringValue("status","pending"),o.stringValue("specialty"),o.stringValue("email"),o.stringValue("phone"),o.stringValue("registration_number"),o.stringValue("qualification"),o.intValue("experience_years"),o.stringValue("city"),o.stringValue("state"),o.stringValue("profile_image_url"),o.stringValue("bio"),o.stringValue("date_of_birth"),o.stringValue("gender"))
 }
 suspend fun register(v:Map<String,String>,docs:List<Doc>){
  val userId=uid?:throw Exception("Session expired. Please sign in again.")
  val d=JsonObject().apply{
   addProperty("auth_user_id",userId);addProperty("full_name",v["name"]);addProperty("email",v["email"]);addProperty("phone",v["phone"])
   addProperty("specialty",if(v["specialty"]=="Other")v["specialty_other"] else v["specialty"]);addProperty("registration_number",v["reg"]);addProperty("qualification",if(v["qualification"]=="Other")v["qualification_other"] else v["qualification"]);addProperty("experience_years",(if(v["experience"]=="Other")v["experience_other"] else v["experience"])?.takeWhile{it.isDigit()}?.toIntOrNull()?:0)
   addProperty("bio",v["bio"]);addProperty("date_of_birth",v["dob"]?.takeIf{it.matches(Regex("^\\d{2}/\\d{2}/\\d{4}$"))}?.let{val parts=it.split("/");parts[2]+"-"+parts[1]+"-"+parts[0]});addProperty("gender",if(v["gender"]=="Other")v["gender_other"] else v["gender"])
   addProperty("clinic_address",v["address"]);addProperty("city",v["city"]);addProperty("state",v["state"])
   addProperty("consultation_fee_paise",(((if(v["fee"]=="Other")v["fee_other"] else v["fee"])?.toDoubleOrNull()?:0.0)*100).toInt());addProperty("booking_fee_paise",((v["booking"]?.toDoubleOrNull()?:0.0)*100).toInt())
   addProperty("profile_completed",true)
  }
  val existing=profile()
  val doctorId:String
  if(existing==null){
   val(c,raw)=req("rest/v1/doctors?select=id","POST",d.toString(),mapOf("Prefer" to "return=representation"))
   if(c !in 200..299)throw Exception(msg(raw,"Doctor registration failed"))
   doctorId=try{JsonParser.parseString(raw).asJsonArray[0].asJsonObject.get("id").asString}catch(_:Throwable){throw Exception("Doctor profile was saved but the server did not return its ID. Sign in again and continue.")}
  }else{
   val(c,raw)=req("rest/v1/doctors?auth_user_id=eq."+userId,"PATCH",d.toString(),mapOf("Prefer" to "return=representation"))
   if(c !in 200..299)throw Exception(msg(raw,"Existing doctor profile could not be updated"))
   doctorId=existing.id
  }
  val clinic=JsonObject().apply{
   addProperty("doctor_id",doctorId);addProperty("name",v["clinic"]);addProperty("address",v["address"]);addProperty("city",v["city"]);addProperty("state",v["state"]);addProperty("postal_code",v["postal"]);addProperty("phone",v["clinic_phone"]?.takeIf{it.isNotBlank()}?:v["phone"])
   addProperty("consultation_fee_paise",(((if(v["fee"]=="Other")v["fee_other"] else v["fee"])?.toDoubleOrNull()?:0.0)*100).toInt());addProperty("booking_fee_paise",((v["booking"]?.toDoubleOrNull()?:0.0)*100).toInt())
   addProperty("opening_time",v["opening"]);addProperty("closing_time",v["closing"]);addProperty("slot_minutes",(if(v["slot"]=="Other")v["slot_other"] else v["slot"])?.toIntOrNull()?:15)
  }
  val(ec,er)=req("rest/v1/clinics?select=id&doctor_id=eq."+doctorId+"&limit=1")
  if(ec !in 200..299)throw Exception("Doctor profile saved, but clinic lookup failed: "+msg(er,"Clinic lookup failed"))
  val existingClinic=try{JsonParser.parseString(er).asJsonArray.firstOrNull()?.asJsonObject?.get("id")?.asString}catch(_:Throwable){null}
  val(cc,cr)=if(existingClinic!=null)req("rest/v1/clinics?id=eq."+existingClinic,"PATCH",clinic.toString()) else{
   clinic.addProperty("qr_slug",UUID.randomUUID().toString().replace("-","").take(12))
   req("rest/v1/clinics","POST",clinic.toString())
  }
  if(cc !in 200..299)throw Exception("Doctor profile saved, but clinic setup failed: "+msg(cr,"Clinic error"))
  if(v["payout_skip"]=="true")saveSettlementConsentOnly(doctorId) else saveSettlementPreference(doctorId,v["payout_method"].orEmpty(),v["payout_upi"].orEmpty(),v["account_holder"].orEmpty(),v["bank_account"].orEmpty(),v["ifsc"].orEmpty(),v["bank_name"].orEmpty(),v["pan"].orEmpty())
  for(doc in docs){
   val bytes=withContext(Dispatchers.IO){ctx.contentResolver.openInputStream(doc.uri)?.use{it.readBytes()}?:throw Exception("Cannot read "+doc.name)}
   if(bytes.size>10*1024*1024)throw Exception("File exceeds 10 MB: "+doc.name)
   val safe=doc.name.replace(Regex("[^A-Za-z0-9._-]"),"_");val path=userId+"/"+doctorId+"/"+doc.type+"_"+safe
   val(up,ur)=withContext(Dispatchers.IO){
    val b=Request.Builder().url(base+"/storage/v1/object/doctor-verification/"+path).header("apikey",key).header("Authorization","Bearer "+access).header("Content-Type",doc.mime).header("x-upsert","true").post(bytes.toRequestBody(doc.mime.toMediaType()))
    http.newCall(b.build()).execute().use{it.code to (it.body?.string()?: "")}
   }
   if(up !in 200..299)throw Exception("Upload failed: "+msg(ur,"Storage error"))
   val row=JsonObject().apply{addProperty("doctor_id",doctorId);addProperty("document_type",doc.type);addProperty("storage_path",path);addProperty("original_file_name",doc.name)}
   val(qc,qr)=req("rest/v1/doctor_documents?select=id&doctor_id=eq."+doctorId+"&document_type=eq."+doc.type+"&limit=1")
   if(qc !in 200..299)throw Exception("Document lookup failed: "+msg(qr,"Database error"))
   val existingDocId=try{JsonParser.parseString(qr).asJsonArray.firstOrNull()?.asJsonObject?.get("id")?.asString}catch(_:Throwable){null}
   val(dc,dr)=if(existingDocId!=null)req("rest/v1/doctor_documents?id=eq."+existingDocId,"PATCH",row.toString()) else req("rest/v1/doctor_documents","POST",row.toString())
   if(dc !in 200..299)throw Exception("Document record failed: "+msg(dr,"Database error"))
  }
 }
 suspend fun updateProfile(id:String,v:Map<String,String>,photo:Uri?){
  val body=JsonObject().apply{
   addProperty("full_name",v["name"]);addProperty("email",v["email"]);addProperty("phone",v["phone"])
   addProperty("specialty",v["specialty"]);addProperty("registration_number",v["reg"]);addProperty("qualification",v["qualification"])
   addProperty("experience_years",v["experience"]?.toIntOrNull()?:0);addProperty("bio",v["bio"])
   addProperty("date_of_birth",v["dob"]?.takeIf{it.isNotBlank()});addProperty("gender",v["gender"])
   addProperty("city",v["city"]);addProperty("state",v["state"])
  }
  val(c,raw)=req("rest/v1/doctors?id=eq."+id,"PATCH",body.toString())
  if(c !in 200..299)throw Exception(msg(raw,"Doctor profile could not be updated"))
  if(photo!=null){
   val mime=ctx.contentResolver.getType(photo)?:"image/jpeg"
   if(mime !in listOf("image/jpeg","image/png","image/webp"))throw Exception("Choose a JPG, PNG or WebP profile photo.")
   val ext=when(mime){"image/png"->"png";"image/webp"->"webp";else->"jpg"}
   val bytes=withContext(Dispatchers.IO){ctx.contentResolver.openInputStream(photo)?.use{it.readBytes()}?:throw Exception("Could not read selected photo")}
   if(bytes.size>5*1024*1024)throw Exception("Profile photo must be 5 MB or smaller.")
   val path=id+"/profile."+ext
   val(up,ur)=withContext(Dispatchers.IO){
    val b=Request.Builder().url(base+"/storage/v1/object/doctor-profile-images/"+path).header("apikey",key).header("Authorization","Bearer "+access).header("Content-Type",mime).header("x-upsert","true").post(bytes.toRequestBody(mime.toMediaType()))
    http.newCall(b.build()).execute().use{it.code to (it.body?.string()?: "")}
   }
   if(up !in 200..299)throw Exception("Profile photo upload failed: "+msg(ur,"Storage error"))
   val imageUrl=base+"/storage/v1/object/public/doctor-profile-images/"+path+"?v="+System.currentTimeMillis()
   val(ic,ir)=req("rest/v1/doctors?id=eq."+id,"PATCH",JsonObject().apply{addProperty("profile_image_url",imageUrl)}.toString())
   if(ic !in 200..299)throw Exception("Photo uploaded but profile image could not be saved: "+msg(ir,"Database error"))
  }
 }
 suspend fun clinics(id:String):List<Clinic>{
  val(c,raw)=req("rest/v1/clinics?select=id,name,qr_slug,address,city,phone,consultation_fee_paise,opening_time,closing_time,slot_minutes,booking_enabled,booking_mode,timezone,payment_collection_mode&doctor_id=eq."+id+"&order=created_at.asc")
  if(c !in 200..299)throw Exception(msg(raw,"Clinic fetch failed"))
  return JsonParser.parseString(raw).asJsonArray.map{val o=it.asJsonObject;Clinic(o.stringValue("id"),o.stringValue("name"),o.stringValue("qr_slug"),o.stringValue("address"),o.stringValue("city"),o.stringValue("phone"),o.intValue("consultation_fee_paise"),o.stringValue("opening_time","09:00:00"),o.stringValue("closing_time","18:00:00"),o.intValue("slot_minutes",15),o.boolValue("booking_enabled",true),o.stringValue("booking_mode","queue"),o.stringValue("timezone","Asia/Kolkata"),o.stringValue("payment_collection_mode","platform"))}
 }
 suspend fun updateClinic(id:String,name:String,address:String,city:String,phone:String,feePaise:Int,opening:String,closing:String,slot:Int,enabled:Boolean,mode:String,paymentMode:String){
  val body=JsonObject().apply{addProperty("name",name);addProperty("address",address);addProperty("city",city);addProperty("phone",phone);addProperty("consultation_fee_paise",feePaise);addProperty("opening_time",opening);addProperty("closing_time",closing);addProperty("slot_minutes",slot);addProperty("booking_enabled",enabled);addProperty("booking_mode",mode);addProperty("payment_collection_mode","platform")}
  val(c,raw)=req("rest/v1/clinics?id=eq."+id,"PATCH",body.toString(),mapOf("Prefer" to "return=representation"))
  if(c !in 200..299)throw Exception(msg(raw,"Clinic settings could not be saved"))
 }
 suspend fun settlementPreference(doctorId:String):SettlementPreference{
  val(c,raw)=req("rest/v1/doctor_settlement_preferences?select=settlement_mode,payout_upi_vpa,payout_method,account_holder_name,bank_account_number,ifsc_code,bank_name,pan_number,terms_accepted&doctor_id=eq."+doctorId+"&limit=1")
  if(c !in 200..299)throw Exception(msg(raw,"Settlement settings could not be loaded"))
  val a=JsonParser.parseString(raw).asJsonArray
  if(a.size()==0)return SettlementPreference()
  val o=a[0].asJsonObject
  return SettlementPreference(o.stringValue("settlement_mode","platform_managed"),o.stringValue("payout_upi_vpa"),o.stringValue("payout_method","upi"),o.stringValue("account_holder_name"),o.stringValue("bank_account_number"),o.stringValue("ifsc_code"),o.stringValue("bank_name"),o.stringValue("pan_number"),o.boolValue("terms_accepted"))
 }
 suspend fun saveSettlementPreference(doctorId:String,method:String,upi:String,holder:String,account:String,ifsc:String,bank:String,pan:String){
  if(method !in listOf("upi","bank"))throw Exception("Choose UPI or bank account details.")
  if(method=="upi"&&!Regex("^[A-Za-z0-9._-]{1,50}@[A-Za-z0-9.-]{2,50}$").matches(upi.trim()))throw Exception("Enter a valid UPI ID.")
  if(method=="bank"&&(holder.isBlank()||!Regex("^[0-9]{8,24}$").matches(account.trim())||bank.isBlank()||!Regex("^[A-Z]{4}0[A-Z0-9]{6}$").matches(ifsc.trim().uppercase())))throw Exception("Enter account holder name, valid account number and IFSC.")
  if(!Regex("^[A-Z]{5}[0-9]{4}[A-Z]$").matches(pan.trim().uppercase()))throw Exception("Enter a valid PAN for payout KYC.")
  val now=utcIsoNow()
  val body=JsonObject().apply{addProperty("doctor_id",doctorId);addProperty("settlement_mode","platform_managed");addProperty("payout_method",method);addProperty("payout_upi_vpa",if(method=="upi")upi.trim() else null);addProperty("account_holder_name",holder.trim().takeIf{it.isNotBlank()});addProperty("bank_account_number",account.trim().takeIf{it.isNotBlank()});addProperty("ifsc_code",ifsc.trim().uppercase().takeIf{it.isNotBlank()});addProperty("bank_name",bank.trim().takeIf{it.isNotBlank()});addProperty("pan_number",pan.trim().uppercase());addProperty("terms_accepted",true);addProperty("terms_version","2026-12-17");addProperty("terms_accepted_at",now);addProperty("consent_at",now)}
  val(c,raw)=req("rest/v1/doctor_settlement_preferences?on_conflict=doctor_id","POST",body.toString(),mapOf("Prefer" to "resolution=merge-duplicates,return=minimal"))
  if(c !in 200..299)throw Exception(msg(raw,"Payout and KYC details could not be saved"))
 }
 suspend fun saveSettlementConsentOnly(doctorId:String){
  val now=utcIsoNow()
  val body=JsonObject().apply{addProperty("doctor_id",doctorId);addProperty("settlement_mode","platform_managed");addProperty("terms_accepted",true);addProperty("terms_version","2026-12-17");addProperty("terms_accepted_at",now);addProperty("consent_at",now)}
  val(c,raw)=req("rest/v1/doctor_settlement_preferences?on_conflict=doctor_id","POST",body.toString(),mapOf("Prefer" to "resolution=ignore-duplicates,return=minimal"))
  if(c !in 200..299)throw Exception(msg(raw,"Terms and conditions could not be saved"))
 }
 suspend fun walletSummary():JsonObject{val(c,raw)=req("rest/v1/rpc/get_doctor_wallet_summary","POST","{}");if(c !in 200..299)throw Exception(msg(raw,"Doctor wallet could not be loaded"));return JsonParser.parseString(raw).asJsonObject}
 suspend fun requestSettlement():JsonObject{val(c,raw)=req("rest/v1/rpc/request_doctor_settlement","POST","{}");if(c !in 200..299)throw Exception(msg(raw,"Settlement request could not be submitted"));return JsonParser.parseString(raw).asJsonObject}
 suspend fun settlementHistory(doctorId:String):JsonArray{val(c,raw)=req("rest/v1/doctor_settlement_requests?select=id,amount_paise,status,payment_reference,admin_note,receipt_path,requested_at,processed_at,updated_at&doctor_id=eq."+doctorId+"&order=requested_at.desc&limit=50");if(c !in 200..299)throw Exception(msg(raw,"Settlement history could not be loaded"));val rows=JsonParser.parseString(raw).asJsonArray;for(row in rows){val o=row.asJsonObject;val path=o.stringValue("receipt_path");if(path.isNotBlank()){val body=JsonObject().apply{addProperty("expiresIn",3600)};val(sc,sr)=req("storage/v1/object/sign/doctor-settlement-receipts/"+Uri.encode(path,"/"),"POST",body.toString());if(sc in 200..299){try{val signed=JsonParser.parseString(sr).asJsonObject.stringValue("signedURL");o.addProperty("receipt_url",base+"/storage/v1"+signed)}catch(_:Throwable){}}}};return rows}
 suspend fun doctorNotifications(doctorId:String):JsonArray{val(c,raw)=req("rest/v1/doctor_notifications?select=id,title,body,category,data,read_at,created_at&doctor_id=eq."+doctorId+"&order=created_at.desc&limit=20");if(c !in 200..299)throw Exception(msg(raw,"Notifications could not be loaded"));return JsonParser.parseString(raw).asJsonArray}
 suspend fun bookingFeeRupees():Double{
  val(c,raw)=req("rest/v1/rpc/get_public_booking_fee","POST","{}")
  if(c !in 200..299)return 0.0
  val value=JsonParser.parseString(raw)
  if(value.isJsonNull || !value.isJsonPrimitive || !value.asJsonPrimitive.isNumber) return 0.0
  return value.asInt.coerceAtLeast(0)/100.0
 }
 suspend fun appointments(id:String):List<JsonObject>{
  val(c,raw)=req("rest/v1/appointments?select=id,booking_code,patient_id,token_number,status,starts_at,patient_name_snapshot,patient_phone_snapshot,consultation_fee_paise,booking_fee_paise,service_date,payment_required,payments(status,split_status,split_vendor_amount_paise)&doctor_id=eq."+id+"&order=service_date.desc,token_number.asc&limit=1000")
  if(c !in 200..299)throw Exception(msg(raw,"Appointment fetch failed"))
  return JsonParser.parseString(raw).asJsonArray.map{it.asJsonObject}
 }
 suspend fun syncQueue(clinic:String,doctor:String):Triple<Int,Int,Boolean>{
  val(q,raw)=req("rest/v1/rpc/get_doctor_queue","POST",JsonObject().apply{addProperty("p_clinic_id",clinic)}.toString())
  if(q !in 200..299)throw Exception(msg(raw,"Queue state unavailable"))
  val a=JsonParser.parseString(raw).asJsonArray;if(a.size()==0)return Triple(0,0,true)
  val o=a[0].asJsonObject;return Triple(o.get("current_token").asInt,o.get("last_token").asInt,o.get("is_accepting")?.asBoolean?:true)
 }
 suspend fun next(clinic:String):Int{val(c,raw)=req("rest/v1/rpc/advance_clinic_token","POST",JsonObject().apply{addProperty("p_clinic_id",clinic)}.toString());if(c !in 200..299)throw Exception(msg(raw,"Next patient failed"));return JsonParser.parseString(raw).asInt}
 suspend fun notifyPatientTurn(clinic:String,token:Int):Int{val body=JsonObject().apply{addProperty("clinic_id",clinic);addProperty("token_number",token)};val(c,raw)=req("functions/v1/notify-patient-turn","POST",body.toString());if(c !in 200..299)throw Exception(msg(raw,"Patient notification failed"));val result=JsonParser.parseString(raw);if(!result.isJsonObject)throw Exception("Patient notification returned an invalid response.");val obj=result.asJsonObject;if(obj.has("error"))throw Exception(obj.get("error").asString);val sent=obj.intValue("sent",0);if(sent<=0)throw Exception(obj.stringValue("message","Patient has not enabled turn alerts for this booking."));return sent}
 suspend fun toggle(clinic:String,enabled:Boolean){val(c,raw)=req("rest/v1/rpc/set_clinic_queue_accepting","POST",JsonObject().apply{addProperty("p_clinic_id",clinic);addProperty("p_accepting",enabled)}.toString());if(c !in 200..299)throw Exception(msg(raw,"Queue setting failed"))}
 suspend fun appointmentStatus(id:String,status:String){val(c,raw)=req("rest/v1/appointments?id=eq."+id,"PATCH",JsonObject().apply{addProperty("status",status)}.toString());if(c !in 200..299)throw Exception(msg(raw,"Appointment update failed"))}
}

private fun utcIsoNow():String = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",java.util.Locale.US).apply{timeZone=java.util.TimeZone.getTimeZone("UTC")}.format(java.util.Date())

private fun safeDoctorError(error:Throwable):String {
 val message=error.message?.trim().orEmpty()
 val lower=message.lowercase()
 val technical=listOf("pgrst","sqlstate","permission denied","postgrest","schema cache","violates foreign key","violates check constraint","row-level security","duplicate key","invalid input syntax","relation public.","column public.","rest/v1/","functions/v1/","stack trace")
 if(message.isBlank()||technical.any{lower.contains(it)})return "We couldn't complete that action. Please try again. If the issue continues, contact Vistraro support."
 return message.take(180)
}


@Composable private fun DoctorApp(ctx:Context){
 val api=remember{Api(ctx)};val scope=rememberCoroutineScope()
 var logged by remember{mutableStateOf(api.restore())};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var note by remember{mutableStateOf("")}
 var phone by remember{mutableStateOf("")};var otp by remember{mutableStateOf("")};var otpSent by remember{mutableStateOf(false)}
 var profile by remember{mutableStateOf<Profile?>(null)};var clinics by remember{mutableStateOf(listOf<Clinic>())};var appointments by remember{mutableStateOf(listOf<JsonObject>())};var settlement by remember{mutableStateOf(SettlementPreference())};var walletSummary by remember{mutableStateOf(JsonObject())};var settlementHistory by remember{mutableStateOf(JsonArray())};var doctorNotifications by remember{mutableStateOf(JsonArray())}
 var clinicId by remember{mutableStateOf("")};var current by remember{mutableIntStateOf(0)};var last by remember{mutableIntStateOf(0)};var accepting by remember{mutableStateOf(true)};var platformFee by remember{mutableStateOf(0.0)}
 val fields=remember{mutableStateMapOf<String,String>().apply{putAll(mapOf("name" to "","email" to "","phone" to "","dob" to "","gender" to "","specialty" to "","reg" to "","qualification" to "","experience" to "","bio" to "","clinic" to "","address" to "","city" to "","state" to "","postal" to "","fee" to "0","booking" to "0","opening" to "09:00:00","closing" to "18:00:00","slot" to "15","payout_method" to "upi","payout_upi" to "","account_holder" to "","bank_account" to "","ifsc" to "","bank_name" to "","pan" to "","terms_accepted" to "false","payout_skip" to "false"))}}
 var docs by remember{mutableStateOf(listOf<Doc>())};var docType by remember{mutableStateOf("medical_registration")}
 fun task(block:suspend()->Unit){scope.launch{busy=true;error="";note="";try{block()}catch(t:Throwable){error=safeDoctorError(t)}finally{busy=false}}}
 fun refresh(){task{profile=api.profile();platformFee=api.bookingFeeRupees();if(profile!=null){settlement=api.settlementPreference(profile!!.id);walletSummary=api.walletSummary();settlementHistory=api.settlementHistory(profile!!.id);doctorNotifications=api.doctorNotifications(profile!!.id);clinics=api.clinics(profile!!.id);appointments=api.appointments(profile!!.id);if(clinicId.isBlank())clinicId=clinics.firstOrNull()?.id?:"";if(clinicId.isNotBlank()&&profile!!.status in listOf("active","verified")){val q=api.syncQueue(clinicId,profile!!.id);current=q.first;last=q.second;accepting=q.third}else{current=0;accepting=false}}}}
 LaunchedEffect(logged){if(logged)refresh()}
 LaunchedEffect(logged,clinicId,profile?.id,profile?.status){if(logged&&profile!=null&&profile!!.status in listOf("active","verified")&&clinicId.isNotBlank()){while(true){try{val q=api.syncQueue(clinicId,profile!!.id);current=q.first;last=q.second;accepting=q.third;appointments=api.appointments(profile!!.id);settlementHistory=api.settlementHistory(profile!!.id);doctorNotifications=api.doctorNotifications(profile!!.id);walletSummary=api.walletSummary();settlement=api.settlementPreference(profile!!.id)}catch(_:Throwable){};delay(5000)}}}
 LaunchedEffect(logged,profile?.id,profile?.status){if(logged&&profile!=null&&profile!!.status !in listOf("active","verified","rejected","suspended","blocked")){while(true){delay(10000);try{val latest=api.profile();if(latest!=null&&latest.status!=profile!!.status){profile=latest;if(latest.status in listOf("active","verified"))refresh()}}catch(_:Throwable){}}}}
 MaterialTheme(colorScheme=lightColorScheme(primary=MINT,secondary=BLUE,background=BG,surface=PANEL,onSurface=WHITE,error=Color(0xFFB42318))){
  Surface(Modifier.fillMaxSize(),color=BG){
    if(!logged) Auth(phone,otp,otpSent,busy,error,{phone=it.filter{ch->ch.isDigit()}.take(15)},{otp=it.filter{ch->ch.isDigit()}.take(6)},{if(phone.filter{it.isDigit()}.length !in 10..15)error="Enter a valid phone number." else {otpSent=true;error=""}},{task{if(!BuildConfig.DEBUG)throw Exception("Testing OTP is available only in debug builds.");if(otp!="123456")throw Exception("Incorrect OTP. For testing, enter 123456.");api.debugPhoneSignIn(phone);fields["phone"]=phone;logged=true;note="Testing session created. Complete your doctor profile."}})
   else if(profile==null&&!busy)Registration(fields,docs,docType,busy,error,{docType=it},{docs=it}){task{api.register(fields.toMap(),docs);profile=api.profile();note="Application submitted for Super Admin review."}}
   else if(profile==null)Box(Modifier.fillMaxSize(),contentAlignment=Alignment.Center){CircularProgressIndicator(color=MINT)}
   else if(profile!!.status in listOf("rejected","suspended","blocked"))Pending(profile!!,busy,error,{refresh()},{api.logout();logged=false;profile=null})
   else Dashboard(profile!!,clinics,appointments,clinicId,current,last,accepting,platformFee,settlement,walletSummary,settlementHistory,doctorNotifications,busy,error,note,{clinicId=it},{task{val previous=current;val advanced=api.next(clinicId);appointments=api.appointments(profile!!.id);if(advanced>previous){current=advanced;android.media.ToneGenerator(android.media.AudioManager.STREAM_NOTIFICATION,100).startTone(android.media.ToneGenerator.TONE_PROP_ACK,450);note="Token #"+current+" started.";try{val sent=api.notifyPatientTurn(clinicId,current);note="Token #"+current+" started. Patient turn alert delivered to "+sent+" device(s)."}catch(alertError:Throwable){note="Token #"+current+" started, but patient alert was not delivered: "+safeDoctorError(alertError)}}else{current=advanced;note="No eligible paid patient is waiting in the queue."}}},{task{api.toggle(clinicId,!accepting);accepting=!accepting}},{refresh()},{id,s->task{api.appointmentStatus(id,s);appointments=api.appointments(profile!!.id)}},{name,address,city,phone,fee,opening,closing,slot,enabled,mode,paymentMode->task{api.updateClinic(clinicId,name,address,city,phone,((fee.toDoubleOrNull()?:0.0)*100).toInt(),opening,closing,slot.toIntOrNull()?:15,enabled,mode,paymentMode);profile=api.profile()?:profile;clinics=api.clinics(profile!!.id);note="Clinic settings saved. Consultation fee synchronized across doctor and clinic records."}},{api.logout();logged=false;profile=null},{values,photo->task{api.updateProfile(profile!!.id,values,photo);profile=api.profile();note="Professional profile saved."}},{method,upi,holder,account,ifsc,bank,pan->task{api.saveSettlementPreference(profile!!.id,method,upi,holder,account,ifsc,bank,pan);settlement=api.settlementPreference(profile!!.id);walletSummary=api.walletSummary();note="Payout KYC details saved."}},
 {task{val result=api.requestSettlement();walletSummary=api.walletSummary();settlementHistory=api.settlementHistory(profile!!.id);doctorNotifications=api.doctorNotifications(profile!!.id);note="Settlement request received. Please allow up to 10 minutes for review and processing."}},profile!!.status !in listOf("active","verified"))
  }
 }
}

@Composable private fun Auth(phone:String,otp:String,otpSent:Boolean,busy:Boolean,error:String,onPhone:(String)->Unit,onOtp:(String)->Unit,onSendOtp:()->Unit,onVerify:()->Unit){
 Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding().verticalScroll(rememberScrollState()).padding(horizontal=20.dp, vertical=18.dp),verticalArrangement=Arrangement.Center){
  Text("Vistraro",color=WHITE,fontSize=32.sp,fontWeight=FontWeight.Bold,letterSpacing=0.2.sp)
  Text("DOCTOR PORTAL",color=BLUE,fontSize=12.sp,fontWeight=FontWeight.SemiBold,letterSpacing=1.5.sp)
  Spacer(Modifier.height(24.dp))
  Card(colors=CardDefaults.cardColors(containerColor=PANEL),shape=RoundedCornerShape(22.dp)){
   Column(Modifier.padding(20.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
    Text("Welcome, Doctor",color=WHITE,fontSize=23.sp,fontWeight=FontWeight.Bold)
    Text("Enter your mobile number to continue to your doctor workspace.",color=MUTED,fontSize=13.sp)
    OutlinedTextField(phone,onPhone,label={Text("Phone number")},modifier=Modifier.fillMaxWidth(),singleLine=true,enabled=!busy,placeholder={Text("Enter mobile number")})
    if(otpSent){
     OutlinedTextField(otp,onOtp,label={Text("6-digit OTP")},modifier=Modifier.fillMaxWidth(),singleLine=true,enabled=!busy,placeholder={Text("Enter OTP")})
     Text("Testing mode: use OTP 123456.",color=MINT,fontSize=12.sp,fontWeight=FontWeight.SemiBold)
     Button(onClick=onVerify,enabled=!busy&&otp.length==6,modifier=Modifier.fillMaxWidth().height(52.dp)){Text(if(busy)"PLEASE WAIT" else "VERIFY & CONTINUE")}
     TextButton(onClick=onSendOtp,enabled=!busy,modifier=Modifier.align(Alignment.End)){Text("Change / resend number")}
    }else{
     Button(onClick=onSendOtp,enabled=!busy&&phone.filter{it.isDigit()}.length in 10..15,modifier=Modifier.fillMaxWidth().height(52.dp)){Text(if(busy)"PLEASE WAIT" else "CONTINUE")}
    }
    if(error.isNotBlank())Text(error,color=Color(0xFFB42318),fontSize=12.sp)
   }
  }
  Spacer(Modifier.height(14.dp))
  Text("Debug build • Testing OTP only • Production authentication remains protected",color=MUTED,fontSize=11.sp)
 }
}
@SuppressLint("MissingPermission")
@Composable private fun Registration(f:Map<String,String>,docs:List<Doc>,type:String,busy:Boolean,error:String,onType:(String)->Unit,onDocs:(List<Doc>)->Unit,onSubmit:()->Unit){
 val ctx=androidx.compose.ui.platform.LocalContext.current
 val state=f as androidx.compose.runtime.snapshots.SnapshotStateMap<String,String>
 var step by remember{mutableIntStateOf(1)}
 var pinStatus by remember{mutableStateOf("")}
 val scope=rememberCoroutineScope()
 val locationPermission=rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()){grants->
  if(grants[Manifest.permission.ACCESS_FINE_LOCATION]==true||grants[Manifest.permission.ACCESS_COARSE_LOCATION]==true)scope.launch{
   try{
    val loc=requestFreshLocation(ctx)
    val addr=loc?.let{withContext(Dispatchers.IO){Geocoder(ctx,Locale.getDefault()).getFromLocation(it.latitude,it.longitude,1)?.firstOrNull()}}
    if(addr!=null){
     state["address"]=listOfNotNull(addr.subLocality,addr.thoroughfare,addr.featureName).distinct().joinToString(", ")
     state["city"]=addr.locality?:addr.subAdminArea.orEmpty()
     state["state"]=addr.adminArea.orEmpty()
     state["postal"]=addr.postalCode.orEmpty()
     pinStatus="Current location fetched. Verify the address and PIN code."
    }else pinStatus="Could not fetch a fresh location. Enter PIN and address manually."
   }catch(_:Throwable){pinStatus="Location lookup failed. Enter PIN and address manually."}
  }else pinStatus="Location permission is needed to fetch your current address. You can enter it manually."
 }
 val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->if(uri!=null){val name=uri.lastPathSegment?.substringAfterLast('/')?:"document";val mime=ctx.contentResolver.getType(uri)?:"application/pdf";onDocs(docs.filterNot{it.type==type}+Doc(type,uri,name,mime))}}
 LaunchedEffect(state["postal"]){
  val pin=state["postal"].orEmpty()
  if(pin.length==6&&pin.all{it.isDigit()}){
   pinStatus="Finding PIN code address..."
   try{
    val raw=withContext(Dispatchers.IO){OkHttpClient().newCall(Request.Builder().url("https://api.postalpincode.in/pincode/"+pin).build()).execute().use{it.body?.string().orEmpty()}}
    val po=JsonParser.parseString(raw).asJsonArray.firstOrNull()?.asJsonObject?.getAsJsonArray("PostOffice")?.firstOrNull()?.asJsonObject
    if(po!=null){state["city"]=po.get("District")?.asString.orEmpty();state["state"]=po.get("State")?.asString.orEmpty();pinStatus="Location found: "+state["city"]+", "+state["state"]}
    else pinStatus="PIN not found. Enter address manually."
   }catch(_:Throwable){pinStatus="Could not fetch PIN details. Enter manually."}
  }else pinStatus=""
 }
 Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding().padding(horizontal=16.dp, vertical=12.dp)){
  Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=PANEL),shape=RoundedCornerShape(18.dp)){Column(Modifier.fillMaxWidth().padding(horizontal=16.dp, vertical=14.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){
   Text("DOCTOR REGISTRATION",color=MINT,fontSize=20.sp,fontWeight=FontWeight.Black)
   Text("Four-step guided registration",color=MUTED,fontSize=12.sp)
   Row(Modifier.fillMaxWidth().padding(top=10.dp),horizontalArrangement=Arrangement.spacedBy(8.dp)){(1..4).forEach{n->Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(5.dp)){Text(when(n){1->"PERSONAL";2->"CLINIC";3->"DOCUMENTS";else->"PAYOUT & KYC"},color=if(step==n)MINT else MUTED,fontSize=8.sp,fontWeight=FontWeight.Bold,maxLines=1,overflow=TextOverflow.Ellipsis);Box(Modifier.fillMaxWidth().height(5.dp).background(if(step>=n)MINT else Color(0xFFE2E8F0),RoundedCornerShape(8.dp)))}}}
  }}
  LazyColumn(Modifier.weight(1f).fillMaxWidth().padding(top=10.dp),contentPadding=PaddingValues(bottom=12.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
   if(step==1){
    item{Head("1. PERSONAL & PROFESSIONAL DETAILS")}
    listOf("name" to "Full name","email" to "Email address","phone" to "Mobile number").forEach{(k,l)->item{Field(l,state[k].orEmpty()){state[k]=it}}}
    item{DateOfBirthField(state["dob"].orEmpty()){state["dob"]=it}}
    item{ChoiceField("Gender",state["gender"].orEmpty(),listOf("Male","Female","Other")){state["gender"]=it;state["gender_other"]=""}}
    if(state["gender"]=="Other")item{Field("Specify gender",state["gender_other"].orEmpty()){state["gender_other"]=it}}
    item{ChoiceField("Specialization",state["specialty"].orEmpty(),listOf("General Physician","Cardiologist","Dermatologist","Dentist","Pediatrician","Gynecologist","Orthopedic","Neurologist","Psychiatrist","ENT","Ophthalmologist","Other")){state["specialty"]=it;state["specialty_other"]=""}}
    if(state["specialty"]=="Other")item{Field("Specify specialization",state["specialty_other"].orEmpty()){state["specialty_other"]=it}}
    item{Field("Medical registration number",state["reg"].orEmpty()){state["reg"]=it}}
    item{ChoiceField("Qualification",state["qualification"].orEmpty(),listOf("MBBS","BDS","BAMS","BHMS","BUMS","MD","MS","DNB","MDS","DM","MCh","Other")){state["qualification"]=it;state["qualification_other"]=""}}
    if(state["qualification"]=="Other")item{Field("Specify qualification",state["qualification_other"].orEmpty()){state["qualification_other"]=it}}
    item{ChoiceField("Experience (years)",state["experience"].orEmpty(),listOf("0","1","2","3","4","5","6-10","11-15","16-20","20+","Other")){state["experience"]=it}}
    item{Field("Professional bio (optional)",state["bio"].orEmpty()){state["bio"]=it}}
   }else if(step==2){
    item{Head("2. CLINIC & CONSULTATION SETUP")}
    item{Field("Clinic / Hospital name",state["clinic"].orEmpty()){state["clinic"]=it}}
    item{OutlinedButton(onClick={if(ContextCompat.checkSelfPermission(ctx,Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED||ContextCompat.checkSelfPermission(ctx,Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED){scope.launch{try{val loc=requestFreshLocation(ctx);val addr=loc?.let{withContext(Dispatchers.IO){Geocoder(ctx,Locale.getDefault()).getFromLocation(it.latitude,it.longitude,1)?.firstOrNull()}};if(addr!=null){state["address"]=listOfNotNull(addr.subLocality,addr.thoroughfare).distinct().joinToString(", ");state["city"]=addr.locality?:addr.subAdminArea.orEmpty();state["state"]=addr.adminArea.orEmpty();state["postal"]=addr.postalCode.orEmpty();pinStatus="Current location fetched. Verify the address before continuing."}else pinStatus="Could not fetch a fresh location. Enter your PIN and address manually."}catch(_:Throwable){pinStatus="Location lookup failed."}}}else locationPermission.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION))},modifier=Modifier.fillMaxWidth()){Text("USE CURRENT LOCATION")}}
    item{Field("6-digit PIN code",state["postal"].orEmpty()){state["postal"]=it.filter{c->c.isDigit()}.take(6)}}
    if(pinStatus.isNotBlank())item{Text(pinStatus,color=MINT,fontSize=11.sp)}
    item{Field("Street / locality",state["address"].orEmpty()){state["address"]=it}}
    item{Field("City / District",state["city"].orEmpty()){state["city"]=it}}
    item{Field("State",state["state"].orEmpty()){state["state"]=it}}
    item{Field("Clinic contact number",state["clinic_phone"].orEmpty()){state["clinic_phone"]=it}}
    item{ChoiceField("Consultation fee (₹)",state["fee"].orEmpty(),listOf("0","100","200","300","400","500","700","1000","1500","Other")){state["fee"]=it}}
    item{Field("Opening time (HH:MM)",state["opening"].orEmpty()){state["opening"]=it}}
    item{Field("Closing time (HH:MM)",state["closing"].orEmpty()){state["closing"]=it}}
    item{ChoiceField("Slot duration (minutes)",state["slot"].orEmpty(),listOf("10","15","20","30","45","60","Other")){state["slot"]=it}}
   }else if(step==3){
    item{Head("3. DOCUMENTS & VERIFICATION")}
    item{Text("PDF, JPG or PNG • maximum 10 MB each",color=MUTED,fontSize=12.sp)}
    item{Column(verticalArrangement=Arrangement.spacedBy(8.dp)){listOf("medical_registration","degree_certificate","identity_proof","clinic_proof").forEach{key->val file=docs.firstOrNull{it.type==key};Card(colors=CardDefaults.cardColors(containerColor=PANEL),shape=RoundedCornerShape(12.dp)){Row(Modifier.fillMaxWidth().padding(12.dp),verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f)){Text(key.replace("_"," ").replaceFirstChar{it.uppercase()},color=WHITE,fontWeight=FontWeight.SemiBold,fontSize=12.sp);Text(file?.name?: "PDF / JPG / PNG · Max 10 MB",color=MUTED,fontSize=10.sp)};OutlinedButton(onClick={onType(key);picker.launch(arrayOf("application/pdf","image/jpeg","image/png"))}){Text(if(file!=null)"REPLACE" else "UPLOAD",fontSize=10.sp)}}}}}}
    items(docs){Text("✓ "+it.type.replace("_"," ")+": "+it.name,color=MINT,fontSize=11.sp)}
    item{Text("Upload any 3 of the 4 verification documents. Admin approval is required before dashboard access.",color=MUTED,fontSize=11.sp)}
   }else{
    item{Head("4. PAYOUT DETAILS, KYC & CONSENT")}
    item{Text("All patient payments are collected by Vistraro. Your consultation earnings are paid manually after you request settlement.",color=MUTED,fontSize=11.sp)}
    item{Text("Choose how you want to receive settlements",color=MUTED,fontSize=12.sp)}
    item{Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(10.dp)){FilterChip(selected=state["payout_method"]=="upi"&&state["payout_skip"]!="true",onClick={state["payout_method"]="upi";state["payout_skip"]="false";state["account_holder"]="";state["bank_account"]="";state["ifsc"]="";state["bank_name"]=""},label={Text("UPI ID")},modifier=Modifier.weight(1f));FilterChip(selected=state["payout_method"]=="bank"&&state["payout_skip"]!="true",onClick={state["payout_method"]="bank";state["payout_skip"]="false";state["payout_upi"]=""},label={Text("Bank Account")},modifier=Modifier.weight(1f))}}
    if(state["payout_skip"]=="true"){
     item{Text("You can add UPI or bank details later from the Settlement section.",color=BLUE,fontSize=11.sp)}
    }else if(state["payout_method"]=="bank"){
     item{Field("Account holder name",state["account_holder"].orEmpty()){state["account_holder"]=it}}
     item{Field("Bank account number",state["bank_account"].orEmpty()){state["bank_account"]=it.filter{c->c.isDigit()}.take(24)}}
     item{Field("IFSC code",state["ifsc"].orEmpty()){state["ifsc"]=it.uppercase().take(11)}}
     item{Field("Bank name",state["bank_name"].orEmpty()){state["bank_name"]=it}}
    }else{item{Field("UPI ID",state["payout_upi"].orEmpty()){state["payout_upi"]=it}}}
    if(state["payout_skip"]!="true")item{Field("PAN number (KYC)",state["pan"].orEmpty()){state["pan"]=it.uppercase().take(10)}}
    item{TextButton(onClick={state["payout_skip"]=(state["payout_skip"]!="true").toString()}){Text(if(state["payout_skip"]=="true")"SET UP SETTLEMENT NOW" else "I WILL ADD SETTLEMENT DETAILS LATER")}}
    item{Head("APPLICATION SUMMARY")}
    item{Column(Modifier.fillMaxWidth().background(PANEL,RoundedCornerShape(14.dp)).padding(14.dp),verticalArrangement=Arrangement.spacedBy(7.dp)){listOf("Full name" to state["name"],"Email" to state["email"],"Mobile" to state["phone"],"Date of birth" to state["dob"],"Gender" to (if(state["gender"]=="Other")state["gender_other"] else state["gender"]),"Specialization" to (if(state["specialty"]=="Other")state["specialty_other"] else state["specialty"]),"Medical registration number" to state["reg"],"Qualification" to (if(state["qualification"]=="Other")state["qualification_other"] else state["qualification"]),"Experience (years)" to (if(state["experience"]=="Other")state["experience_other"] else state["experience"]),"Professional bio" to state["bio"],"Clinic / hospital" to state["clinic"],"Clinic contact" to (state["clinic_phone"]?.takeIf{it.isNotBlank()}?:state["phone"]),"PIN code" to state["postal"],"Street / locality" to state["address"],"City / district" to state["city"],"State" to state["state"],"Consultation fee" to (if(state["fee"]=="Other")state["fee_other"] else state["fee"])?.let{"₹"+it},"Opening time" to state["opening"],"Closing time" to state["closing"],"Slot duration" to (if(state["slot"]=="Other")state["slot_other"] else state["slot"])?.let{it+" minutes"},"Documents uploaded" to docs.joinToString("; "){it.type.replace("_"," ")+": "+it.name},"Settlement setup" to (if(state["payout_skip"]=="true")"Add later" else if(state["payout_method"]=="upi")"UPI ID" else "Bank account"),"UPI ID" to (if(state["payout_skip"]=="true")"Not set" else state["payout_upi"]),"Account holder" to (if(state["payout_skip"]=="true")"Not set" else state["account_holder"]),"Bank account" to (if(state["payout_skip"]=="true")"Not set" else state["bank_account"]),"IFSC" to (if(state["payout_skip"]=="true")"Not set" else state["ifsc"]),"Bank name" to (if(state["payout_skip"]=="true")"Not set" else state["bank_name"]),"PAN" to (if(state["payout_skip"]=="true")"Not set" else state["pan"])).forEach{(label,value)->if(!value.isNullOrBlank())Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){Text(label,color=MUTED,fontSize=10.sp,modifier=Modifier.weight(1f));Text(value,color=WHITE,fontSize=10.sp,modifier=Modifier.weight(1f))}}}}
    item{Row(verticalAlignment=Alignment.CenterVertically){Checkbox(checked=state["terms_accepted"]=="true",onCheckedChange={state["terms_accepted"]=it.toString()});Text("I read the ",color=WHITE,fontSize=12.sp);Text("Terms & Conditions",color=BLUE,fontSize=12.sp,modifier=Modifier.clickable{state["show_terms"]="true"});Text(" and agree.",color=WHITE,fontSize=12.sp)}}
    if(state["show_terms"]=="true")item{Card(colors=CardDefaults.cardColors(containerColor=PANEL)){Column(Modifier.padding(14.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){Text("Vistraro Doctor Terms & Conditions",fontWeight=FontWeight.Bold,color=WHITE);Text("I confirm that the payout details and PAN information submitted by me are accurate and belong to me. I authorize Vistraro to use these details solely for manual doctor settlement processing. Patient payments are collected by Vistraro. Doctor earnings are recorded in the wallet ledger and are subject to successful payment confirmation, refunds, chargebacks, verification and applicable platform adjustments. A settlement request is not a completed transfer. Vistraro will manually transfer eligible available earnings to the verified UPI ID or bank account. The settlement status becomes Successful only after an authorized administrator records the transfer as completed with its reference. I am responsible for applicable taxes and for keeping payout and KYC details current. Incorrect, incomplete or mismatched details may delay or prevent settlement. Vistraro may pause a request for verification, payment disputes, suspected fraud or legal compliance. I agree to these conditions and the Vistraro privacy and platform policies.",color=MUTED,fontSize=11.sp);TextButton(onClick={state["show_terms"]="false"}){Text("Close")}}}}
   }
   if(error.isNotBlank())item{Card(colors=CardDefaults.cardColors(containerColor=Color(0xFFFFEEEE)),shape=RoundedCornerShape(10.dp)){Text(error,color=Color(0xFFB42318),fontSize=11.sp,modifier=Modifier.padding(10.dp))}}
  }
  Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=PANEL),shape=RoundedCornerShape(16.dp)){Row(Modifier.fillMaxWidth().padding(10.dp),horizontalArrangement=Arrangement.spacedBy(10.dp)){
   if(step>1)OutlinedButton(onClick={step--},modifier=Modifier.weight(0.85f).heightIn(min=48.dp),shape=RoundedCornerShape(12.dp)){Text("BACK")}
   Button(onClick={if(step<4)step++ else onSubmit()},enabled=!busy&&when(step){1->listOf("name","email","phone","specialty","reg","qualification","experience","dob").all{!state[it].isNullOrBlank()}&&Regex("^(0[1-9]|[12][0-9]|3[01])/(0[1-9]|1[0-2])/[0-9]{4}$").matches(state["dob"].orEmpty())&&(state["gender"]!="Other"||!state["gender_other"].isNullOrBlank())&&(state["specialty"]!="Other"||!state["specialty_other"].isNullOrBlank())&&(state["qualification"]!="Other"||!state["qualification_other"].isNullOrBlank());2->listOf("clinic","postal","address","city","state","fee","opening","closing","slot").all{!state[it].isNullOrBlank()}&&state["postal"]?.length==6&&(state["fee"]!="Other"||!state["fee_other"].isNullOrBlank())&&(state["slot"]!="Other"||!state["slot_other"].isNullOrBlank());3->docs.size>=3;else->state["terms_accepted"]=="true"&&(state["payout_skip"]=="true"||(Regex("^[A-Z]{5}[0-9]{4}[A-Z]$").matches(state["pan"].orEmpty())&&(if(state["payout_method"]=="bank")state["account_holder"].orEmpty().isNotBlank()&&Regex("^[0-9]{8,24}$").matches(state["bank_account"].orEmpty())&&state["bank_name"].orEmpty().isNotBlank()&&Regex("^[A-Z]{4}0[A-Z0-9]{6}$").matches(state["ifsc"].orEmpty()) else Regex("^[A-Za-z0-9._-]{1,50}@[A-Za-z0-9.-]{2,50}$").matches(state["payout_upi"].orEmpty()))))},modifier=Modifier.weight(1.5f).heightIn(min=48.dp),shape=RoundedCornerShape(12.dp)){Text(if(step<4)"CONTINUE" else if(busy)"SUBMITTING..." else "SUBMIT APPLICATION",maxLines=1,overflow=TextOverflow.Ellipsis)}
  }}
 }
}
@Composable private fun ChoiceField(label:String,value:String,options:List<String>,onSelect:(String)->Unit){
 var expanded by remember{mutableStateOf(false)}
 Column(verticalArrangement=Arrangement.spacedBy(3.dp)){
  Text(label,color=MUTED,fontSize=12.sp)
  Box{
   OutlinedTextField(value=value,onValueChange={},readOnly=true,modifier=Modifier.fillMaxWidth(),singleLine=true,label={Text("Select an option")},trailingIcon={TextButton(onClick={expanded=!expanded}){Text("▼")}})
   DropdownMenu(expanded=expanded,onDismissRequest={expanded=false}){options.forEach{option->DropdownMenuItem(text={Text(option)},onClick={onSelect(option);expanded=false})}}
  }
 }
}
@Composable private fun DateOfBirthField(value:String,onChange:(String)->Unit){
 val context=LocalContext.current
 Column(verticalArrangement=Arrangement.spacedBy(5.dp)){
  OutlinedTextField(value=value,onValueChange={raw->val d=raw.filter{it.isDigit()}.take(8);onChange(buildString{d.forEachIndexed{index,ch->if(index==2||index==4)append('/');append(ch)}})},label={Text("Date of birth (DD/MM/YYYY)")},placeholder={Text("DD/MM/YYYY")},modifier=Modifier.fillMaxWidth(),singleLine=true,keyboardOptions=androidx.compose.foundation.text.KeyboardOptions(keyboardType=androidx.compose.ui.text.input.KeyboardType.Number))
  TextButton(onClick={
   val parts=value.split("/")
   val day=parts.getOrNull(0)?.toIntOrNull()?:1
   val month=(parts.getOrNull(1)?.toIntOrNull()?:1)-1
   val year=parts.getOrNull(2)?.toIntOrNull()?:2000
   DatePickerDialog(context,{_,y,m,d->onChange("%02d/%02d/%04d".format(java.util.Locale.US,d,m+1,y))},year,month.coerceIn(0,11),day.coerceIn(1,31)).show()
  },modifier=Modifier.align(Alignment.Start)){Text("SELECT DATE")}
 }
}
@Composable private fun Field(label:String,value:String,onChange:(String)->Unit){OutlinedTextField(value,onChange,label={Text(label)},modifier=Modifier.fillMaxWidth(),singleLine=true)}
@Composable private fun Head(s:String){Text(s,color=BLUE,fontWeight=FontWeight.Bold,fontSize=12.sp,letterSpacing=1.sp,modifier=Modifier.padding(top=8.dp))}
@Composable private fun Pending(p:Profile,busy:Boolean,error:String,onRefresh:()->Unit,onLogout:()->Unit){
 Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().verticalScroll(rememberScrollState()).padding(24.dp),verticalArrangement=Arrangement.Center,horizontalAlignment=Alignment.CenterHorizontally){
  Text("Vistraro Doctor",color=WHITE,fontSize=24.sp,fontWeight=FontWeight.Bold)
  Text(if(p.status=="rejected")"APPLICATION REJECTED" else if(p.status=="suspended"||p.status=="blocked")"ACCOUNT RESTRICTED" else "PENDING ADMIN REVIEW",color=BLUE,fontWeight=FontWeight.Bold,fontSize=18.sp)
  Text(p.name,color=WHITE,fontSize=20.sp);Text("Doctor ID: "+p.id,color=MUTED,fontSize=10.sp)
  Text("Your registration is with Super Admin. Dashboard unlocks after approval.",color=MUTED,fontSize=13.sp)
  if(error.isNotBlank())Card(colors=CardDefaults.cardColors(containerColor=Color(0xFFFFEEEE)),shape=RoundedCornerShape(10.dp)){Text(error,color=Color(0xFFB42318),fontSize=11.sp,modifier=Modifier.padding(10.dp))}
  Button(onClick=onRefresh,enabled=!busy){Text("CHECK APPROVAL STATUS")};OutlinedButton(onClick=onLogout){Text("SIGN OUT")}
 }
}
@Composable private fun Dashboard(p:Profile,clinics:List<Clinic>,appointments:List<JsonObject>,clinicId:String,current:Int,last:Int,accepting:Boolean,platformFee:Double,settlement:SettlementPreference,walletSummary:JsonObject,settlementHistory:JsonArray,doctorNotifications:JsonArray,busy:Boolean,error:String,note:String,
 onClinic:(String)->Unit,onNext:()->Unit,onToggle:()->Unit,onRefresh:()->Unit,onAppointment:(String,String)->Unit,onSaveClinic:(String,String,String,String,String,String,String,String,Boolean,String,String)->Unit,onLogout:()->Unit,onSaveProfile:(Map<String,String>,Uri?)->Unit,onSaveSettlement:(String,String,String,String,String,String,String)->Unit,onRequestSettlement:()->Unit,verificationPending:Boolean=false){
 var page by remember{mutableStateOf("Home")}
 var seenBookingIds by remember{mutableStateOf(appointments.map{it.stringValue("id")}.filter{it.isNotBlank()}.toSet())}
 val bookingQueue=remember{mutableStateListOf<String>()}
 var bookingBanner by remember{mutableStateOf("")}
 LaunchedEffect(appointments){val currentIds=appointments.map{it.stringValue("id")}.filter{it.isNotBlank()}.toSet();val fresh=appointments.filter{it.stringValue("id").isNotBlank()&&it.stringValue("id") !in seenBookingIds};seenBookingIds=currentIds;if(page=="Home")fresh.forEach{bookingQueue.add(it.stringValue("patient_name_snapshot").ifBlank{"Patient"})}}
 LaunchedEffect(page){if(page=="Home"){while(page=="Home"){if(bookingQueue.isNotEmpty()){bookingBanner=bookingQueue.removeAt(0);delay(10_000);bookingBanner=""}else delay(150)}}else{bookingBanner=""}}
 val ctx=LocalContext.current
 val clinic=clinics.firstOrNull{it.id==clinicId}
 var qrTemplate by remember{mutableIntStateOf(1)}
 var faqSearch by remember{mutableStateOf("")}
 val pdfLauncher=rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/pdf")){uri->if(uri!=null&&clinic!=null){try{writeQrPdf(ctx,uri,p,clinic,BOOKING_BASE_URL.trimEnd('/')+"/book/"+clinic.qr,qrTemplate)}catch(t:Throwable){android.widget.Toast.makeText(ctx,t.message?: "PDF export failed",android.widget.Toast.LENGTH_LONG).show()}}}
 var payoutMethod by remember(p.id,settlement.method){mutableStateOf(settlement.method)}
 var payoutUpi by remember(p.id,settlement.upi){mutableStateOf(settlement.upi)}
 var payoutHolder by remember(p.id,settlement.accountHolder){mutableStateOf(settlement.accountHolder)}
 var payoutAccount by remember(p.id,settlement.bankAccount){mutableStateOf(settlement.bankAccount)}
 var payoutIfsc by remember(p.id,settlement.ifsc){mutableStateOf(settlement.ifsc)}
 var payoutBank by remember(p.id,settlement.bankName){mutableStateOf(settlement.bankName)}
 var payoutPan by remember(p.id,settlement.pan){mutableStateOf(settlement.pan)}
 var payoutTerms by remember(p.id,settlement.termsAccepted){mutableStateOf(settlement.termsAccepted)}
 val payoutDirty=payoutMethod!=settlement.method||payoutUpi!=settlement.upi||payoutHolder!=settlement.accountHolder||payoutAccount!=settlement.bankAccount||payoutIfsc!=settlement.ifsc||payoutBank!=settlement.bankName||payoutPan!=settlement.pan||payoutTerms!=settlement.termsAccepted
 var clinicName by remember(clinic?.id){mutableStateOf(clinic?.name.orEmpty())}
 var clinicAddress by remember(clinic?.id){mutableStateOf(clinic?.address.orEmpty())}
 var clinicCity by remember(clinic?.id){mutableStateOf(clinic?.city.orEmpty())}
 var clinicPhone by remember(clinic?.id){mutableStateOf(clinic?.phone.orEmpty())}
 var clinicFee by remember(clinic?.id){mutableStateOf(if(clinic==null)"0" else (clinic.feePaise/100.0).toString())}
 var openingTime by remember(clinic?.id){mutableStateOf(clinic?.opening?.take(5)?:"09:00")}
 var closingTime by remember(clinic?.id){mutableStateOf(clinic?.closing?.take(5)?:"18:00")}
 var slotMinutes by remember(clinic?.id){mutableStateOf((clinic?.slot?:15).toString())}
 var bookingEnabled by remember(clinic?.id){mutableStateOf(clinic?.bookingEnabled?:true)}
 var bookingMode by remember(clinic?.id){mutableStateOf(clinic?.bookingMode?:"queue")}
 var paymentMode by remember(clinic?.id){mutableStateOf(clinic?.paymentCollectionMode?:"platform")}
 var editName by remember(p.id){mutableStateOf(p.name)}
 var editEmail by remember(p.id){mutableStateOf(p.email)}
 var editPhone by remember(p.id){mutableStateOf(p.phone)}
 var editSpecialty by remember(p.id){mutableStateOf(p.specialty)}
 var editReg by remember(p.id){mutableStateOf(p.registrationNumber)}
 var editQualification by remember(p.id){mutableStateOf(p.qualification)}
 var editExperience by remember(p.id){mutableStateOf(p.experience.toString())}
 var editCity by remember(p.id){mutableStateOf(p.city)}
 var editState by remember(p.id){mutableStateOf(p.state)}
 var editBio by remember(p.id){mutableStateOf(p.bio)}
 var editDob by remember(p.id){mutableStateOf(p.dob)}
 var editGender by remember(p.id){mutableStateOf(p.gender)}
 var profilePhoto by remember(p.id){mutableStateOf<Uri?>(null)}
 val profilePicker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){profilePhoto=it}
 val isPaidAppointment:(JsonObject)->Boolean={a->if(!a.boolValue("payment_required",false))true else try{val p=a.get("payments");if(p==null||p.isJsonNull)false else if(p.isJsonArray)p.asJsonArray.any{it.isJsonObject&&it.asJsonObject.stringValue("status").equals("paid",true)}else p.isJsonObject&&p.asJsonObject.stringValue("status").equals("paid",true)}catch(_:Throwable){false}}
 val tokenOf:(JsonObject)->Int={a->a.intValue("token_number",a.stringValue("token_number").toIntOrNull()?:0)}
 val statusOf:(JsonObject)->String={a->a.stringValue("status","pending").lowercase()}
 val nameOf:(JsonObject)->String={a->a.stringValue("patient_name_snapshot").ifBlank{try{a.getAsJsonObject("patients")?.stringValue("full_name","Patient")?:"Patient"}catch(_:Throwable){"Patient"}}}
 val serviceToday=SimpleDateFormat("yyyy-MM-dd",Locale.US).apply{timeZone=TimeZone.getTimeZone(clinic?.timezone?: "Asia/Kolkata")}.format(Date())
 var selectedServiceDate by remember{mutableStateOf(serviceToday)}
 LaunchedEffect(serviceToday){selectedServiceDate=serviceToday}
 val selectedAppointments=appointments.filter{it.stringValue("service_date",it.stringValue("starts_at").take(10))==selectedServiceDate}.sortedBy{tokenOf(it)}
 val selectedCompleted=selectedAppointments.filter{statusOf(it)=="completed"}
 val selectedMissed=selectedAppointments.filter{statusOf(it) in listOf("cancelled","no_show")}
 val selectedUpcoming=selectedAppointments.filter{statusOf(it) in listOf("pending","confirmed") && isPaidAppointment(it)}
 val completed=appointments.filter{statusOf(it)=="completed"}
 val missed=appointments.filter{statusOf(it) in listOf("no_show","cancelled")}
 val waiting=appointments.filter{it.stringValue("service_date",it.stringValue("starts_at").take(10))==serviceToday&&tokenOf(it)>current&&statusOf(it) in listOf("pending","confirmed")&&isPaidAppointment(it)}
 val nextPatient=waiting.minByOrNull{tokenOf(it)}
 val pending=appointments.count{statusOf(it) in listOf("pending","confirmed")}
 @Composable fun metric(label:String,value:String,modifier:Modifier=Modifier){val accent=when(label){"Completed"->Color(0xFF10B981);"Waiting"->Color(0xFFF59E0B);else->Color(0xFF1E6BFF)};Card(modifier,colors=CardDefaults.cardColors(containerColor=Color(0xFFF8FBFF)),shape=RoundedCornerShape(20.dp),elevation=CardDefaults.cardElevation(defaultElevation=5.dp)){Column(Modifier.fillMaxWidth().background(accent.copy(alpha=.07f),RoundedCornerShape(20.dp)).padding(horizontal=10.dp,vertical=13.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(5.dp)){Text(when(label){"Completed"->"✓";"Waiting"->"◷";else->"▦"},color=accent,fontSize=18.sp,fontWeight=FontWeight.Black);Text(label,color=BLUE,fontSize=10.sp,fontWeight=FontWeight.Bold,maxLines=1)};Row(verticalAlignment=Alignment.Bottom,horizontalArrangement=Arrangement.SpaceBetween,modifier=Modifier.fillMaxWidth()){Text(value,color=BLUE,fontSize=25.sp,fontWeight=FontWeight.Black);Text("↑ 0%",color=Color(0xFF059669),fontSize=9.sp,fontWeight=FontWeight.Bold)}}}}
 @Composable fun heading(title:String,sub:String=""){Row(horizontalArrangement=Arrangement.spacedBy(11.dp),verticalAlignment=Alignment.CenterVertically){Box(Modifier.width(4.dp).height(42.dp).background(Color(0xFF1E6BFF),RoundedCornerShape(8.dp)));Column(verticalArrangement=Arrangement.spacedBy(3.dp)){Text(title,color=BLUE,fontSize=19.sp,fontWeight=FontWeight.Bold);if(sub.isNotBlank())Text(sub,color=Color(0xFF334155),fontSize=11.sp)}}}
 @Composable fun actionCard(title:String,detail:String,onClick:()->Unit){Card(Modifier.fillMaxWidth().clickable(onClick=onClick).animateContentSize(),colors=CardDefaults.cardColors(containerColor=Color(0xFFF8FBFF)),shape=RoundedCornerShape(22.dp),elevation=CardDefaults.cardElevation(defaultElevation=5.dp)){Row(Modifier.fillMaxWidth().padding(horizontal=15.dp,vertical=17.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(13.dp)){Box(Modifier.size(54.dp).background(Color(0xFFE2EEFF),RoundedCornerShape(17.dp)),contentAlignment=Alignment.Center){Text(when(title){"Appointments"->"▦";"Completed appointments"->"✓";"Clinic & QR"->"▥";"Fees & Payments"->"▣";"Clinic schedule"->"◷";"Earnings"->"☆";"Professional profile"->"●";"Need Help?"->"◉";else->"☰"},color=Color(0xFF1262D8),fontSize=24.sp,fontWeight=FontWeight.Black)};Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(3.dp)){Text(title,color=BLUE,fontWeight=FontWeight.Bold,fontSize=15.sp);Text(detail,color=Color(0xFF334155),fontSize=11.sp)};Text("›",color=Color(0xFF1E6BFF),fontSize=28.sp)}}}
 BackHandler(enabled=page!="Home"){page="Home"}
 Column(Modifier.fillMaxSize().background(BG).statusBarsPadding().navigationBarsPadding().animateContentSize()){
  Row(Modifier.fillMaxWidth().background(Color(0xFF082B66)).padding(horizontal=18.dp,vertical=15.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween){Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){Box(Modifier.size(54.dp).background(Color.White.copy(alpha=.96f),RoundedCornerShape(16.dp)),contentAlignment=Alignment.Center){Text("✚",color=Color(0xFF0878D8),fontSize=27.sp,fontWeight=FontWeight.Black)};Column{Text("Vistraro",color=Color.White,fontSize=21.sp,fontWeight=FontWeight.Black);Text("Doctor Workspace",color=Color(0xFFD5E8FF),fontSize=11.sp)}};Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(7.dp)){Column(horizontalAlignment=Alignment.End){Text("Dr. "+p.name.substringBefore(" ")+"  ⌄",color=Color.White,fontWeight=FontWeight.Bold,fontSize=13.sp);Text("Doctor",color=Color(0xFFD5E8FF),fontSize=9.sp)};Box(Modifier.size(40.dp).background(Color(0xFF1266C9),RoundedCornerShape(14.dp)),contentAlignment=Alignment.Center){Text("♙",color=Color.White,fontSize=22.sp)};Box(Modifier.size(38.dp).background(Color(0xFF1266C9),RoundedCornerShape(14.dp)),contentAlignment=Alignment.Center){Text("♧",color=Color.White,fontSize=20.sp);Box(Modifier.align(Alignment.TopEnd).size(8.dp).background(Color(0xFFEF4444),RoundedCornerShape(8.dp)))}}}
  Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal=16.dp,vertical=15.dp),verticalArrangement=Arrangement.spacedBy(14.dp)){
   when(page){
    "Home"->{
     Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=Color(0xFF0B3F91)),shape=RoundedCornerShape(25.dp),elevation=CardDefaults.cardElevation(8.dp)){Box(Modifier.fillMaxWidth().background(brush=androidx.compose.ui.graphics.Brush.linearGradient(listOf(Color(0xFF0B2E6F),Color(0xFF1268D8),Color(0xFF22A7F2))),RoundedCornerShape(25.dp)).padding(20.dp)){Row(verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(7.dp)){Text("GOOD DAY, DR. "+p.name.substringBefore(" ").uppercase(),color=Color.White,fontSize=20.sp,fontWeight=FontWeight.Black);Text("Your clinic at a glance",color=Color(0xFFE2E8F0),fontSize=13.sp);Text("▦  "+SimpleDateFormat("EEEE, dd MMMM yyyy",Locale.ENGLISH).format(Date()),color=Color(0xFF67E8F9),fontSize=11.sp,fontWeight=FontWeight.SemiBold)};Text("🩺",fontSize=48.sp)}}}
     AnimatedVisibility(visible=bookingBanner.isNotBlank(),enter=fadeIn(tween(250))+slideInVertically(tween(250)){it/3},exit=fadeOut(tween(250))+slideOutVertically(tween(250)){it/3}){Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=Color(0xFFE8F7F0)),shape=RoundedCornerShape(14.dp)){Row(Modifier.padding(13.dp),verticalAlignment=Alignment.CenterVertically){Text("●",color=Color(0xFF16845B));Spacer(Modifier.width(9.dp));Column{Text("NEW BOOKING",color=Color(0xFF16845B),fontWeight=FontWeight.Bold,fontSize=10.sp);Text(bookingBanner,color=Color(0xFF174B3A),fontWeight=FontWeight.SemiBold,fontSize=13.sp)}}}}
     doctorNotifications.toList().take(3).forEach{row->val n=row.asJsonObject;Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=if(n.stringValue("category")=="settlement_success")Color(0xFFEAF8F2) else PANEL),shape=RoundedCornerShape(12.dp)){Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(3.dp)){Text(n.stringValue("title"),color=MINT,fontWeight=FontWeight.Bold,fontSize=12.sp);Text(n.stringValue("body"),color=WHITE,fontSize=11.sp);Text(n.stringValue("created_at").replace("T"," ").take(16),color=MUTED,fontSize=9.sp)}}}
     Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=Color(0xFF075B73)),shape=RoundedCornerShape(25.dp),elevation=CardDefaults.cardElevation(8.dp)){Column(Modifier.fillMaxWidth().background(brush=androidx.compose.ui.graphics.Brush.linearGradient(listOf(Color(0xFF087C88),Color(0xFF075B73),Color(0xFF073A78))),RoundedCornerShape(25.dp)).padding(20.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){Row(verticalAlignment=Alignment.CenterVertically){Text("●",color=Color(0xFF22E78B),fontSize=17.sp);Text("  LIVE TOKEN DESK",color=Color(0xFFE2E8F0),fontSize=12.sp,fontWeight=FontWeight.Bold);Spacer(Modifier.weight(1f));Text("〰",color=Color(0xFF34F5C5),fontSize=26.sp)};Row(verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f)){Text("#"+current,color=Color.White,fontSize=52.sp,fontWeight=FontWeight.Black);Text(if(nextPatient!=null)waiting.size.toString()+" patient(s) waiting" else "No patient waiting",color=Color(0xFFE2E8F0),fontSize=14.sp,fontWeight=FontWeight.Medium)};Text("♧",color=Color(0xFF7DD3FC),fontSize=48.sp)};Button(onClick={page="Queue"},modifier=Modifier.fillMaxWidth().height(48.dp),shape=RoundedCornerShape(28.dp),colors=ButtonDefaults.buttonColors(containerColor=Color(0xFFB9F3FF),contentColor=Color(0xFF0B2E6F))){Text("♟   OPEN QUEUE DESK     ❯",fontWeight=FontWeight.Bold)}}}
     Row(horizontalArrangement=Arrangement.spacedBy(9.dp)){metric("Bookings",appointments.count{it.stringValue("service_date",it.stringValue("starts_at").take(10))==serviceToday}.toString(),Modifier.weight(1f));metric("Completed",completed.count{it.stringValue("service_date",it.stringValue("starts_at").take(10))==serviceToday}.toString(),Modifier.weight(1f));metric("Waiting",waiting.size.toString(),Modifier.weight(1f))}
     heading("Today’s appointments","Upcoming visits and queue bookings")
     appointments.filter{it.stringValue("service_date",it.stringValue("starts_at").take(10))==serviceToday && statusOf(it) in listOf("pending","confirmed")}.sortedBy{tokenOf(it)}.take(5).forEach{a->Card(Modifier.fillMaxWidth().clickable{page="Appointments"},colors=CardDefaults.cardColors(containerColor=PANEL),shape=RoundedCornerShape(14.dp)){Row(Modifier.fillMaxWidth().padding(13.dp),verticalAlignment=Alignment.CenterVertically){Text("#"+tokenOf(a),color=MINT,fontSize=20.sp,fontWeight=FontWeight.Bold);Spacer(Modifier.width(12.dp));Column(Modifier.weight(1f)){Text(nameOf(a),color=WHITE,fontWeight=FontWeight.SemiBold);Text(a.stringValue("booking_code")+" · "+a.stringValue("starts_at").replace("T"," ").take(16),color=MUTED,fontSize=10.sp)};Text(statusOf(a).uppercase(),color=BLUE,fontSize=9.sp,fontWeight=FontWeight.Bold)}}}
     heading("Today’s work","Quick access to essential clinic operations")
     actionCard("Appointments","View and manage all bookings"){page="Appointments"}
     actionCard("Completed appointments",completed.size.toString()+" patients completed"){page="Completed"}
     actionCard("Clinic & QR profile","Public clinic details and booking QR"){page="Clinic & QR"}
     actionCard("Fees & Payments","Consultation pricing, platform fee and settlement preference"){page="Fees & Payments"}
     actionCard("Clinic schedule","Opening hours, slot length and booking availability"){page="Schedule"}
    }
    "Queue"->{
     heading("Queue management","Tap NEXT after the current consultation is finished")
     Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=Color(0xFF0D5965)),shape=RoundedCornerShape(20.dp)){Column(Modifier.fillMaxWidth().padding(20.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(9.dp)){Text("NOW SERVING",color=Color.White.copy(alpha=.8f));Text("#"+current,color=Color.White,fontSize=60.sp,fontWeight=FontWeight.Black);Divider(color=Color.White.copy(alpha=.25f));Text("NEXT PATIENT",color=Color.White.copy(alpha=.8f),fontSize=10.sp);Text(nextPatient?.let{nameOf(it)}?:"No patient waiting",color=Color.White,fontSize=22.sp,fontWeight=FontWeight.Bold);Text(nextPatient?.let{"TOKEN #"+tokenOf(it)}?:"Queue is clear",color=Color.White.copy(alpha=.8f),fontSize=12.sp);Button(onClick=onNext,enabled=!busy&&!verificationPending&&nextPatient!=null&&clinicId.isNotBlank(),modifier=Modifier.fillMaxWidth().height(52.dp),colors=ButtonDefaults.buttonColors(containerColor=Color.White,contentColor=Color(0xFF0D5965))){Text(if(busy)"PLEASE WAIT…" else if(current<=0)"START QUEUE" else "NEXT PATIENT  →",fontWeight=FontWeight.Bold)}}}
     Row(horizontalArrangement=Arrangement.spacedBy(9.dp)){metric("Visitors",appointments.size.toString(),Modifier.weight(1f));metric("Completed",completed.size.toString(),Modifier.weight(1f));metric("Waiting",waiting.size.toString(),Modifier.weight(1f))}
     Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=PANEL)){Column(Modifier.padding(15.dp)){Text("NEW TOKEN BOOKINGS",color=WHITE,fontWeight=FontWeight.Bold);Text(if(accepting)"Accepting new tokens" else "New tokens paused",color=MUTED,fontSize=12.sp);Switch(checked=accepting,onCheckedChange={onToggle()},enabled=!busy&&!verificationPending)}}
     heading("Waiting list")
     waiting.sortedBy{tokenOf(it)}.forEach{a->Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=PANEL)){Row(Modifier.fillMaxWidth().padding(13.dp),verticalAlignment=Alignment.CenterVertically){Text("#"+tokenOf(a),color=MINT,fontSize=20.sp,fontWeight=FontWeight.Bold);Spacer(Modifier.width(12.dp));Column(Modifier.weight(1f)){Text(nameOf(a),color=WHITE,fontWeight=FontWeight.SemiBold);Text(a.stringValue("starts_at").replace("T"," ").take(16),color=MUTED,fontSize=10.sp)};OutlinedButton(onClick={onAppointment(a.stringValue("id"),"no_show")},enabled=!busy,contentPadding=PaddingValues(horizontal=8.dp,vertical=3.dp)){Text("NO SHOW",fontSize=9.sp)}}}}
    }
    "Appointments"->{
     heading("Appointments","Daily token sequence · complete appointment history retained")
     Row(horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){OutlinedButton(onClick={val initial=try{SimpleDateFormat("yyyy-MM-dd",Locale.US).parse(selectedServiceDate)?:Date()}catch(_:Throwable){Date()};val cal=java.util.Calendar.getInstance().apply{time=initial};DatePickerDialog(ctx,{_,year,month,day->selectedServiceDate=String.format(Locale.US,"%04d-%02d-%02d",year,month+1,day)},cal.get(java.util.Calendar.YEAR),cal.get(java.util.Calendar.MONTH),cal.get(java.util.Calendar.DAY_OF_MONTH)).show()},modifier=Modifier.weight(1f)){Text("DATE  ·  "+selectedServiceDate)};if(selectedServiceDate!=serviceToday)TextButton(onClick={selectedServiceDate=serviceToday}){Text("TODAY")}}
     Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){metric("Bookings",selectedAppointments.size.toString(),Modifier.weight(1f));metric("Completed",selectedCompleted.size.toString(),Modifier.weight(1f));metric("Waiting",selectedUpcoming.size.toString(),Modifier.weight(1f))}
     heading(if(selectedServiceDate==serviceToday)"Today’s appointments" else "Appointment history · "+selectedServiceDate,"Tokens restart from #1 each clinic day; previous days remain available")
     selectedAppointments.forEach{a->val id=a.stringValue("id");val status=statusOf(a);Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=PANEL),shape=RoundedCornerShape(14.dp)){Column(Modifier.fillMaxWidth().padding(14.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){Row(verticalAlignment=Alignment.CenterVertically){Text("TOKEN #"+tokenOf(a),color=MINT,fontWeight=FontWeight.Bold);Spacer(Modifier.weight(1f));Text(status.uppercase(),color=if(status=="completed")MINT else BLUE,fontSize=10.sp,fontWeight=FontWeight.Bold)};Text(nameOf(a),color=WHITE,fontSize=16.sp,fontWeight=FontWeight.Bold);Text(a.stringValue("starts_at").replace("T"," ").take(16)+"  ·  "+a.stringValue("booking_code"),color=MUTED,fontSize=10.sp);Text("Consultation ₹"+(a.intValue("consultation_fee_paise")/100.0)+"  +  Platform ₹"+(a.intValue("booking_fee_paise")/100.0),color=MUTED,fontSize=11.sp);Text("Doctor earnings are available for manual settlement after payment confirmation.",color=MUTED,fontSize=10.sp);if(status !in listOf("completed","cancelled","no_show")){Row(horizontalArrangement=Arrangement.spacedBy(7.dp),verticalAlignment=Alignment.CenterVertically){OutlinedButton(onClick={onAppointment(id,"confirmed")},modifier=Modifier.weight(1f),enabled=!busy){Text("CONFIRM")};if(clinic?.bookingMode!="queue"){Button(onClick={onAppointment(id,"completed")},modifier=Modifier.weight(1f),enabled=!busy){Text("COMPLETE")}}else{Text("Use NEXT in Queue to complete this visit.",color=MUTED,fontSize=10.sp,modifier=Modifier.weight(1f))}}}}}}
     if(selectedAppointments.isEmpty())Text("No appointments found for "+selectedServiceDate+".",color=MUTED)
     if(selectedMissed.isNotEmpty()){Spacer(Modifier.height(14.dp));heading("Missed / cancelled",selectedMissed.size.toString()+" appointments");selectedMissed.forEach{a->Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=PANEL)){Column(Modifier.padding(13.dp)){Text("TOKEN #"+tokenOf(a)+" · "+statusOf(a).replace("_"," ").uppercase(),color=Color(0xFFB66A12),fontWeight=FontWeight.Bold,fontSize=11.sp);Text(nameOf(a),color=WHITE,fontWeight=FontWeight.SemiBold);Text(a.stringValue("booking_code"),color=MUTED,fontSize=10.sp)}}}} 
    }
    "Completed"->{heading("Completed appointments",completed.size.toString()+" consultations completed");completed.forEach{a->Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=PANEL)){Column(Modifier.padding(14.dp)){Text("✓  COMPLETED · TOKEN #"+tokenOf(a),color=MINT,fontWeight=FontWeight.Bold);Text(nameOf(a),color=WHITE,fontSize=16.sp,fontWeight=FontWeight.Bold);Text(a.stringValue("starts_at").replace("T"," ").take(16),color=MUTED,fontSize=11.sp);Text(a.stringValue("booking_code"),color=MUTED,fontSize=10.sp)}}};if(completed.isEmpty())Text("Completed appointments will appear here.",color=MUTED)}
    "Earnings"->{heading("Earnings & settlements","Consultation income, available balance and payout history");if((clinic?.feePaise?:0)<=0){Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=PANEL)){Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){Text("EARNINGS NOT ACTIVE",color=MUTED,fontWeight=FontWeight.Bold);Text("Set your consultation fee to activate earnings and settlement details.",color=MUTED,fontSize=12.sp);Button(onClick={page="Fees & Payments"},modifier=Modifier.fillMaxWidth()){Text("SET CONSULTATION FEE")}}}}else{val available=try{walletSummary.get("available_paise")?.asLong?:0L}catch(_:Throwable){0L};val earned=try{walletSummary.get("earned_paise")?.asLong?:0L}catch(_:Throwable){0L};val paid=try{walletSummary.get("paid_paise")?.asLong?:0L}catch(_:Throwable){0L};val reserved=try{walletSummary.get("reserved_paise")?.asLong?:0L}catch(_:Throwable){0L};Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=PANEL)){Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(7.dp)){Text("TOTAL CONSULTATION EARNINGS",color=MUTED,fontSize=10.sp);Text("₹"+(earned/100.0),color=MINT,fontSize=30.sp,fontWeight=FontWeight.Black);Divider();Text("Paid out: ₹"+(paid/100.0),color=WHITE);Text("Pending settlement: ₹"+(reserved/100.0),color=MUTED);Text("Available to settle: ₹"+(available/100.0),color=MINT,fontWeight=FontWeight.Bold,fontSize=18.sp)}};Button(onClick={page="Fees & Payments"},modifier=Modifier.fillMaxWidth()){Text("MANAGE PAYOUT & REQUEST SETTLEMENT")};heading("Settlement history",settlementHistory.size().toString()+" requests");if(settlementHistory.size()==0)Text("No settlement requests yet.",color=MUTED,fontSize=11.sp);settlementHistory.forEach{row->val item=row.asJsonObject;val status=item.stringValue("status");Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=PANEL),shape=RoundedCornerShape(12.dp)){Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){Text(if(status=="paid")"✓ SUCCESSFULLY TRANSFERRED" else "SETTLEMENT · "+status.uppercase(),color=if(status=="paid")MINT else BLUE,fontWeight=FontWeight.Bold,fontSize=11.sp);Text("Amount: ₹"+(item.intValue("amount_paise")/100.0),color=WHITE,fontWeight=FontWeight.Bold);Text("Requested: "+item.stringValue("requested_at").replace("T"," ").take(16),color=MUTED,fontSize=10.sp);if(item.stringValue("payment_reference").isNotBlank())Text("UTR: "+item.stringValue("payment_reference"),color=MUTED,fontSize=10.sp);if(item.stringValue("receipt_url").isNotBlank())OutlinedButton(onClick={ctx.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(item.stringValue("receipt_url"))))}){Text("VIEW PAYMENT RECEIPT")}}}}}}
    "Fees & Payments"->{
     heading("Fees & Payments","All patient payments are collected by Vistraro. Doctor payouts are manual.")
     Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=PANEL),shape=RoundedCornerShape(16.dp)){
      Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
       Text("CONSULTATION FEE",color=MINT,fontWeight=FontWeight.Bold,fontSize=12.sp)
       OutlinedTextField(clinicFee,{clinicFee=it.filter{ch->ch.isDigit()||ch=='.'}},label={Text("Patient consultation fee (₹)")},modifier=Modifier.fillMaxWidth(),singleLine=true)
       Button(onClick={onSaveClinic(clinicName,clinicAddress,clinicCity,clinicPhone,clinicFee,openingTime,closingTime,slotMinutes,bookingEnabled,bookingMode,"platform")},enabled=!busy&&clinic!=null&&clinicFee.toDoubleOrNull()!=null&&clinicFee.toDoubleOrNull()!!>=0,modifier=Modifier.fillMaxWidth()){Text("SAVE CONSULTATION FEE")}
       if((clinic?.feePaise?:0)>0){
        val available=try{walletSummary.get("available_paise")?.asLong?:0L}catch(_:Throwable){0L}
        val earned=try{walletSummary.get("earned_paise")?.asLong?:0L}catch(_:Throwable){0L}
        val paid=try{walletSummary.get("paid_paise")?.asLong?:0L}catch(_:Throwable){0L}
        val reserved=try{walletSummary.get("reserved_paise")?.asLong?:0L}catch(_:Throwable){0L}
        Divider()
        Text("DOCTOR WALLET",color=MINT,fontWeight=FontWeight.Bold,fontSize=12.sp)
        Text("Total earned: ₹"+(earned/100.0),color=WHITE)
        Text("Paid out: ₹"+(paid/100.0),color=MUTED)
        Text("Pending settlement requests: ₹"+(reserved/100.0),color=MUTED)
        Text("Available to settle: ₹"+(available/100.0),color=MINT,fontSize=24.sp,fontWeight=FontWeight.Black)
        Text("PAYOUT KYC DETAILS",color=MINT,fontWeight=FontWeight.Bold,fontSize=12.sp)
        Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){FilterChip(selected=payoutMethod=="upi",onClick={payoutMethod="upi"},label={Text("UPI ID")});FilterChip(selected=payoutMethod=="bank",onClick={payoutMethod="bank"},label={Text("Bank Account")})}
        if(payoutMethod=="upi"){OutlinedTextField(payoutUpi,{payoutUpi=it},label={Text("UPI ID")},modifier=Modifier.fillMaxWidth(),singleLine=true)}
        else{OutlinedTextField(payoutHolder,{payoutHolder=it},label={Text("Account holder name")},modifier=Modifier.fillMaxWidth(),singleLine=true);OutlinedTextField(payoutAccount,{payoutAccount=it.filter{ch->ch.isDigit()}.take(24)},label={Text("Bank account number")},modifier=Modifier.fillMaxWidth(),singleLine=true);OutlinedTextField(payoutIfsc,{payoutIfsc=it.uppercase().take(11)},label={Text("IFSC code")},modifier=Modifier.fillMaxWidth(),singleLine=true);OutlinedTextField(payoutBank,{payoutBank=it},label={Text("Bank name")},modifier=Modifier.fillMaxWidth(),singleLine=true)}
        OutlinedTextField(payoutPan,{payoutPan=it.uppercase().take(10)},label={Text("PAN number (KYC)")},modifier=Modifier.fillMaxWidth(),singleLine=true)
        Text("Settlement terms: I confirm these payout details belong to me and are accurate. I authorize Vistraro to use them only to process my manual doctor settlements. Settlement requests depend on confirmed patient payments, available balance and verification. A request is not a payment confirmation; it is marked Paid only after the transfer reference is recorded. I am responsible for applicable taxes and for keeping payout details current.",color=MUTED,fontSize=10.sp)
        Row(verticalAlignment=Alignment.CenterVertically){Checkbox(checked=payoutTerms,onCheckedChange={payoutTerms=it});Text("I have read and accept the settlement Terms & Conditions.",color=WHITE,fontSize=11.sp)}
        Button(onClick={onSaveSettlement(payoutMethod,payoutUpi,payoutHolder,payoutAccount,payoutIfsc,payoutBank,payoutPan)},enabled=!busy&&payoutTerms&&Regex("^[A-Z]{5}[0-9]{4}[A-Z]$").matches(payoutPan)&&(if(payoutMethod=="upi")payoutUpi.contains("@") else payoutHolder.isNotBlank()&&Regex("^[0-9]{8,24}$").matches(payoutAccount)&&payoutBank.isNotBlank()&&Regex("^[A-Z]{4}0[A-Z0-9]{6}$").matches(payoutIfsc)),modifier=Modifier.fillMaxWidth()){Text(if(busy)"SAVING…" else "SAVE PAYOUT KYC")}
        Button(onClick=onRequestSettlement,enabled=!busy&&available>0&&settlement.termsAccepted&&Regex("^[A-Z]{5}[0-9]{4}[A-Z]$").matches(settlement.pan)&&(if(settlement.method=="upi")Regex("^[A-Za-z0-9._-]{1,50}@[A-Za-z0-9.-]{2,50}$").matches(settlement.upi) else settlement.accountHolder.isNotBlank()&&Regex("^[0-9]{8,24}$").matches(settlement.bankAccount)&&settlement.bankName.isNotBlank()&&Regex("^[A-Z]{4}0[A-Z0-9]{6}$").matches(settlement.ifsc))&&!verificationPending&&!payoutDirty,modifier=Modifier.fillMaxWidth()){Text(if(busy)"SUBMITTING…" else "REQUEST SETTLEMENT")}
        Text("A confirmation appears after submission. A request is not a completed transfer; it becomes successful only after Admin records the transfer reference.",color=MUTED,fontSize=11.sp)
        Divider()
        Text("SETTLEMENT HISTORY",color=MINT,fontWeight=FontWeight.Bold,fontSize=12.sp)
        if(settlementHistory.size()==0)Text("No settlement requests yet.",color=MUTED,fontSize=11.sp)
        settlementHistory.forEach{row->val item=row.asJsonObject;val status=item.stringValue("status");Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=BG),shape=RoundedCornerShape(12.dp)){Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){Text(if(status=="paid")"✓  SUCCESSFULLY TRANSFERRED" else "SETTLEMENT · "+status.uppercase(),color=if(status=="paid")MINT else BLUE,fontWeight=FontWeight.Bold,fontSize=11.sp);Text("Amount: ₹"+(item.intValue("amount_paise")/100.0),color=WHITE,fontWeight=FontWeight.Bold);Text("Requested: "+item.stringValue("requested_at").replace("T"," ").take(16),color=MUTED,fontSize=10.sp);if(item.stringValue("processed_at").isNotBlank())Text("Processed: "+item.stringValue("processed_at").replace("T"," ").take(16),color=MUTED,fontSize=10.sp);if(item.stringValue("payment_reference").isNotBlank())Text("UTR: "+item.stringValue("payment_reference"),color=MUTED,fontSize=10.sp);if(item.stringValue("receipt_url").isNotBlank())OutlinedButton(onClick={ctx.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(item.stringValue("receipt_url"))))}){Text("VIEW PAYMENT RECEIPT")};if(item.stringValue("admin_note").isNotBlank())Text("Note: "+item.stringValue("admin_note"),color=MUTED,fontSize=10.sp)}}}
       }
       else{Text("Set your consultation fee first. Earnings, wallet balance and settlement history will appear here after the fee is active.",color=MUTED,fontSize=12.sp)}
      }
     }
    }
    "Clinic & QR"->{
     val c=clinic
     if(c==null){heading("Clinic & QR","No clinic is linked to this doctor account.")}
     else{
      val bookingUrl=BOOKING_BASE_URL.trimEnd('/')+"/book/"+c.qr
      val qr=remember(c.qr){qrBitmap(bookingUrl)}
      Column(verticalArrangement=Arrangement.spacedBy(13.dp)){
       val templateColors=listOf(Color(0xFF1E6BFF),Color(0xFF10B981),Color(0xFF7C3AED),Color(0xFF0F766E))
       Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(9.dp)){
        for(n in 1..4){val tc=templateColors[n-1];Card(Modifier.clickable{qrTemplate=n}.border(if(qrTemplate==n)3.dp else 1.dp,tc,RoundedCornerShape(15.dp)),colors=CardDefaults.cardColors(containerColor=tc.copy(alpha=.12f)),shape=RoundedCornerShape(15.dp)){Column(Modifier.padding(horizontal=13.dp,vertical=11.dp),horizontalAlignment=Alignment.CenterHorizontally){Text("TEMPLATE $n",color=tc,fontSize=10.sp,fontWeight=FontWeight.Bold);Text(if(qrTemplate==n)"SELECTED" else "Choose",color=BLUE,fontSize=9.sp)}}}
       }
       val bg=listOf(Color(0xFFF4F8FF),Color(0xFFECFDF5),Color(0xFF6D28D9),Color(0xFFF0FDFA))[qrTemplate-1]
       val fg=listOf(Color(0xFF0B2E6F),Color(0xFF064E3B),Color.White,Color(0xFF0F766E))[qrTemplate-1]
       Card(Modifier.fillMaxWidth().heightIn(min=500.dp),colors=CardDefaults.cardColors(containerColor=bg),shape=RoundedCornerShape(24.dp),elevation=CardDefaults.cardElevation(7.dp)){
        Column(Modifier.fillMaxWidth().padding(17.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(12.dp)){
         if(qrTemplate==1){Box(Modifier.fillMaxWidth().height(115.dp).background(Color(0xFF0B2E6F),RoundedCornerShape(18.dp)),contentAlignment=Alignment.Center){Column(horizontalAlignment=Alignment.CenterHorizontally){Text("✚  🩺",color=Color.White,fontSize=23.sp);Text("Book Your Appointment",color=Color.White,fontSize=19.sp,fontWeight=FontWeight.Bold)}}}
         if(qrTemplate==2){Text("♥ 〰",color=Color(0xFF059669),fontSize=28.sp)}
         if(qrTemplate==3){Text("Scan & Book",color=Color.White,fontSize=23.sp,fontWeight=FontWeight.Black)}
         if(qrTemplate==4){Box(Modifier.fillMaxWidth().background(Color(0xFF0F766E),RoundedCornerShape(14.dp)).padding(13.dp)){Column(horizontalAlignment=Alignment.CenterHorizontally,modifier=Modifier.fillMaxWidth()){Text("Dr. "+p.name,color=Color.White,fontSize=20.sp,fontWeight=FontWeight.Bold);Text(c.name,color=Color(0xFFE0F2FE),fontSize=13.sp)}}}
         if(qrTemplate!=4){Text("Dr. "+p.name,color=fg,fontSize=21.sp,fontWeight=FontWeight.Bold);if(qrTemplate==2)Text("❧",color=Color(0xFF10B981),fontSize=20.sp);Text(c.name,color=if(qrTemplate==3)Color(0xFFFED7AA) else fg,fontSize=14.sp)}
         if(qrTemplate==4)listOf("①  Scan the QR code","②  Pay a small booking fee online","③  Pay the consultation fee at the clinic","④  Allow ring and alert notifications").forEach{line->Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=Color.White),shape=RoundedCornerShape(11.dp)){Text(line,color=BLUE,fontSize=11.sp,fontWeight=FontWeight.Medium,modifier=Modifier.padding(9.dp))}}
         Card(colors=CardDefaults.cardColors(containerColor=Color.White),shape=RoundedCornerShape(22.dp),border=androidx.compose.foundation.BorderStroke(if(qrTemplate==2)5.dp else 2.dp,when(qrTemplate){1->Color(0xFF1E6BFF);2->Color(0xFF10B981);3->Color(0xFFF97316);else->Color(0xFF0F766E)})){Image(bitmap=qr.asImageBitmap(),contentDescription="Scannable booking QR code",modifier=Modifier.padding(10.dp).size(if(qrTemplate==4)178.dp else 210.dp))}
         Text("Scan to book",color=if(qrTemplate==3)Color(0xFFFED7AA) else fg,fontSize=13.sp,fontWeight=FontWeight.Bold)
        }
       }
       Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(9.dp)){
        Button(onClick={pdfLauncher.launch("Vistraro-"+c.name.replace(Regex("[^A-Za-z0-9_-]"),"_")+"-QR.pdf")},enabled=!busy,modifier=Modifier.weight(1.2f).height(50.dp),shape=RoundedCornerShape(16.dp)){Text("DOWNLOAD PDF",fontSize=11.sp,fontWeight=FontWeight.Bold)}
        OutlinedButton(onClick={val send=Intent(Intent.ACTION_SEND).apply{type="text/plain";putExtra(Intent.EXTRA_TEXT,"Book an appointment with Dr. "+p.name+" at "+c.name+": "+bookingUrl)};ctx.startActivity(Intent.createChooser(send,"Share booking link"))},modifier=Modifier.weight(1f).height(50.dp),shape=RoundedCornerShape(16.dp)){Text("SHARE",fontSize=11.sp,fontWeight=FontWeight.Bold)}
       }
      }
     }
    }
    "Schedule"->{heading("Clinic timings","Choose queue-based or fixed appointment booking");Text("BOOKING MODE",color=MINT,fontWeight=FontWeight.Bold,fontSize=11.sp);Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){FilterChip(selected=bookingMode=="queue",onClick={bookingMode="queue"},label={Text("Live queue")});FilterChip(selected=bookingMode=="fixed",onClick={bookingMode="fixed"},label={Text("Fixed slots")})};Text(if(bookingMode=="queue")"Patients choose Now or a date. You call each patient with NEXT; no appointment-time slots are shown." else "Patients can only select available slots based on your schedule and slot duration.",color=MUTED,fontSize=11.sp);OutlinedTextField(openingTime,{openingTime=it},label={Text("Opening time (HH:MM)")},modifier=Modifier.fillMaxWidth(),singleLine=true);OutlinedTextField(closingTime,{closingTime=it},label={Text("Closing time (HH:MM)")},modifier=Modifier.fillMaxWidth(),singleLine=true);if(bookingMode=="fixed")OutlinedTextField(slotMinutes,{slotMinutes=it.filter{ch->ch.isDigit()}},label={Text("Slot duration in minutes")},modifier=Modifier.fillMaxWidth(),singleLine=true);Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween){Text("Accept online bookings",color=WHITE);Switch(checked=bookingEnabled,onCheckedChange={bookingEnabled=it})};Button(onClick={onSaveClinic(clinicName,clinicAddress,clinicCity,clinicPhone,clinicFee,openingTime,closingTime,slotMinutes,bookingEnabled,bookingMode,paymentMode)},enabled=!busy&&clinic!=null,modifier=Modifier.fillMaxWidth()){Text("SAVE SCHEDULE")};OutlinedButton(onClick=onToggle,enabled=!busy&&!verificationPending,modifier=Modifier.fillMaxWidth()){Text(if(accepting)"PAUSE NEW TOKENS" else "RESUME NEW TOKENS")}}
    "More"->{heading("Workspace settings","Your clinic tools and account support");actionCard("Fees & Payments","Consultation fee and settlement preference"){page="Fees & Payments"};actionCard("Clinic & QR","Four colorful booking QR templates and A4 PDF"){page="Clinic & QR"};actionCard("Clinic schedule","Opening hours, booking mode and availability"){page="Schedule"};actionCard("Earnings","Completed consultation value and payout information"){page="Earnings"};actionCard("Completed appointments","Review completed patient visits"){page="Completed"};actionCard("Professional profile","Update your public doctor profile"){page="Profile"};actionCard("Need Help?","Call, WhatsApp or email Vistraro support"){page="Contact Support"};actionCard("Help & FAQs","Search answers to 20 common questions"){page="Help"};OutlinedButton(onClick=onLogout,modifier=Modifier.fillMaxWidth()){Text("SIGN OUT")}}
    "Contact Support"->{heading("Contact Support","Choose how you want to reach Vistraro support");actionCard("Call support · +918871876345","Tap to dial the support team"){ctx.startActivity(Intent(Intent.ACTION_DIAL,Uri.parse("tel:+918871876345")))};actionCard("WhatsApp · +918871876345","Open a direct WhatsApp conversation"){ctx.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse("https://wa.me/918871876345")))};actionCard("Email · contact@nextgenxagency.in","Open your email application"){ctx.startActivity(Intent(Intent.ACTION_SENDTO,Uri.parse("mailto:contact@nextgenxagency.in?subject=Vistraro%20Doctor%20Support")))}}
    "Help"->{heading("Help & FAQs","Search answers to common questions");OutlinedTextField(faqSearch,{faqSearch=it},label={Text("Search help topics")},modifier=Modifier.fillMaxWidth(),singleLine=true);val filtered=helpFaqs.filter{(q,a)->(q+" "+a).contains(faqSearch,true)};if(filtered.isEmpty())Text("No matching help topics. Contact support for assistance.",color=MUTED);filtered.forEach{item->var expanded by remember(item.first){mutableStateOf(false)};Card(Modifier.fillMaxWidth().clickable{expanded=!expanded}.animateContentSize(),colors=CardDefaults.cardColors(containerColor=PANEL),shape=RoundedCornerShape(13.dp)){Column(Modifier.padding(14.dp),verticalArrangement=Arrangement.spacedBy(7.dp)){Row(verticalAlignment=Alignment.CenterVertically){Text(item.first,color=WHITE,fontWeight=FontWeight.SemiBold,modifier=Modifier.weight(1f));Text(if(expanded)"−" else "+",color=MINT,fontSize=20.sp)};if(expanded)Text(item.second,color=MUTED,fontSize=12.sp,lineHeight=18.sp)}}}}
    "Profile"->{heading("Professional profile","Edit the details patients see on your public profile");Card(Modifier.fillMaxWidth(),colors=CardDefaults.cardColors(containerColor=PANEL)){Column(Modifier.padding(14.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){Text(if(profilePhoto!=null)"New profile photo selected" else if(p.profileImageUrl.isNotBlank())"Profile photo on file" else "Add a professional photo",color=MINT,fontSize=11.sp);OutlinedButton(onClick={profilePicker.launch(arrayOf("image/jpeg","image/png","image/webp"))},modifier=Modifier.fillMaxWidth()){Text("CHOOSE PROFILE PHOTO")};OutlinedTextField(editName,{editName=it},label={Text("Full name")},modifier=Modifier.fillMaxWidth(),singleLine=true);OutlinedTextField(editEmail,{editEmail=it},label={Text("Email")},modifier=Modifier.fillMaxWidth(),singleLine=true);OutlinedTextField(editPhone,{editPhone=it.filter{ch->ch.isDigit()}.take(10)},label={Text("Mobile")},modifier=Modifier.fillMaxWidth(),singleLine=true);DateOfBirthField(editDob){editDob=it};OutlinedTextField(editGender,{editGender=it},label={Text("Gender")},modifier=Modifier.fillMaxWidth(),singleLine=true);OutlinedTextField(editSpecialty,{editSpecialty=it},label={Text("Specialization")},modifier=Modifier.fillMaxWidth(),singleLine=true);OutlinedTextField(editReg,{editReg=it},label={Text("Registration number")},modifier=Modifier.fillMaxWidth(),singleLine=true);OutlinedTextField(editQualification,{editQualification=it},label={Text("Qualification")},modifier=Modifier.fillMaxWidth(),singleLine=true);OutlinedTextField(editExperience,{editExperience=it.filter{ch->ch.isDigit()}},label={Text("Experience (years)")},modifier=Modifier.fillMaxWidth(),singleLine=true);OutlinedTextField(editBio,{editBio=it},label={Text("Professional bio")},modifier=Modifier.fillMaxWidth(),minLines=3);OutlinedTextField(editCity,{editCity=it},label={Text("City")},modifier=Modifier.fillMaxWidth(),singleLine=true);OutlinedTextField(editState,{editState=it},label={Text("State")},modifier=Modifier.fillMaxWidth(),singleLine=true);Button(onClick={onSaveProfile(mapOf("name" to editName,"email" to editEmail,"phone" to editPhone,"dob" to editDob,"gender" to editGender,"specialty" to editSpecialty,"reg" to editReg,"qualification" to editQualification,"experience" to editExperience,"bio" to editBio,"city" to editCity,"state" to editState),profilePhoto)},enabled=!busy&&editName.isNotBlank()&&editPhone.length==10,modifier=Modifier.fillMaxWidth()){Text(if(busy)"SAVING…" else "SAVE PROFILE")};OutlinedButton(onClick=onLogout,modifier=Modifier.fillMaxWidth()){Text("SIGN OUT")}}}}
   }
   if(error.isNotBlank())Card(colors=CardDefaults.cardColors(containerColor=Color(0xFFFFEEEE)),shape=RoundedCornerShape(10.dp)){Text(error,color=Color(0xFFB42318),fontSize=11.sp,modifier=Modifier.padding(10.dp))}
   if(note.isNotBlank())Text(note,color=MINT,fontSize=11.sp)
  }
  if(verificationPending)Card(Modifier.fillMaxWidth().padding(horizontal=10.dp,vertical=3.dp),colors=CardDefaults.cardColors(containerColor=Color(0xFFFFF7E6)),shape=RoundedCornerShape(10.dp)){Row(Modifier.padding(horizontal=12.dp,vertical=8.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){Text("!",color=Color(0xFF9A6700),fontWeight=FontWeight.Black);Column(Modifier.weight(1f)){Text("PROFILE UNDER VERIFICATION",color=Color(0xFF9A6700),fontWeight=FontWeight.Bold,fontSize=10.sp);Text("Your application is under review. Queue and settlement unlock after approval.",color=Color(0xFF775500),fontSize=9.sp)}}}
  Row(Modifier.fillMaxWidth().padding(horizontal=8.dp,vertical=5.dp).background(Color(0xFFF8FBFF),RoundedCornerShape(32.dp)).padding(5.dp),horizontalArrangement=Arrangement.SpaceEvenly,verticalAlignment=Alignment.CenterVertically){listOf("Home","Appointments","Queue","More").forEach{label->val active=page==label;TextButton(onClick={page=label},modifier=Modifier.weight(1f).height(58.dp),contentPadding=PaddingValues(2.dp),shape=RoundedCornerShape(28.dp),colors=ButtonDefaults.textButtonColors(containerColor=if(active)Color(0xFF0759D4) else Color.Transparent)){Column(horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(2.dp)){Icon(when(label){"Home"->Icons.Default.Home;"Appointments"->Icons.Default.CalendarToday;"Queue"->Icons.Default.ViewList;else->Icons.Default.Person},contentDescription=label,tint=if(active)Color.White else BLUE);Text(if(label=="Appointments")"Appointment" else label,color=if(active)Color.White else BLUE,fontSize=10.sp,fontWeight=FontWeight.Bold,maxLines=1)}}}}
 }
}
