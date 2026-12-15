package com.vistraro.admin

import android.content.Context
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Logout
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit

private val Bg=Color(0xFF070B12)
private val Panel=Color(0xFF101925)
private val Panel2=Color(0xFF142231)
private val Neon=Color(0xFF35F2B5)
private val Cyan=Color(0xFF4BCBFF)
private val Muted=Color(0xFF8DA2B8)
private val White=Color(0xFFEAF3FA)
private val JsonMedia="application/json".toMediaType()

class MainActivity:ComponentActivity(){
    override fun onCreate(savedInstanceState:Bundle?){super.onCreate(savedInstanceState);setContent{VistraroApp(this)}}
}
private data class Session(val access:String,val refresh:String,val userId:String)
private data class Metric(val label:String,val value:String,val detail:String)

private class SecureSession(context:Context){
    private val prefs=EncryptedSharedPreferences.create(context,"vistraro_secure_session",
        MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM)
    fun read():Session?{
        val a=prefs.getString("access",null)?:return null
        val r=prefs.getString("refresh",null)?:return null
        val u=prefs.getString("user",null)?:return null
        return Session(a,r,u)
    }
    fun save(s:Session){prefs.edit().putString("access",s.access).putString("refresh",s.refresh).putString("user",s.userId).apply()}
    fun clear(){prefs.edit().clear().apply()}
}

private class VistraroApi(context:Context){
    private val store=SecureSession(context)
    private val client=OkHttpClient.Builder().connectTimeout(20,TimeUnit.SECONDS).readTimeout(30,TimeUnit.SECONDS).build()
    private val base=BuildConfig.SUPABASE_URL.trimEnd('/')
    private val key=BuildConfig.SUPABASE_PUBLISHABLE_KEY

    private suspend fun call(path:String,method:String="GET",body:String?=null,token:String?=null,extra:Map<String,String> = emptyMap()):Pair<Int,String> = withContext(Dispatchers.IO){
        val b=Request.Builder().url("$base/$path").header("apikey",key).header("Accept","application/json")
        if(token!=null)b.header("Authorization","Bearer $token")
        extra.forEach{(k,v)->b.header(k,v)}
        val rb=body?.toRequestBody(JsonMedia)
        when(method){"POST"->b.post(rb?: "{}".toRequestBody(JsonMedia));"PATCH"->b.patch(rb?: "{}".toRequestBody(JsonMedia));"DELETE"->b.delete(rb);else->b.get()}
        client.newCall(b.build()).execute().use{it.code to (it.body?.string()?:"")}
    }
    private fun error(raw:String,fallback:String):String=try{
        val o=JsonParser.parseString(raw).asJsonObject
        o.get("msg")?.asString?:o.get("message")?.asString?:o.get("error_description")?.asString?:fallback
    }catch(_:Throwable){fallback}

