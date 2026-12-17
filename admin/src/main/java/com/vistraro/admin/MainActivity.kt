package com.vistraro.admin

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat

private const val ADMIN_HOME = "https://pleasant-forestgreen-toad-77.hostingersite.com/admin"

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, true)
        window.statusBarColor = android.graphics.Color.rgb(245, 247, 250)
        window.navigationBarColor = android.graphics.Color.rgb(245, 247, 250)
        setContent {
            MaterialTheme {
                Surface(Modifier.fillMaxSize(), color = Color(0xFFF5F7FA)) {
                    AdminWorkspace()
                }
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Composable
    private fun AdminWorkspace() {
        var webView by remember { mutableStateOf<WebView?>(null) }
        var loading by remember { mutableStateOf(true) }
        BackHandler(enabled = webView?.canGoBack() == true) { webView?.goBack() }
        Box(Modifier.fillMaxSize()) {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { context ->
                    WebView(context).apply {
                        webView = this
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.databaseEnabled = true
                        settings.loadsImagesAutomatically = true
                        settings.javaScriptCanOpenWindowsAutomatically = false
                        settings.allowFileAccess = false
                        settings.allowContentAccess = true
                        settings.setSupportMultipleWindows(false)
                        settings.userAgentString = settings.userAgentString + " VistraroAdminApp/1.0"
                        android.webkit.CookieManager.getInstance().setAcceptCookie(true)
                        android.webkit.CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
                        webViewClient = object : WebViewClient() {
                            override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) { loading = true }
                            override fun onPageFinished(view: WebView?, url: String?) { loading = false }
                            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                                val uri = request?.url ?: return false
                                if (uri.scheme == "https" && uri.host == "pleasant-forestgreen-toad-77.hostingersite.com") return false
                                return try { context.startActivity(Intent(Intent.ACTION_VIEW, uri)); true } catch (_: Throwable) { false }
                            }
                        }
                        webChromeClient = WebChromeClient()
                        loadUrl(ADMIN_HOME)
                    }
                },
                update = { webView = it }
            )
            if (loading) CircularProgressIndicator(Modifier.align(Alignment.Center), color = Color(0xFF087F8C))
        }
    }
}
