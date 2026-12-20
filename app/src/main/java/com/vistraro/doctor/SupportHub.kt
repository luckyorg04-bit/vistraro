package com.vistraro.doctor

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp

private val doctorSupportIssues = listOf(
 "Login or OTP problem","Unable to open the app","App keeps loading or crashing","Doctor profile or details correction",
 "Clinic name, address or QR issue","Consultation fee update","Platform fee clarification","Clinic schedule or availability",
 "Appointment not visible","Appointment cancellation or no-show","Queue token or NEXT button issue","Patient notification not received",
 "Payment pending or failed","Earnings or wallet balance mismatch","Settlement request issue","UPI or bank details update",
 "Settlement delayed or receipt missing","Verification documents or approval","Privacy, account or data request","Other issue"
)

@Composable fun SupportHub(onDismiss:()->Unit) {
 val ctx = LocalContext.current
 var issue by remember { mutableStateOf(doctorSupportIssues.first()) }
 var expanded by remember { mutableStateOf(false) }
 var details by remember { mutableStateOf("") }
 var terms by remember { mutableStateOf(false) }
 fun open(uri:String, chooser:String?=null) { try { val i=Intent(Intent.ACTION_VIEW,Uri.parse(uri)); if(chooser!=null)ctx.startActivity(Intent.createChooser(i,chooser)) else ctx.startActivity(i) } catch(_:Throwable){} }
 AlertDialog(onDismissRequest=onDismiss,title={Text("Help & Support")},text={
  Column(verticalArrangement=Arrangement.spacedBy(9.dp)) {
   Text("Select the issue you need help with. Your selection is included when you contact support.")
   Box {
    OutlinedButton(onClick={expanded=true},modifier=Modifier.fillMaxWidth()){Text(issue)}
    DropdownMenu(expanded=expanded,onDismissRequest={expanded=false}){doctorSupportIssues.forEach{DropdownMenuItem(text={Text(it)},onClick={issue=it;expanded=false})}}
   }
   OutlinedTextField(details,{details=it},modifier=Modifier.fillMaxWidth(),label={Text("Describe the issue (optional)")},minLines=2)
   Text("Support: 8871876345 · lucky.org04@gmail.com",style=MaterialTheme.typography.bodySmall)
   TextButton(onClick={terms=!terms}){Text(if(terms)"Hide support terms" else "Support terms & privacy")}
   if(terms)Text("Support requests are used only to respond to your query. Do not send passwords, OTPs, full card details or other secrets. Response times may vary. For urgent account access issues, call the support number. Privacy: https://luckydubey.in",style=MaterialTheme.typography.bodySmall)
  }
 },confirmButton={Column(verticalArrangement=Arrangement.spacedBy(4.dp)){
  Button(onClick={open("https://wa.me/918871876345?text="+Uri.encode("Vistraro Support\nIssue: "+issue+"\nDetails: "+details))},modifier=Modifier.fillMaxWidth()){Text("WhatsApp Support")}
  OutlinedButton(onClick={open("tel:8871876345")},modifier=Modifier.fillMaxWidth()){Text("Call 8871876345")}
  OutlinedButton(onClick={open("mailto:lucky.org04@gmail.com?subject="+Uri.encode("Vistraro Support: "+issue)+"&body="+Uri.encode(details+"\n\nIssue: "+issue))},modifier=Modifier.fillMaxWidth()){Text("Email Support")}
  TextButton(onClick={open("https://luckydubey.in")},modifier=Modifier.fillMaxWidth()){Text("Visit Website")}
 }},dismissButton={TextButton(onClick=onDismiss){Text("Close")}})
}

// Support contact actions open the user's installed phone, WhatsApp, email or browser app.