    suspend fun login(email:String,password:String){
        val payload=JsonObject().apply{addProperty("email",email.trim());addProperty("password",password)}
        val (code,raw)=call("auth/v1/token?grant_type=password","POST",payload.toString())
        if(code !in 200..299)throw Exception(error(raw,"Login failed. Check credentials."))
        val o=JsonParser.parseString(raw).asJsonObject
        val u=o.getAsJsonObject("user")
        val s=Session(o.get("access_token").asString,o.get("refresh_token").asString,u.get("id").asString)
        store.save(s)
        if(!isAdmin(s.access)){store.clear();throw Exception("This account is not authorized as Super Admin.")}
    }
    private suspend fun refresh(old:Session):Session?{
        val payload=JsonObject().apply{addProperty("refresh_token",old.refresh)}
        val (code,raw)=call("auth/v1/token?grant_type=refresh_token","POST",payload.toString())
        if(code !in 200..299)return null
        val o=JsonParser.parseString(raw).asJsonObject
        val s=Session(o.get("access_token").asString,o.get("refresh_token").asString,old.userId)
        store.save(s);return s
    }
    private suspend fun isAdmin(token:String):Boolean{
        val (code,raw)=call("rest/v1/rpc/is_vistraro_super_admin","POST","{}",token)
        return code in 200..299&&raw.trim()=="true"
    }
    suspend fun restore():Boolean{
        var s=store.read()?:return false
        if(isAdmin(s.access))return true
        s=refresh(s)?:run{store.clear();return false}
        if(isAdmin(s.access))return true
        store.clear();return false
    }
    private suspend fun authorized(path:String,method:String="GET",body:String?=null,extra:Map<String,String> = emptyMap()):Pair<Int,String>{
        var s=store.read()?:throw Exception("Session expired. Sign in again.")
        var r=call(path,method,body,s.access,extra)
        if(r.first==401){s=refresh(s)?:run{store.clear();throw Exception("Session expired. Sign in again.")};r=call(path,method,body,s.access,extra)}
        if(r.first !in 200..299)throw Exception(error(r.second,"Request failed with HTTP "+r.first))
        return r
    }
    private suspend fun count(table:String):Int{
        val (_,raw)=authorized("rest/v1/$table?select=id&limit=10000")
        return JsonParser.parseString(raw).asJsonArray.size()
    }
    private suspend fun sumPayments(purpose:String):Long{
        val (_,raw)=authorized("rest/v1/payments?select=amount_paise&status=eq.paid&purpose=eq.$purpose&limit=10000")
        return JsonParser.parseString(raw).asJsonArray.sumOf{it.asJsonObject.get("amount_paise")?.asLong?:0L}
    }
    suspend fun overview():List<Metric>{
        val doctors=count("doctors");val patients=count("patients");val appointments=count("appointments")
        val (_,pendingRaw)=authorized("rest/v1/doctors?select=id&status=eq.pending&limit=10000")
        val pending=JsonParser.parseString(pendingRaw).asJsonArray.size()
        val revenue=sumPayments("booking_fee")+sumPayments("doctor_registration")
        return listOf(Metric("DOCTORS",doctors.toString(),"$pending pending verification"),
            Metric("PATIENTS",patients.toString(),"Registered accounts"),
            Metric("APPOINTMENTS",appointments.toString(),"All booking records"),
            Metric("TOTAL REVENUE",money(revenue),"Paid transactions only"))
    }
    suspend fun records(section:String,search:String=""):List<Map<String,String>>{
        val table=when(section){"Doctors"->"doctors";"Patients"->"patients";"Appointments"->"appointments";"Clinics"->"clinics";"Payments"->"payments";else->"admin_audit_logs"}
        val cols=when(section){
            "Doctors"->"id,full_name,email,phone,specialty,status,created_at"
            "Patients"->"id,full_name,email,phone,city,status,created_at"
            "Appointments"->"id,booking_code,patient_id,doctor_id,starts_at,token_number,status,booking_fee_paise,created_at"
            "Clinics"->"id,name,doctor_id,address,city,is_active,created_at"
            "Payments"->"id,purpose,amount_paise,currency,status,created_at"
            else->"id,action,target_table,target_id,created_at"
        }
        val searchCol=when(section){"Doctors","Patients"->"full_name";"Appointments"->"booking_code";"Clinics"->"name";"Payments"->"purpose";else->"action"}
        val filter=if(search.isBlank())"" else "&$searchCol=ilike.*"+java.net.URLEncoder.encode(search,"UTF-8")+"*"
        val (_,raw)=authorized("rest/v1/$table?select=$cols&order=created_at.desc&limit=100$filter")
        return JsonParser.parseString(raw).asJsonArray.map{el->
            el.asJsonObject.entrySet().associate{e->e.key to if(e.value.isJsonNull)"—" else if(e.value.isJsonPrimitive)e.value.asString else e.value.toString()}
        }
    }
    suspend fun updateStatus(section:String,id:String,status:String){
        val table=when(section){"Doctors"->"doctors";"Patients"->"patients";"Appointments"->"appointments";else->throw Exception("Unsupported action")}
        val body=JsonObject().apply{addProperty("status",status)}
        authorized("rest/v1/$table?id=eq.$id","PATCH",body.toString(),mapOf("Prefer" to "return=minimal"))
    }
    fun logout(){store.clear()}
}
private fun money(paise:Long)="₹"+String.format("%,.2f",paise/100.0)

@Composable
private fun VistraroApp(context:Context){
    val api=remember{VistraroApi(context)};val scope=rememberCoroutineScope()
    var signedIn by remember{mutableStateOf(false)};var checking by remember{mutableStateOf(true)}
    var email by remember{mutableStateOf("lucky.org04@gmail.com")};var password by remember{mutableStateOf("")}
    var loading by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")}
    var section by remember{mutableStateOf("Overview")};var metrics by remember{mutableStateOf<List<Metric>>(emptyList())}
    var records by remember{mutableStateOf<List<Map<String,String>>>(emptyList())};var search by remember{mutableStateOf("")}
    fun launch(task:suspend()->Unit){scope.launch{loading=true;error="";try{task()}catch(e:Throwable){error=e.message?:"Unexpected error"}finally{loading=false}}}
    LaunchedEffect(Unit){checking=true;try{signedIn=api.restore();if(signedIn)metrics=api.overview()}catch(_:Throwable){signedIn=false};checking=false}
    LaunchedEffect(signedIn,section){if(signedIn){if(section=="Overview")launch{metrics=api.overview()}else launch{records=api.records(section,search)}}}
    MaterialTheme(colorScheme=darkColorScheme(primary=Neon,secondary=Cyan,background=Bg,surface=Panel,onBackground=White,onSurface=White)){
        Surface(Modifier.fillMaxSize(),color=Bg){
            if(checking)Box(Modifier.fillMaxSize(),contentAlignment=Alignment.Center){CircularProgressIndicator(color=Neon)}
            else if(!signedIn)LoginScreen(email,password,error,loading,{email=it},{password=it}){launch{api.login(email,password);signedIn=true;section="Overview";metrics=api.overview()}}
            else DashboardScreen(section,metrics,records,search,error,loading,{section=it;search=""},{search=it},
                {launch{records=api.records(section,search)}},
                {launch{if(section=="Overview")metrics=api.overview()else records=api.records(section,search)}},
                {row,status->launch{api.updateStatus(section,row["id"]?:"",status);records=api.records(section,search);metrics=api.overview()}},
                {api.logout();signedIn=false;password=""})
        }
    }
}

@Composable
private fun LoginScreen(email:String,password:String,error:String,loading:Boolean,onEmail:(String)->Unit,onPassword:(String)->Unit,onLogin:()->Unit){
    Column(Modifier.fillMaxSize().background(Bg).padding(24.dp),verticalArrangement=Arrangement.Center){
        Text("VISTRARO",color=Neon,fontSize=32.sp,fontWeight=FontWeight.Black,letterSpacing=4.sp)
        Text("ROOT CONTROL // ADMIN ACCESS",color=Muted,fontSize=11.sp,letterSpacing=2.sp)
        Spacer(Modifier.height(28.dp))
        Card(colors=CardDefaults.cardColors(containerColor=Panel),shape=RoundedCornerShape(22.dp)){
            Column(Modifier.padding(22.dp),verticalArrangement=Arrangement.spacedBy(14.dp)){
                Text("SECURE SIGN IN",color=White,fontWeight=FontWeight.Bold,fontSize=18.sp)
                Text("Use your Vistraro Super Admin credentials.",color=Muted,fontSize=13.sp)
                OutlinedTextField(email,onEmail,label={Text("Admin email")},singleLine=true,modifier=Modifier.fillMaxWidth(),keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Email))
                OutlinedTextField(password,onPassword,label={Text("Password")},singleLine=true,modifier=Modifier.fillMaxWidth(),visualTransformation=PasswordVisualTransformation())
                if(error.isNotBlank())Text(error,color=Color(0xFFFF7185),fontSize=12.sp)
                Button(onClick=onLogin,enabled=!loading&&email.isNotBlank()&&password.isNotBlank(),modifier=Modifier.fillMaxWidth(),colors=ButtonDefaults.buttonColors(containerColor=Neon,contentColor=Bg)){
                    if(loading)CircularProgressIndicator(Modifier.size(18.dp),color=Bg,strokeWidth=2.dp)else Text("AUTHENTICATE",fontWeight=FontWeight.Bold)
                }
            }
        }
        Spacer(Modifier.height(18.dp));Text("● ENCRYPTED SESSION   ● SUPABASE LIVE SYNC",color=Muted,fontSize=10.sp,letterSpacing=1.sp)
    }
}

@Composable
private fun DashboardScreen(section:String,metrics:List<Metric>,records:List<Map<String,String>>,search:String,error:String,loading:Boolean,
    onSection:(String)->Unit,onSearch:(String)->Unit,onSearchGo:()->Unit,onRefresh:()->Unit,onStatus:(Map<String,String>,String)->Unit,onLogout:()->Unit){
    val sections=listOf("Overview","Doctors","Patients","Appointments","Clinics","Payments","Activity")
    Column(Modifier.fillMaxSize().background(Bg)){
        Row(Modifier.fillMaxWidth().background(Panel).padding(horizontal=18.dp,vertical=14.dp),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
            Column{Text("VISTRARO",color=Neon,fontWeight=FontWeight.Black,letterSpacing=2.sp);Text("ROOT CONTROL // ADMIN",color=Muted,fontSize=9.sp)}
            Row(verticalAlignment=Alignment.CenterVertically){Text("● LIVE",color=Neon,fontSize=10.sp);IconButton(onClick=onRefresh){Icon(Icons.Default.Refresh,null,tint=Cyan)};IconButton(onClick=onLogout){Icon(Icons.Default.Logout,null,tint=Muted)}}
        }
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).background(Panel2).padding(8.dp),horizontalArrangement=Arrangement.spacedBy(6.dp)){
            sections.forEach{item->FilterChip(selected=section==item,onClick={onSection(item)},label={Text(item,fontSize=12.sp)},colors=FilterChipDefaults.filterChipColors(selectedContainerColor=Neon,selectedLabelColor=Bg,containerColor=Panel,labelColor=White))}
        }
        Column(Modifier.weight(1f).padding(horizontal=16.dp)){
            Spacer(Modifier.height(16.dp));Text("PLATFORM CONTROL CENTER / ROOT ACCESS",color=Neon,fontSize=10.sp,letterSpacing=1.2.sp)
            Text(section,color=White,fontSize=27.sp,fontWeight=FontWeight.Bold)
            Text(if(section=="Overview")"Live operational intelligence from Supabase."else"Live records • secure status operations",color=Muted,fontSize=12.sp)
            Spacer(Modifier.height(12.dp))
            if(error.isNotBlank())Card(colors=CardDefaults.cardColors(containerColor=Color(0xFF351923))){Text(error,color=Color(0xFFFFA0AE),modifier=Modifier.padding(12.dp),fontSize=12.sp)}
            if(section=="Overview"){
                if(loading&&metrics.isEmpty())LinearProgressIndicator(Modifier.fillMaxWidth(),color=Neon)
                Column(verticalArrangement=Arrangement.spacedBy(10.dp)){metrics.chunked(2).forEach{pair->Row(horizontalArrangement=Arrangement.spacedBy(10.dp)){pair.forEach{MetricCard(it,Modifier.weight(1f))};if(pair.size==1)Spacer(Modifier.weight(1f))}}}
                Spacer(Modifier.height(12.dp))
                Card(colors=CardDefaults.cardColors(containerColor=Panel),shape=RoundedCornerShape(16.dp)){
                    Column(Modifier.padding(16.dp)){Text("SYSTEM STATUS",color=Cyan,fontWeight=FontWeight.Bold,fontSize=12.sp);Spacer(Modifier.height(8.dp));Text("Supabase authentication • Verified",color=White,fontSize=13.sp);Text("Admin authorization • Super Admin",color=White,fontSize=13.sp);Text("Database connection • Live",color=Neon,fontSize=13.sp)}
                }
            }else{
                Row(verticalAlignment=Alignment.CenterVertically){OutlinedTextField(search,onSearch,label={Text("Search $section")},modifier=Modifier.weight(1f),singleLine=true);IconButton(onClick=onSearchGo){Icon(Icons.Default.Search,null,tint=Neon)}}
                Spacer(Modifier.height(8.dp));if(loading)LinearProgressIndicator(Modifier.fillMaxWidth(),color=Neon)
                LazyColumn(verticalArrangement=Arrangement.spacedBy(9.dp),contentPadding=PaddingValues(bottom=20.dp)){
                    items(records){row->RecordCard(section,row,onStatus)}
                    if(records.isEmpty()&&!loading)item{Text("No records found.",color=Muted,modifier=Modifier.padding(18.dp))}
                }
            }
        }
        Text("VISTRARO • OWNER CONSOLE • SECURE OPERATIONS",color=Muted,fontSize=9.sp,letterSpacing=1.sp,modifier=Modifier.fillMaxWidth().background(Panel).padding(12.dp))
    }
}
@Composable
private fun MetricCard(metric:Metric,modifier:Modifier=Modifier){
    Card(modifier,colors=CardDefaults.cardColors(containerColor=Panel),shape=RoundedCornerShape(16.dp)){
        Column(Modifier.padding(15.dp)){Text(metric.label,color=Muted,fontSize=10.sp,letterSpacing=1.sp,fontWeight=FontWeight.Bold);Spacer(Modifier.height(8.dp));Text(metric.value,color=Neon,fontSize=25.sp,fontWeight=FontWeight.Black);Text(metric.detail,color=Muted,fontSize=10.sp)}
    }
}
@Composable
private fun RecordCard(section:String,row:Map<String,String>,onStatus:(Map<String,String>,String)->Unit){
    Card(colors=CardDefaults.cardColors(containerColor=Panel),shape=RoundedCornerShape(15.dp)){
        Column(Modifier.fillMaxWidth().padding(14.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){
            val title=row["full_name"]?:row["name"]?:row["booking_code"]?:row["action"]?:row["purpose"]?:"Record"
            Text(title,color=White,fontWeight=FontWeight.Bold,fontSize=15.sp)
            row.entries.filter{it.key !in listOf("id","full_name","name","booking_code","action","purpose")}.take(5).forEach{(k,v)->Text(k.replace("_"," ").uppercase()+"  "+v,color=Muted,fontSize=10.sp)}
            val options=when(section){"Doctors"->listOf("verified","rejected","suspended");"Patients"->listOf("active","suspended","blocked");"Appointments"->listOf("confirmed","completed","cancelled");else->emptyList()}
            if(options.isNotEmpty())Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(4.dp)){
                options.forEach{status->TextButton(onClick={onStatus(row,status)}){Text(status.uppercase(),color=if(row["status"]==status)Neon else Cyan,fontSize=10.sp)}}
            }
        }
    }
}
